import {
  CLIENT_HZ,
  CLOSE,
  decodeSnapshot,
  encodeMove,
  type GameId,
  type Held,
  isNudge,
  type Line,
  type LiveMember,
  livePath,
  type Motion,
  type Nudge,
  parsePlayerId,
  readToClient,
  reconnects,
  type ToClient,
  type ToServer,
  visitRoom,
} from "@sequoia-leaf/core";

import { AboutHeard } from "./about.ts";
import { ClockSync } from "./clocksync.ts";
import { confirmSignedIn, device, type LetGo, member } from "./live.ts";
import { type Backoff, backoff, type LiveSocket, outside } from "./net.ts";
import { Playout, Track } from "./playout.ts";
import { askAgain, heardAbout, inRoom, letGo } from "./presence.ts";
import { timedTask } from "./scope.ts";
import { titlesChanged } from "./settings.ts";

export { Flag, type LiveMember, type Motion } from "@sequoia-leaf/core";
export { ClockSync };

let leafAhead: number | null = null;
export const leafClock = (now: number): number => now + (leafAhead ?? 0);
export const leafKnown = (): boolean => leafAhead !== null;

export type Step = Omit<Motion, "jump">;

const same = (a: Motion, b: Motion): boolean => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Reflect.get(a, k) === Reflect.get(b, k));
};

export function sendIn(m: Motion, sent: Motion | null, sentAt: number, now: number): number | null {
  if (sent === null || m.flags !== sent.flags || m.jump !== sent.jump) return 0;
  if (same(m, sent)) return null;
  return Math.max(0, 1000 / CLIENT_HZ - (now - sentAt));
}

export type LiveStatus = "connecting" | "open" | "closed" | "replaced" | "signedout";

export interface LiveEars {
  street?(state: unknown): void;
  welcome?(you: number, room: string, roster: readonly LiveMember[], restarted: boolean, lines?: readonly Line[]): void;
  joined?(m: LiveMember): void;
  left?(id: number): void;
  act?(id: number, kind: string, arg: string): void;
  did?(rev: number, did: readonly unknown[], after: unknown, ids?: readonly string[], room?: string): void;
  changed?(rev: number, room?: string): void;
  nudged?(n: Nudge): void;
  said?(line: Line, c?: number): void;
  held?(c: number, why: Held, until?: number): void;
  // Runtime data changed (`talk`, `items`): read it again.
  // Items (live version 5): one used in the room, and what a member wears now.
  used?(m: Extract<ToClient, { t: "used" }>): void;
  wore?(id: number, wears: readonly string[]): void;
  data?(name: string, rev: number): void;
  own?(frame: string | ArrayBuffer): void;
  status?(s: LiveStatus): void;
}

export interface LiveRoom {
  members(): ReadonlyMap<number, LiveMember>;
  you(): number | null;
  move(step: Step, jumped?: boolean): void;
  act(kind: string, arg: string): void;
  send(m: ToServer): void;
  sample(id: number): Motion | null;
  serverNow(): number;
  rtt(): number | null;
  go(room: string | null): void;
  state(): RoomState;
  close(): void;
}

export type RoomState =
  | { readonly at: "in" }
  | { readonly at: "away" }
  | { readonly at: "joining" }
  | { readonly at: "down"; readonly ms: number; readonly restarting?: true }
  | { readonly at: "gone"; readonly why: Gone };

// A planned replacement can take several attempts. Keep the last poses through that pause,
// then let clients show a real outage. Once welcomed, allow late neighbours one more retry.
const RESTART_MS = 15_000;
export const REJOIN_FOR = 5; // seconds

export const LIVE_BACKOFF: Backoff = { first: 250, most: 5000, jitter: 0.25 };

export const firstTry = (code: number): number => (code === CLOSE.restart ? 1 : 0);

// In milliseconds.
export const SOONEST = 1000;

export const askWhy = (failed: number): boolean => failed >= 3 && (failed - 3) % 5 === 0;

const PING_FIRST = 1000;
const PING_EVERY = 10_000;

export const SILENT_MS = 15_000;
const ANSWER_MS = 5000;

export const silent = (heard: number, pinged: number | null, now: number): boolean =>
  pinged !== null && pinged >= heard && now - heard >= SILENT_MS && now - pinged >= ANSWER_MS;

const liveUrl = (room: string): string => {
  const url = new URL(livePath(room), outside.href());
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const on = device();
  if (on !== null) url.searchParams.set("device", on);
  const me = member();
  if (me !== null) url.searchParams.set("player", me.id);
  return url.toString();
};

export type Gone = LetGo | "closed";

export type Conn<L> =
  | ({ readonly at: "down"; readonly lastTry: number; readonly retryAt: number } & Counted<L>)
  | ({ readonly at: "connecting"; readonly link: L; readonly since: number } & Counted<L>)
  | ({
      readonly at: "open";
      readonly link: L;
      readonly since: number;
      readonly room: "joining" | "in" | "out";
    } & Counted<L>)
  | { readonly at: "gone"; readonly why: Gone };

interface Counted<L> {
  readonly shown: L | null;
  readonly tries: number;
  readonly failed: number;
  readonly restart: boolean;
  readonly away: boolean;
  readonly downSince: number | null;
}

export type ConnEvent<L> =
  | { readonly do: "try"; readonly link: L; readonly now: number }
  | { readonly do: "opened"; readonly link: L }
  | { readonly do: "welcomed"; readonly link: L }
  | { readonly do: "dropped"; readonly link: L; readonly code: number; readonly now: number; readonly chance: number }
  | { readonly do: "wake"; readonly now: number }
  | { readonly do: "letGo"; readonly why: LetGo }
  | { readonly do: "away"; readonly on: boolean }
  | { readonly do: "close" };

export const firstConn = <L>(): Conn<L> => ({
  at: "down",
  shown: null,
  tries: 0,
  failed: 0,
  restart: false,
  away: false,
  downSince: null,
  lastTry: -Infinity,
  retryAt: -Infinity,
});

export function stepConn<L>(c: Conn<L>, e: ConnEvent<L>): Conn<L> {
  if (c.at === "gone") return c;
  switch (e.do) {
    case "close":
      return { at: "gone", why: "closed" };
    case "letGo":
      return c.at === "open" ? c : { at: "gone", why: e.why };
    case "away": {
      if (c.away === e.on) return c;
      if (!e.on)
        return c.at === "open" && c.room === "out" ? { ...c, away: false, room: "joining" } : { ...c, away: false };
      return c.at === "open" && c.room === "in"
        ? { ...c, away: true, shown: null, room: "out" }
        : { ...c, away: true, shown: null };
    }
    case "try": {
      if (c.at !== "down") return c;
      const { shown, tries, failed, restart, away, downSince } = c;
      return { at: "connecting", shown, link: e.link, since: e.now, tries, failed, restart, away, downSince };
    }
    case "opened":
      return c.at === "connecting" && c.link === e.link ? { ...c, at: "open", failed: 0, room: "joining" } : c;
    case "welcomed": {
      if (c.at !== "open" || c.link !== e.link) return c;
      const met = { tries: 0, restart: false, downSince: null };
      return c.away ? { ...c, ...met, room: "out" } : { ...c, ...met, shown: e.link, room: "in" };
    }
    case "dropped": {
      if (c.at === "down" || c.link !== e.link) return c;
      if (!reconnects(e.code)) return { at: "gone", why: e.code === CLOSE.replaced ? "replaced" : "signedout" };
      const opened = c.at === "open";
      const tries = opened && c.shown === c.link ? firstTry(e.code) : c.tries;
      return {
        at: "down",
        shown: c.shown,
        tries: tries + 1,
        failed: opened ? 0 : c.failed + 1,
        restart: c.restart || e.code === CLOSE.restart,
        away: c.away,
        downSince: c.downSince ?? e.now,
        lastTry: c.since,
        retryAt: e.now + backoff(LIVE_BACKOFF, tries, e.chance),
      };
    }
    case "wake": {
      if (c.at === "connecting" && e.now - c.since >= SOONEST) {
        const { shown, tries, failed, restart, away, since } = c;
        const downSince = c.downSince ?? e.now;
        return {
          at: "down",
          shown,
          tries,
          failed: failed + 1,
          restart,
          away,
          downSince,
          lastTry: since,
          retryAt: e.now,
        };
      }
      if (c.at !== "down") return c;
      const soonest = Math.max(e.now, c.lastTry + SOONEST);
      return soonest < c.retryAt ? { ...c, retryAt: soonest } : c;
    }
  }
}

export function roomState(c: Conn<unknown>, now: number): RoomState {
  if (c.at === "gone") return { at: "gone", why: c.why };
  if (c.away) return { at: "away" };
  if (c.at === "open" && c.room === "in") return { at: "in" };
  if (c.downSince === null) return { at: "joining" };
  const ms = now - c.downSince;
  return c.restart && ms < RESTART_MS ? { at: "down", ms, restarting: true } : { at: "down", ms };
}

type Person = LiveMember & { readonly track: Track };
const person = (m: LiveMember): Person => ({ ...m, track: new Track() });

interface Link {
  readonly socket: LiveSocket;
  readonly people: Map<number, Person>;
  clock: ClockSync | null;
  playout: Playout;
  you: number | null;
  heard: number;
  pinged: number | null;
  readonly about: AboutHeard;
  checking: boolean;
}

const NOBODY: ReadonlyMap<number, LiveMember> = new Map();

const stop = (t: ReturnType<typeof setTimeout> | null): null => {
  if (t) clearTimeout(t);
  return null;
};

const inside = (c: Conn<Link>): Link | null => (c.at === "open" && c.room === "in" ? c.link : null);
const current = (c: Conn<Link>): Link | null => (c.at === "connecting" || c.at === "open" ? c.link : null);

function said(l: Link, m: ToClient | string, ears: LiveEars, shown: boolean): void {
  if (typeof m === "string") return shown ? ears.own?.(m) : undefined;
  if (isNudge(m)) return ears.nudged?.(m);
  if (shown) roomSaid(l, m, ears);
}

function roomSaid(l: Link, m: Exclude<ToClient, Nudge>, ears: LiveEars): void {
  switch (m.t) {
    case "street":
      return ears.street?.(m.state);
    case "joined":
      l.people.set(m.member.id, person(m.member));
      return ears.joined?.(m.member);
    case "left":
      l.people.delete(m.id);
      return ears.left?.(m.id);
    case "act":
      return ears.act?.(m.id, m.kind, m.arg);
    case "did":
      return ears.did?.(m.rev, m.did, m.after, m.ids, m.room);
    case "changed":
      return ears.changed?.(m.rev, m.room);
    case "about":
      return m.v === undefined ? heardAbout(m.who) : l.about.given(m.v, m.who);
    case "aboutChanged":
      return l.about.changed(m);
    case "said":
      return ears.said?.(m.line, m.c);
    case "held":
      return ears.held?.(m.c, m.why, m.until);
    case "used":
      return ears.used?.(m);
    case "wore": {
      const was = l.people.get(m.id);
      if (was) l.people.set(m.id, { ...was, wears: m.wears });
      return ears.wore?.(m.id, m.wears);
    }
    case "data":
      if (m.name === "titles") titlesChanged();
      return ears.data?.(m.name, m.rev);
    case "error":
    case "welcome":
    case "pong":
      return;
  }
}

function applySnapshot(l: Link, data: ArrayBuffer, ears: LiveEars): void {
  if (l.you === null) return;
  const snap = decodeSnapshot(new Uint8Array(data));
  if (!snap) return ears.own?.(data);
  l.playout.heard(snap.time, outside.now());
  for (const entry of snap.entries) if (entry.id !== l.you) l.people.get(entry.id)?.track.add(snap.time, entry);
}

function makeLink(room: string, now: number, askAbout: (l: Link) => void): Link {
  const socket = outside.socket(liveUrl(room));
  socket.binaryType = "arraybuffer";
  const l: Link = {
    socket,
    people: new Map(),
    clock: null,
    playout: new Playout(),
    you: null,
    heard: now,
    pinged: null,
    about: new AboutHeard({ show: heardAbout, ask: () => askAbout(l) }),
    checking: false,
  };
  return l;
}

function actPacer(from: number): (now: number) => boolean {
  const left = { acts: 5, at: from };
  return (now) => {
    left.acts = Math.min(5, left.acts + ((now - left.at) / 1000) * 2.5);
    left.at = now;
    if (left.acts < 1) return false;
    left.acts--;
    return true;
  };
}

export function joinLive(first: string, ears: LiveEars = {}, encode = encodeMove): LiveRoom {
  let room = first;
  let conn: Conn<Link> = member() === null ? { at: "gone", why: "closed" } : firstConn();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pinger: ReturnType<typeof setTimeout> | null = null;
  const paced = actPacer(outside.now());
  let motion: Motion | null = null;
  let sent: Motion | null = null;
  let sentAt = 0;
  let seq = 0;
  let later: ReturnType<typeof setTimeout> | null = null;
  let rechecked = false;

  const status = (s: LiveStatus): void => ears.status?.(s);
  const say = (l: Link, m: ToServer): void => (l.checking ? undefined : l.socket.send(JSON.stringify(m)));
  const shown = (): Link | null => (conn.at === "gone" ? null : conn.shown);

  function sendNow(): void {
    later = stop(later);
    const l = inside(conn);
    if (!l || l.checking || !motion) return;
    seq = (seq + 1) & 0xffff;
    l.socket.send(encode(seq, motion));
    sent = motion;
    sentAt = outside.now();
  }

  function want(m: Motion): void {
    motion = m;
    const wait = sendIn(m, sent, sentAt, outside.now());
    if (wait === 0) return sendNow();
    if (wait === null || later) return;
    later = setTimeout(timedTask("live send", sendNow), wait);
  }

  function pingOnce(l: Link): void {
    l.pinged = outside.now();
    say(l, { t: "ping", c: l.pinged });
  }

  function ping(l: Link, n: number): void {
    if (current(conn) !== l) return;
    pingOnce(l);
    pinger = setTimeout(
      timedTask("live ping", () => ping(l, n + 1)),
      n < 5 ? PING_FIRST : PING_EVERY,
    );
  }

  function watch(l: Link): void {
    timer = stop(timer);
    if (conn.at !== "open" || conn.link !== l || l.checking) return;
    const now = outside.now();
    if (silent(l.heard, l.pinged, now)) {
      l.socket.close(CLOSE.done, "silent");
      return move({ do: "dropped", link: l, code: CLOSE.done, now, chance: Math.random() });
    }
    if (now - l.heard >= SILENT_MS && (l.pinged === null || l.pinged < l.heard)) pingOnce(l);
    const due = Math.max(l.heard + SILENT_MS, (l.pinged ?? 0) + ANSWER_MS);
    timer = setTimeout(
      timedTask("live watch", () => watch(l)),
      Math.max(50, due - now),
    );
  }

  function move(e: ConnEvent<Link>): void {
    const was = conn;
    const next = stepConn(was, e);
    if (next === was) return;
    conn = next;
    if (next.at !== "gone" && was.at !== "gone" && next.away && !was.away) inRoom(null);
    if (next.at === "open" && was.at === "open") {
      if (next.room === "out" && was.room !== "out") say(next.link, { t: "leave" });
      if (next.room === "joining" && was.room === "out") say(next.link, { t: "join", room });
      return;
    }
    timer = stop(timer);
    if (next.at !== "open") pinger = stop(pinger);
    const now = outside.now();
    switch (next.at) {
      case "connecting":
        timer = setTimeout(
          timedTask("live retry", () => {
            next.link.socket.close(CLOSE.done, "late");
            move({ do: "dropped", link: next.link, code: CLOSE.done, now: outside.now(), chance: Math.random() });
          }),
          Math.max(0, next.since + outside.deadline - now),
        );
        if (was.at !== "connecting") status("connecting");
        return;
      case "open":
        next.link.heard = now;
        ping(next.link, 0);
        watch(next.link);
        return status("open");
      case "down": {
        inRoom(null);
        const fresh = was.at !== "down";
        if (fresh && askWhy(next.failed)) void findOutWhy();
        if (fresh) status("closed");
        if (conn !== next) return;
        if (next.retryAt <= now) return tryNow();
        timer = setTimeout(timedTask("live retry", tryNow), next.retryAt - now);
        return;
      }
      case "gone": {
        pinger = stop(pinger);
        later = stop(later);
        unwake();
        const l = current(was);
        if (was.at === "open" && was.room !== "out" && next.why === "closed") say(was.link, { t: "leave" });
        l?.socket.close(CLOSE.done, "bye");
        if (next.why === "closed") return inRoom(null);
        letGo();
        return status(next.why);
      }
    }
  }

  function welcomed(l: Link, m: Extract<ToClient, { t: "welcome" }>): void {
    if (conn.at !== "open" || conn.link !== l) return;
    if (!conn.away && m.room.split("/")[0] !== room) return say(l, { t: "join", room });
    const restarted = conn.restart;
    rechecked = false;
    move({ do: "welcomed", link: l });
    if (inside(conn) !== l) return;
    l.you = m.you;
    l.clock = new ClockSync(m.time, outside.now());
    l.playout = new Playout();
    l.people.clear();
    l.about.forget();
    for (const r of m.roster) l.people.set(r.id, person(r));
    inRoom(room);
    askAgain();
    sent = null;
    ears.welcome?.(m.you, m.room, m.roster, restarted, m.lines);
    if (motion && sent === null) want(motion);
  }

  function heard(l: Link, text: string): void {
    const m = readToClient(text);
    if (m?.t === "welcome") return welcomed(l, m);
    if (m?.t === "pong") return l.clock?.add(m.c, m.s, outside.now());
    said(l, m ?? text, ears, shown() === l);
  }

  async function findOutWhy(): Promise<void> {
    const check = await confirmSignedIn();
    if (check === "out" || check === "switched") move({ do: "letGo", why: "signedout" });
  }

  function wake(): void {
    const now = outside.now();
    if (conn.at === "open") {
      const l = conn.link;
      if (!l.checking && now - (l.pinged ?? 0) >= SOONEST) {
        pingOnce(l);
        watch(l);
      }
      return;
    }
    if (conn.at === "connecting" && now - conn.since >= SOONEST) conn.link.socket.close(CLOSE.done, "again");
    move({ do: "wake", now });
  }
  const unwake = conn.at === "gone" ? () => undefined : outside.wake(wake);

  async function closed(l: Link, code: number): Promise<void> {
    if (current(conn) !== l) return;
    let next = code;
    if (code === CLOSE.signedOut && !rechecked) {
      rechecked = true;
      l.checking = true;
      const check = await confirmSignedIn();
      if (current(conn) !== l) return;
      next = check === "out" || check === "switched" ? CLOSE.signedOut : CLOSE.done;
    }
    move({ do: "dropped", link: l, code: next, now: outside.now(), chance: Math.random() });
  }

  function tryNow(): void {
    if (conn.at !== "down") return;
    const now = outside.now();
    const l = makeLink(room, now, (link) => say(link, { t: "about" }));
    l.socket.addEventListener("open", () => move({ do: "opened", link: l }));
    l.socket.addEventListener("message", (e) => {
      if (current(conn) !== l) return;
      l.heard = outside.now();
      if (typeof e.data === "string") heard(l, e.data);
      else if (e.data instanceof ArrayBuffer) applySnapshot(l, e.data, ears);
    });
    l.socket.addEventListener("close", (e) => void closed(l, e.code));
    move({ do: "try", link: l, now });
  }

  tryNow();

  return {
    members: () => shown()?.people ?? NOBODY,
    you: () => shown()?.you ?? null,
    move(step, jumped = false) {
      const jump = motion?.jump ?? 0;
      want({ ...step, jump: jumped ? (jump + 1) & 0xff : jump });
    },
    act(kind, arg) {
      const l = inside(conn);
      if (l && paced(outside.now())) say(l, { t: "act", kind, arg });
    },
    send(m) {
      const l = inside(conn);
      if (l) say(l, m);
    },
    sample(id) {
      const l = shown();
      const time = l?.playout.time(outside.now()) ?? null;
      return time === null ? null : (l?.people.get(id)?.track.at(time) ?? null);
    },
    serverNow() {
      const clock = shown()?.clock;
      if (clock) leafAhead = clock.server(0);
      return leafClock(outside.now());
    },
    rtt: () => shown()?.clock?.rtt() ?? null,
    go(next) {
      const moved = next !== null && next !== room;
      room = next ?? room;
      if (moved) move({ do: "away", on: true });
      move({ do: "away", on: next === null });
    },
    state: () => roomState(conn, outside.now()),
    close: () => move({ do: "close" }),
  };
}

export function joinVisit(game: GameId, player: string, ears: LiveEars = {}): LiveRoom | null {
  const visited = parsePlayerId(player);
  return visited === undefined ? null : joinLive(visitRoom(game, visited), ears);
}
