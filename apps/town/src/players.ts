import type { ToServer } from "@sequoia-leaf/core";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { type Emote, EMOTES } from "@sequoia-leaf/kit/emotes.ts";
import { type LetGo, letGoCard, member, where } from "@sequoia-leaf/kit/live.ts";
import { CREAM } from "@sequoia-leaf/kit/palette.ts";
import {
  joinLive,
  leafClock,
  leafKnown,
  type LiveEars,
  type LiveMember,
  type LiveRoom,
  type Step,
} from "@sequoia-leaf/kit/realtime.ts";
import { heardLive } from "@sequoia-leaf/kit/report.ts";
import { bake, type Body, lookFor, NOBODY, paintSkin, skinOf } from "@sequoia-leaf/kit/skin.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { clamp, pick, type Pt } from "@sequoia-leaf/kit/util.ts";
import { zAt } from "@sequoia-leaf/town/clock.ts";
import type { Ground } from "@sequoia-leaf/town/map/grid.ts";
import { TOWN } from "@sequoia-leaf/town/map/map.ts";

import { cardLine } from "./about.ts";
import { face, feet, footfall, headOf, hop, makeActor, onScreen, putAs, say, stepActor } from "./actors.ts";
import { unread } from "./board.ts";
import { chatData, chatEntered, chatHeld, chatLeft, chatSaid } from "./chat.ts";
import { emoteOver, float } from "./fx.ts";
import { type Actor, G, hooks, ROOM, type Seat, SEED, toPage } from "./game.ts";
import { guild } from "./guild.ts";
import { closeCard, closePanel, showCard } from "./hud.ts";
import { playShow } from "./itemfx.ts";
import { campChanged, campEntered, whoseCamp } from "./leaf.ts";
import { GUEST, rankName } from "./live.ts";
import {
  Company,
  type Fellow,
  linkShown,
  type LiveAt,
  liveAt,
  NAMED_FOR,
  othersIn,
  sameLive,
  stepOf,
} from "./motion.ts";
import { newsMoment } from "./notes.ts";
import type { Place } from "./screen.ts";
import { itemEars, wornIn } from "./shelf.ts";
import { touchThing } from "./town.ts";
import { dozy, followLive } from "./visitors.ts";
import { awayFor, inGame, type Where } from "./where.ts";

const ALONE_AFTER = 5000;

export const EMOTE_NAMES: Readonly<Record<Emote, string>> = {
  wave: "Wave",
  cheer: "Cheer",
  laugh: "Laugh",
  heart: "Heart",
};

interface Drawn {
  a: Actor;
  seat: Seat;
  open: Body;
  shut: Body | null;
  z: number;
  px: number;
  py: number;
  pjump: number | null;
  pwalked: number;
}

interface SkinTarget {
  open: Body;
  shut: Body | null;
}

const skinState: {
  nobody: Body | null;
  real: Map<string, Body>;
  looks: Map<string, Body>;
  queue: { target: SkinTarget; player: string; name: string; img: HTMLImageElement | null }[];
  actors: Actor[];
  ids: Set<string>;
  dirty: boolean;
  roomCache: { id: string; name: string; rank: string | null }[] | null;
  roomDirty: boolean;
} = {
  nobody: null,
  real: new Map(),
  looks: new Map(),
  queue: [],
  actors: [],
  ids: new Set(),
  dirty: true,
  roomCache: null,
  roomDirty: true,
};

const sharedNobody = (): Body => (skinState.nobody ??= bake(paintSkin(NOBODY)));

function requestSkin(target: SkinTarget, player: string, name: string): void {
  if (skinState.real.has(player)) return;
  if (!skinState.looks.has(name)) skinState.queue.push({ target, player, name, img: null });
  const img = new Image();
  img.addEventListener("load", () => {
    skinState.queue.unshift({ target, player, name, img });
  });
  img.src = skinOf(player);
}

function initialBody(player: string, name: string): Body {
  return skinState.real.get(player) ?? skinState.looks.get(name) ?? sharedNobody();
}

function syncLiveLists(): void {
  if (!skinState.dirty) return;
  skinState.dirty = false;
  skinState.actors.length = 0;
  skinState.ids.clear();
  for (const f of company.all()) {
    skinState.actors.push(f.own.a);
    skinState.ids.add(f.who.player);
  }
}

function drainSkinQueue(): void {
  const job = skinState.queue.shift();
  if (!job) return;
  if (job.img) {
    try {
      const body = bake(job.img);
      if (skinState.real.size >= 64) skinState.real.clear();
      skinState.real.set(job.player, body);
      job.target.open = body;
      job.target.shut = null;
    } catch {}
    return;
  }
  if (skinState.real.has(job.player)) return;
  let body = skinState.looks.get(job.name);
  if (!body) {
    if (skinState.looks.size >= 64) skinState.looks.clear();
    body = bake(paintSkin(lookFor(job.name)));
    skinState.looks.set(job.name, body);
  }
  job.target.open = body;
  job.target.shut = null;
}

const company = new Company<Drawn>(drawnOf, {
  emote: (f, kind) => {
    express(f.own.a, kind);
  },
  touch: (name) => {
    if (inTown()) touchThing(name, false);
  },
  status: (s) => {
    heardLive(s);
    // Keep an open draft during a restart. Sending still needs a welcome.
    const state = room?.state();
    if (s !== "open" && !(state?.at === "down" && state.restarting)) chatLeft();
    if (s === "replaced" || s === "signedout") letGoOf(s);
    showLink();
  },
});
let room: LiveRoom | null = null;
let stage: LiveAt = { at: "shut" };
let said: { was: Pt; step: Step; at: number } | null = null;

const isLive = (): boolean => where().mode === "live" && member() !== null;
const inTown = (): boolean => stage.at === "room" && stage.room === ROOM;

const rankOf = (m: LiveMember): string => (m.guest ? GUEST : m.rank === null ? "" : rankName(m.rank));

export const knownRanks = new Map<string, string>();
export const stirred = new Map<string, number>();
const learn = (m: LiveMember): void => {
  const rank = rankOf(m);
  if (rank === "") knownRanks.delete(m.player);
  else knownRanks.set(m.player, rank);
};

// Items used and worn in the room: who used one is a member's figure, or this player's own.
const items = itemEars((id) => (id === room?.you() ? G.player : (company.byId(id)?.own.a ?? null)), playShow);

const ears: LiveEars = {
  ...company.ears,
  welcome(you, name, roster, restarted, lines) {
    company.ears.welcome?.(you, name, roster, restarted);
    chatEntered(name, lines);
    wornIn.welcome(roster);
    skinState.roomDirty = true;
    for (const m of roster) learn(m);
    showLink();
    if (name.startsWith("camp:")) void campEntered();
  },
  joined(m) {
    company.ears.joined?.(m);
    wornIn.joined(m);
    skinState.roomDirty = true;
    learn(m);
  },
  left(id) {
    company.ears.left?.(id);
    wornIn.left(id);
    skinState.roomDirty = true;
  },
  act(id, kind, arg) {
    const f = company.byId(id);
    if (f) stirred.set(f.who.player, leafNow());
    company.ears.act?.(id, kind, arg);
  },
  changed(rev) {
    void campChanged(rev);
  },
  said: (line, c) => chatSaid(line, c, liveActor(line.player)),
  held(c, why, until) {
    chatHeld(c, why, until);
    items.held?.(c, why, until);
  },
  data(name, rev) {
    chatData(name);
    items.data?.(name, rev);
  },
  used: (m) => items.used?.(m),
  wore: (id, wears) => items.wore?.(id, wears),
};

/** Only a connected room can accept a press. */
export function sendLive(m: ToServer): boolean {
  if (room?.state().at !== "in") return false;
  room.send(m);
  return true;
}

function alone(): boolean {
  const s = room?.state();
  return s?.at === "down" && !s.restarting && s.ms > ALONE_AFTER;
}

export function roomNow(): { id: string; name: string; rank: string | null }[] | null {
  if (!room || room.you() === null || alone() || !inTown()) return null;
  if (!skinState.roomDirty && skinState.roomCache) return skinState.roomCache;
  skinState.roomDirty = false;
  skinState.roomCache = [...room.members().values(), ...company.awaited().map((f) => f.who)].map((m) => {
    const rank = rankOf(m);
    return { id: m.player, name: m.name, rank: rank === "" ? null : rank };
  });
  return skinState.roomCache;
}

const seatAt = (x: number, y: number, dir: Actor["dir"]): Seat => ({
  x,
  y,
  dir,
  from: { x, y },
  at: "fire",
  taken: false,
});

function drawnOf(m: LiveMember): Drawn {
  skinState.dirty = true;
  const open = initialBody(m.player, m.name);
  const a = makeActor({ name: m.name, rank: rankOf(m), level: 0, voice: 0 }, open, 0, 0);
  a.id = m.player;
  a.alpha = 0;
  a.doing = "walk";
  const d: Drawn = { a, seat: seatAt(0, 0, 0), open, shut: null, z: 0, px: 0, py: 0, pjump: null, pwalked: 0 };
  requestSkin(d, m.player, m.name);
  return d;
}

function letGoOf(why: LetGo): void {
  company.goAll();
  closeEmotes();
  letGoCard(why, () => {
    room = null;
    showLink();
    if (stage.at === "room") enterRoom(stage.room);
  });
}

function enterRoom(name: string): void {
  if (!isLive()) return;
  said = null;
  chatLeft();
  if (room) room.go(name);
  else room = joinLive(name, ears);
}

export function onStage(place: Place | null): void {
  const to = liveAt(place, whoseCamp());
  if (sameLive(to, stage)) return;
  stage = to;
  for (const f of company.clear()) f.own.a.away = true;
  skinState.queue.length = 0;
  skinState.dirty = true;
  skinState.roomDirty = true;
  closeEmotes();
  chatLeft();
  if (to.at === "room") enterRoom(to.room);
  else if (to.at === "away") room?.go(null);
  else {
    room?.close();
    room = null;
  }
  showLink();
}

export function inRoom(): boolean {
  const s = room?.state();
  return s !== undefined && s.at !== "away" && s.at !== "gone";
}

export const leafNow = (): number => room?.serverNow() ?? leafClock(Date.now());
// A page without a build stamp waits for Leaf's clock before showing dated news.
const BUILT =
  typeof document === "undefined"
    ? 0
    : Number(document.querySelector("script[data-guard]")?.getAttribute("data-built-at") ?? 0);
export const newsNow = (): number => newsMoment(leafNow(), leafKnown(), BUILT);
const unreadCache = { at: -1, val: false };
export function unreadNow(): boolean {
  const now = performance.now();
  if (now >= unreadCache.at && now - unreadCache.at < 200) return unreadCache.val;
  unreadCache.at = now;
  return (unreadCache.val = unread(newsNow()));
}

interface LivePlace {
  readonly ground: Ground;
  readonly seen: (at: Pt) => number;
}
const IN_TOWN: LivePlace = { ground: TOWN, seen: () => 1 };

export function stepPlayers(me: Actor, dt: number, jumped: boolean, at: LivePlace = IN_TOWN): void {
  if (room) {
    const step = stepOf(me, jumped ? null : (said?.was ?? null), dt);
    room.move(step, jumped);
    said = { was: { x: me.x, y: me.y }, step, at: Date.now() };
  }
  drawOthers(dt, at);
}

const dozes = (w: Where | undefined, now: number): boolean => w !== undefined && inGame(w) && awayFor(w, now) !== null;

function drawOthers(dt: number, at: LivePlace): void {
  drainSkinQueue();
  if (alone()) {
    company.goAll();
    chatLeft();
  }
  if (room?.state().at === "down") showLink();
  for (const f of company.all()) {
    f.own.px = f.fig.x;
    f.own.py = f.fig.y;
    f.own.pjump = f.fig.jump;
    f.own.pwalked = f.own.a.walked;
  }
  const { came, went } = company.step((id) => room?.sample(id) ?? null, dt);
  if (came.length > 0 || went.length > 0) {
    skinState.dirty = true;
    skinState.roomDirty = true;
  }
  const now = leafNow();
  const all = guild.whereabouts();
  for (const f of company.all()) {
    if (f.own.pjump === f.fig.jump && (f.own.px !== f.fig.x || f.own.py !== f.fig.y)) stirred.set(f.who.player, now);
    const a = f.own.a;
    stepActor(a, dt);
    dress(f, dozes(all.get(f.who.player), now));
    a.alpha *= at.seen(a);
    if (a.moving) footfall(a, f.own.pwalked, at.ground);
  }
  for (const f of came) f.own.a.named = G.t + NAMED_FOR;
  for (const f of went) f.own.a.away = true;
  if (plaque && G.player?.moving) closeEmotes();
  placeEmotes();
}

function dress(f: Fellow<Drawn>, idle: boolean): void {
  const { fig, own } = f;
  const a = own.a;
  a.who =
    a.who.name === f.who.name && a.who.rank === rankOf(f.who)
      ? a.who
      : { ...a.who, name: f.who.name, rank: rankOf(f.who) };
  a.away = false;
  a.x = fig.x;
  a.y = fig.y;
  a.dir = fig.dir;
  a.walked = fig.walked;
  a.alpha = fig.alpha;
  a.moving = fig.moving;
  if (fig.seated || idle) {
    const dir = fig.seated ? fig.dir : 0;
    Object.assign(own.seat, { x: fig.x, y: fig.y, dir, from: { x: fig.x, y: fig.y } });
    putAs(a, own.seat);
    a.dir = dir;
    a.sat = -9;
  } else putAs(a, null);
  a.body = idle ? (own.shut ??= dozy(own.open)) : own.open;
  if (!idle) return;
  const z = zAt(SEED, a.id, G.now);
  if (z === own.z) return;
  own.z = z;
  if (a.alpha > 0.5 && onScreen(fig.x, fig.y)) float(fig.x + 4, fig.y - 20, "z", CREAM, 1.4);
}

export function livePlayers(): readonly Actor[] {
  syncLiveLists();
  return skinState.actors;
}

const isLivePlayer = (a: Actor): boolean => livePlayers().includes(a);

function liveActor(id: string): Actor | null {
  return company.all().find((f) => f.who.player === id && !f.fig.gone)?.own.a ?? null;
}

function othersHere(): number | null {
  const you = room?.you() ?? null;
  return room && you !== null && !alone() ? othersIn(room.members(), you) : null;
}

export const othersInTown = (): number | null => (inTown() ? othersHere() : null);

followLive({
  ids: () => {
    syncLiveLists();
    return skinState.ids;
  },
  actor: liveActor,
  body: initialBody,
  load: requestSkin,
});

function express(a: Actor, kind: Emote): void {
  hop(a);
  emoteOver(a, kind);
  if (!a.you && !onScreen(a.x, a.y)) return;
  if (kind === "cheer") sfx.cheer();
  else if (kind === "laugh") sfx.boing();
  else if (kind === "heart") sfx.twinkle();
  else sfx.pop();
}

hooks.tell = (name) => room?.act("touch", name);
hooks.say = (c, text) => {
  if (room?.state().at !== "in") return false;
  room.send({ t: "say", c, text });
  return true;
};

export const aboutLine = (who: Actor) => (): string =>
  cardLine(guild.whereabouts().get(who.id), leafNow(), member()?.id ?? "") ?? "";

export function meetLive(who: Actor): boolean {
  if (who.you && inRoom()) {
    if (!plaqueWas) openEmotes();
  } else if (who.you) {
    hop(who);
    say(who, pick(["that's me", "hello, me", "o/"], Math.random()), 1.6);
  } else if (isLivePlayer(who)) showCard(who, aboutLine(who), () => waveAt(who));
  else return false;
  return true;
}

export function emote(kind: Emote): void {
  const p = G.player;
  if (!p) return;
  express(p, kind);
  room?.act("emote", kind);
}

function waveAt(a: Actor): void {
  const p = G.player;
  if (p && !p.seat) face(p, a.x, a.y);
  emote("wave");
}

let plaque: HTMLElement | null = null;
let plaqueWas = false;

export function touched(): void {
  plaqueWas = plaque !== null;
  closeEmotes();
}

function openEmotes(): void {
  closeEmotes();
  const buttons = EMOTES.map((kind) => {
    const b = el("button", "k-btn wood icon", { type: "button", "aria-label": EMOTE_NAMES[kind] }, icon(kind));
    b.addEventListener("click", () => {
      closeEmotes();
      emote(kind);
    });
    return b;
  });
  plaque = el("div", "k-plaque", { id: "emotes", role: "group", "aria-label": "Emotes" }, ...buttons);
  document.body.append(plaque);
  placeEmotes();
  buttons[0]?.focus({ preventScroll: true });
}

function closeEmotes(): void {
  plaque?.remove();
  plaque = null;
}

const emotesOpen = (): boolean => plaque !== null;

function placeEmotes(): void {
  const p = G.player;
  if (!plaque || !p) return;
  const at = feet(p);
  const top = toPage(at.x, at.y - headOf(p) - 3);
  const half = plaque.offsetWidth / 2 + 4;
  plaque.style.left = `${Math.round(clamp(top.x, half, Math.max(half, window.innerWidth - half)))}px`;
  plaque.style.top = `${Math.round(Math.max(plaque.offsetHeight + 4, top.y))}px`;
}

let link: HTMLElement | null = null;

const shownNow = (): ReturnType<typeof linkShown> => (stage.at === "room" ? linkShown(room?.state() ?? null) : "none");

function showLink(): void {
  const shown = shownNow();
  if (shown === "reconnecting" && !link) {
    link = el("div", "", { id: "link", role: "status" }, el("span", "k-plaque", {}, "Reconnecting…"));
    (document.getElementById("top") ?? document.body).append(link);
  }
  const hidden = shown !== "reconnecting";
  if (link && link.hidden !== hidden) link.hidden = hidden;
}

export const liveHandles = {
  players: (): {
    name: string;
    player: string;
    x: number;
    y: number;
    moving: boolean;
    seated: boolean;
    facing: number;
    alpha: number;
  }[] =>
    company
      .all()
      .filter((f) => !f.fig.gone)
      .map((f) => {
        const m = room?.sample(f.id) ?? null;
        return {
          name: f.who.name,
          player: f.who.player,
          x: m?.x ?? f.fig.x,
          y: m?.y ?? f.fig.y,
          moving: f.fig.moving,
          seated: f.fig.seated,
          facing: f.fig.dir,
          alpha: Math.round(f.fig.alpha * 100) / 100,
        };
      }),
  told: (): { step: Step; at: number } | null => (said ? { step: said.step, at: said.at } : null),
  link: () => ({
    state: room?.state() ?? null,
    room: stage.at === "room" ? stage.room : null,
    shown: shownNow(),
    you: room?.you() ?? null,
    others: othersHere(),
    rtt: room?.rtt() ?? null,
  }),
};

export function putAway(own: () => boolean = () => false): boolean {
  if (emotesOpen()) closeEmotes();
  else if (G.panel) closePanel();
  else if (!own()) return closeCard();
  return true;
}
