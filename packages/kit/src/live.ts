import { type Balances, type Device, deviceForWidth, readBalances } from "@sequoia-leaf/core";

import { dialog } from "./dialog.ts";
import { el } from "./dom.ts";
import { inCall } from "./launch.ts";
import { type Answer, ask, askAhead, isRecord, listen, type Listening, outside } from "./net.ts";
import type { Trouble } from "./play.ts";
import { asGuest, fromLeaf, leafSpending, onLeaf, said, watch } from "./purse.ts";
import { scope, TAKEN, timedTask } from "./scope.ts";
import { fromTown, inTown, leave, tell } from "./shell.ts";

export interface Member {
  id: string;
  name: string;
  rank: string | null;
  guest: boolean;
  leaf: number;
  level: { number: number; into: number; next: number };
  cursor: number;
  signedInWith: "sequoia" | "discord";
  linked: boolean;
  askLink: boolean;
  leafRole: "on" | "off" | null;
}

export type Shut = "signedout" | "member" | "closed";

export type Where =
  | { mode: "none" }
  | { mode: "live"; me: Member; signIn: string; country: boolean; world: boolean }
  | { mode: "shut"; why: Shut; signIn: string };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export function readMember(v: unknown): Member | null {
  if (!isRecord(v) || !isRecord(v.player) || !isRecord(v.level)) return null;
  const id = str(v.player.id);
  const name = str(v.player.username);
  const leaf = num(v.leaf);
  const level = num(v.level.number);
  const into = num(v.level.xp_into_level);
  const next = num(v.level.xp_for_next_level);
  if (id === null || name === null || leaf === null || level === null || into === null || next === null) return null;
  const rank = str(v.rank);
  return {
    id,
    name,
    rank,
    guest: v.guest === true,
    leaf,
    level: { number: level, into, next },
    cursor: Math.max(0, num(v.event_cursor) ?? 0),
    signedInWith: v.signed_in_with === "discord" ? "discord" : "sequoia",
    linked: v.linked === true || v.signed_in_with !== "discord",
    askLink: v.ask_link === true,
    leafRole: v.leaf_role === "on" || v.leaf_role === "off" ? v.leaf_role : null,
  };
}

async function look(expectedDiscord?: string, greeting?: Promise<Answer>): Promise<Where> {
  const mePath = expectedDiscord ? `/v1/game/me?discord_id=${encodeURIComponent(expectedDiscord)}` : "/v1/game/me";
  const [hello, me] = await Promise.all([
    greeting ?? ask("/v1/game/hello"),
    expectedDiscord ? askAhead(mePath) : ask(mePath),
  ]);
  const signIn = hello.status === 200 && isRecord(hello.body) ? str(hello.body.sign_in) : null;
  if (signIn === null) return { mode: "none" };
  if (me.status === 200) {
    const member = readMember(me.body);
    if (!member) return { mode: "shut", why: "closed", signIn };
    if (member.guest) asGuest();
    leafSpending(isRecord(hello.body) && hello.body.leaf_spending === true);
    fromLeaf(readBalances(me.body) ?? { coins: 0, leaf: member.leaf, version: 0 });
    signedInOn = deviceForWidth(outside.width());
    const hi = isRecord(hello.body) ? hello.body : {};
    return { mode: "live", me: member, signIn, country: hi.country === true, world: hi.world === true };
  }
  if (me.status === 401) return { mode: "shut", why: "signedout", signIn };
  if (me.status === 403) return { mode: "shut", why: "member", signIn };
  return { mode: "shut", why: "closed", signIn };
}

export const townAddress = (): string => new URL("/play/town/", outside.href()).href;

const backTo = (): string => (outside.top() ? outside.href() : townAddress());

export function signInWithDiscord(leafRole = true): void {
  if (inCall()) {
    if (outside.top()) outside.reload();
    else leave();
    return;
  }
  const page = new URL(backTo());
  const role = leafRole ? "" : "&role=0";
  outside.away(`/v1/game/sign-in?to=${encodeURIComponent(page.pathname + page.search)}${role}`);
}

export function linkAccount(signIn: string): void {
  outside.away(signIn + encodeURIComponent(backTo()));
}

let finding: Promise<Where> | null = null;
let found: Where | null = null;
let signedInOn: Device | null = null;

export function start(expectedDiscord?: string, greeting?: Promise<Answer>): Promise<Where> {
  finding ??= look(expectedDiscord, greeting).then((w) => {
    found = w;
    return w;
  });
  return finding;
}

export const where = (): Where => found ?? { mode: "none" };
export const member = (): Member | null => {
  const w = where();
  return w.mode === "live" ? w.me : null;
};
export const countryOpen = (): boolean => {
  const w = where();
  return w.mode === "live" && w.country;
};
/** Whether Leaf has the world's home sites open (`WORLD_OPEN`): its hello says `world: true`. */
export const worldOpen = (): boolean => {
  const w = where();
  return w.mode === "live" && w.world;
};
export const isGuest = (): boolean => member()?.guest === true;
export const device = (): Device | null => (member() === null ? null : signedInOn);

export function restart(): void {
  finding = null;
  found = null;
  signedInOn = null;
}

export interface NoticeButton {
  readonly word: string;
  readonly quiet?: boolean;
  readonly discord?: boolean;
  readonly go: (away: () => void) => void;
}

function signInNotice(title: string): Notice {
  const role = { on: true };
  return {
    title,
    line: "",
    buttons: [{ word: "Sign in with Discord", discord: true, go: () => signInWithDiscord(role.on) }],
    switch: {
      name: "Leaf role in Sequoia's Discord",
      on: () => role.on,
      flip: () => {
        role.on = !role.on;
      },
    },
  };
}

export interface NoticeSwitch {
  readonly name: string;
  readonly on: () => boolean;
  readonly flip: () => void;
}

export interface Notice {
  readonly title: string;
  readonly line: string;
  readonly ask?: boolean;
  readonly keepCard?: boolean;
  readonly buttons: readonly NoticeButton[];
  readonly switch?: NoticeSwitch;
}

const loadAgain = (): void => {
  outside.reload();
};

export function shutNotice(why: Shut): Notice {
  if (why === "member")
    return {
      title: "Members only",
      line: "Guild Town is for Sequoia members.",
      buttons: [{ word: "Try again", go: loadAgain }],
    };
  if (why === "closed")
    return {
      title: "Just a moment",
      line: "The guild's books are closed for a moment. Try again.",
      buttons: [{ word: "Try again", go: loadAgain }],
    };
  if (!outside.top()) return { title: "Signed out", line: "", buttons: [{ word: "Back to town", go: () => leave() }] };
  return signInNotice("Guild Town");
}

function switchLine({ name, on, flip }: NoticeSwitch): HTMLElement {
  const label = el("span", "k-shut-switch-name", { text: name });
  const press = el("button", "k-switch", {
    type: "button",
    role: "switch",
    "aria-label": name,
    onclick: () => {
      flip();
      press.setAttribute("aria-checked", String(on()));
    },
  });
  press.setAttribute("aria-checked", String(on()));
  return el("div", "k-shut-switch", {}, label, press);
}

function show(notice: Notice, scrimLook = notice.ask === true ? "k-ask" : ""): () => void {
  const head = el("h1", notice.ask === true ? "k-title" : "k-title big", { text: notice.title });
  const buttons = notice.buttons.map((b) =>
    el(
      "button",
      b.quiet === true ? "k-btn slate sm wide" : b.discord === true ? "k-btn discord wide" : "k-btn wide",
      { type: "button", onclick: () => b.go(away) },
      b.word,
    ),
  );
  const paper = el(
    "section",
    "k-paper k-rise k-shut",
    { role: "alertdialog" },
    head,
    notice.line === "" ? null : el("p", "", { text: notice.line }),
    ...buttons,
    notice.switch === undefined ? null : switchLine(notice.switch),
  );
  const scrim = el("div", `k-scrim ${scrimLook}`.trim(), {}, paper);
  if (notice.keepCard) scrim.dataset["cards"] = "";
  document.body.append(scrim);
  const done = dialog(paper, head, null);
  buttons[0]?.focus();
  const away = (): void => {
    scrim.remove();
    done();
  };
  return away;
}

// The page's loops and listeners end with its elements, so none of them reaches for one that is gone.
function takePage(): void {
  dispatchEvent(new Event(TAKEN));
  document.body.replaceChildren();
}

export function shutCard(why: Shut): void {
  takePage();
  show(shutNotice(why));
  if (inTown()) tell({ town: "ready" });
}

export function pageCard(title: string, line: string, word: string, go: () => void): void {
  takePage();
  show({ title, line, buttons: [{ word, go }] });
  if (inTown()) tell({ town: "ready" });
}

export const serverCard = (line: string): void => pageCard("No server here", line, "Try again", loadAgain);

export const UNREADABLE = "Your game could not be read. It has been kept; tell the guild.";

export function unreadableCard(): void {
  const back = !outside.top();
  pageCard("Could not be read", UNREADABLE, back ? "Back to town" : "Try again", () => {
    if (back) leave();
    else loadAgain();
  });
}

export function troubleCard(why: Trouble): void {
  if (why === "unreadable") unreadableCard();
  else shutCard(why === "nothing" || why === "no_yard" ? "closed" : why);
}

export type LetGo = "replaced" | "signedout";

export function letGoNotice(why: LetGo, again: () => void): Notice {
  if (why === "signedout") return signInNotice("Signed out");
  const here = (away: () => void): void => {
    away();
    again();
  };
  return {
    title: "Playing somewhere else",
    line: "This page has let go of the town.",
    buttons: [{ word: "Play here", go: here }],
  };
}

export const letGoCard = (why: LetGo, again: () => void): (() => void) => show(letGoNotice(why, again), "k-let-go");

export const noticeCard = (notice: Notice): (() => void) => show(notice);

export async function refreshLeaf(): Promise<Member | null> {
  if (!member()) return null;
  const a = await ask("/v1/game/me");
  const m = a.status === 200 ? readMember(a.body) : null;
  if (!m) return null;
  const word = readBalances(a.body);
  if (word) fromLeaf(word);
  return m;
}

export type SessionCheck = "same" | "out" | "switched" | "unknown";

export async function stillSignedIn(): Promise<SessionCheck> {
  const a = await ask("/v1/game/me");
  if (a.status === 401) return "out";
  if (a.status !== 200) return "unknown";
  const me = readMember(a.body);
  if (!me) return "unknown";
  return me.id === member()?.id ? "same" : "switched";
}

export async function confirmSignedIn(): Promise<SessionCheck> {
  const first = await stillSignedIn();
  if (first !== "out") return first;
  await new Promise<void>((resolve) => {
    scope().after(250, resolve, "live retry");
  });
  return stillSignedIn();
}

export const NEWS_SETTLES = 400;

export function followLeaf(
  heard: (type: string, data: unknown, id: number) => void = () => undefined,
  fresh: (me: Member) => void = () => undefined,
): Listening {
  if (isGuest()) return { stop: () => undefined };
  const following = member();
  const since = following?.cursor;
  let soon: ReturnType<typeof setTimeout> | null = null;
  const ears = listen(
    "/v1/me/events/stream",
    (e) => {
      heard(e.type, e.data, e.id);
      soon ??= setTimeout(
        timedTask("live update", () => {
          soon = null;
          if (member()?.id === following?.id) void refreshLeaf().then((m) => m && fresh(m));
        }),
        NEWS_SETTLES,
      );
    },
    since === undefined ? {} : { after: since },
  );
  return {
    stop() {
      ears.stop();
      if (soon !== null) clearTimeout(soon);
    },
  };
}

/** Private Works news, read the same way live and from Town's letter. */
export function accoladeLine(event: unknown): string | null {
  const id = isRecord(event) && isRecord(event.data) ? event.data.id : null;
  if (id === "makes-everything") return "Your yard makes every good.";
  if (id === "all-on-one-plot") return "One plot makes every good.";
  return null;
}

export function keepLeaf(announce?: (text: string) => void): () => void {
  if (inTown()) {
    const heard = fromTown((msg) => {
      if (msg.town === "purse" && member()) fromLeaf(msg.purse);
      if (msg.town === "accolade") announce?.(msg.text);
    });
    const saying = watch((_p, why) => {
      const word = said();
      if (why === "Leaf" && word) tell({ town: "purse", purse: word });
    });
    return () => {
      heard();
      saying();
    };
  }
  if (!member()) return () => undefined;
  const away = followPurse();
  if (isGuest()) return away;
  const ears = followLeaf((type, event) => {
    const line = type === "accolade_earned" && accoladeLine(event);
    if (line) announce?.(line);
  });
  return () => {
    away();
    ears.stop();
  };
}

function inViewAgain(): void {
  if (document.visibilityState === "visible") void refreshLeaf();
}

export function followPurse(): () => void {
  if (typeof document === "undefined" || !onLeaf()) return () => undefined;
  document.addEventListener("visibilitychange", inViewAgain);
  return () => document.removeEventListener("visibilitychange", inViewAgain);
}

export interface Passing {
  ready(): void;
  stop(): void;
}

export function passPurse(say: (word: Balances) => void): Passing {
  let ready = false;
  const stop = watch((_p, why) => {
    const word = said();
    if (ready && why === "Leaf" && word) say(word);
  });
  return {
    ready() {
      ready = true;
      const word = said();
      if (word) say(word);
    },
    stop,
  };
}
