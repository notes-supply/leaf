// Talk in the town and the camps: the dock's chat button, one line to type in, the room's log, and
// a line over the speaker's head. The server says what is said; a line it holds is shown only here.
import { type Held, type Line, tidy } from "@sequoia-leaf/core";
import { asking, asksAgain, el, pressedTwice, shown } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";

import { say } from "./actors.ts";
import { bubbleSecs, ChatLog, heldWords, type Logged } from "./chatlog.ts";
import { type Actor, G, hooks } from "./game.ts";
import { closeCard, setDockEnd } from "./hud.ts";
import { PAL } from "./sprites.ts";

/** What the server says of talk (`GET /v1/game/talk`). */
interface Talk {
  readonly open: boolean;
  readonly who: "everyone" | "members";
  readonly most: number;
}

const readTalk = (v: unknown): Talk | null =>
  isRecord(v) &&
  typeof v.open === "boolean" &&
  (v.who === "everyone" || v.who === "members") &&
  typeof v.most === "number"
    ? { open: v.open, who: v.who, most: v.most }
    : null;

// The count of what is left shows from this many graphemes before the most.
const COUNT_FROM = 20;
const NOTE_MS = 5000;

const BUBBLE = [
  "............",
  ".wwwwwwwwww.",
  "wwwwwwwwwwww",
  "wwwwwwwwwwww",
  "wwnnwnnwnnww",
  "wwnnwnnwnnww",
  "wwwwwwwwwwww",
  "cwwwwwwwwwwc",
  ".cccwwccccc.",
  "...cwc......",
  "...cc.......",
  "...c........",
];

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const countOf = (text: string): number => [...graphemes.segment(text)].length;
const clockOf = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const chat: {
  log: ChatLog;
  talk: Talk | null;
  room: string | null;
  open: "shut" | "line" | "log";
  life: Scope | null;
  note: { text: string; drop: () => void } | null;
  picked: number | null;
  reported: Set<number>;
  box: Box | null;
  button: HTMLElement | null;
} = {
  log: new ChatLog(),
  talk: null,
  room: null,
  open: "shut",
  life: null,
  note: null,
  picked: null,
  reported: new Set(),
  box: null,
  button: null,
};

/** Whether this page may talk where it is now: the server has talk open to you, and you are in a room. */
export const talkOpen = (): boolean => {
  const t = chat.talk;
  return t !== null && t.open && chat.room !== null && !(t.who === "members" && member()?.guest === true);
};

export const chatOpen = (): boolean => chat.open !== "shut";

async function readAgain(): Promise<void> {
  const a = await ask("/v1/game/talk");
  chat.talk = a.status === 200 ? readTalk(a.body) : null;
  showButton();
}

function buttonOf(): HTMLElement {
  if (chat.button) return chat.button;
  const art = shown(outlined(bitmap(BUBBLE, PAL), INK), 1);
  const b = el("button", "k-slot", { type: "button", id: "talk", "aria-label": "Chat" }, art);
  scope().on(b, "click", () => (chat.open === "log" ? closeChat() : openChat("log")));
  chat.button = b;
  return b;
}

// The button and the field follow whether talk is open.
function showButton(): void {
  const on = talkOpen();
  setDockEnd(on ? buttonOf() : null);
  chat.button?.classList.toggle("lit", chat.open === "log");
  if (!on && chat.open !== "shut") closeChat();
}

/** Into a room: its last lines fill the log (never bubbles), and whether talk is open is read again. */
export function chatEntered(room: string, lines: readonly Line[] = []): void {
  chat.log.entered(room, lines);
  chat.room = room;
  chat.picked = null;
  void readAgain();
  draw();
}

/** Out of the room, or the link to it lost: lines still waiting will get no answer. */
export function chatLeft(): void {
  if (chat.room === null) return;
  chat.log.left();
  chat.room = null;
  if (G.player?.sayDim) G.player.say = "";
  showButton();
  draw();
}

/** A line said in the room; `actor` is who said it, if they are drawn here. */
export function chatSaid(line: Line, c: number | undefined, actor: Actor | null): void {
  const logged = chat.log.said(line, c);
  if (!logged) return;
  const me = G.player;
  if (c !== undefined && me) {
    if (me.sayDim && me.say === line.text) me.sayDim = false;
  } else if (actor) say(actor, line.text, bubbleSecs(line.text));
  draw();
}

/** Runtime data changed: `talk` is read again. */
export function chatData(name: string): void {
  if (name === "talk") void readAgain();
}

/** Your line, held: it goes, and you are told why. */
export function chatHeld(c: number, why: Held, until: number | undefined): void {
  const gone = chat.log.held(c);
  // Not a line of ours waiting (an item's use, answered the same way): not chat's to tell.
  if (!gone) return;
  const me = G.player;
  if (me?.sayDim && me.say === gone.text) {
    me.say = "";
    me.sayDim = false;
  }
  if (why === "closed") void readAgain();
  tell(heldWords(why, until, (ms) => clockOf.format(ms)));
  draw();
}

function tell(text: string): void {
  chat.note?.drop();
  const drop = scope().after(NOTE_MS, () => {
    chat.note = null;
    draw();
  });
  chat.note = { text, drop };
  draw();
}

/** Opens the line to type in; with `log`, the room's lines above it too. */
export function openChat(open: "line" | "log"): void {
  if (!talkOpen()) return;
  if (chat.open === "shut") {
    closeCard();
    chat.life = scope();
  }
  chat.open = open;
  chat.picked = null;
  draw();
  chat.box?.field.focus({ preventScroll: true });
  showButton();
}

export function closeChat(): void {
  if (chat.open === "shut") return;
  chat.open = "shut";
  chat.picked = null;
  chat.life?.close();
  chat.life = null;
  chat.box?.field.blur();
  draw();
  showButton();
}

function send(): void {
  const field = chat.box?.field;
  const t = chat.talk;
  const me = member();
  if (!field || !t || !me) return;
  const tidied = tidy(field.value, t.most);
  if (!tidied.ok) {
    if (tidied.why === "empty") return closeChat();
    return tell(heldWords("too_long", undefined, () => ""));
  }
  const line = chat.log.say(tidied.text, { player: me.id, name: me.name }, Date.now());
  if (line.c === null || !hooks.say(line.c, tidied.text)) {
    chat.log.held(line.c ?? -1);
    return tell(heldWords("closed", undefined, () => ""));
  }
  field.value = "";
  const p = G.player;
  if (p) {
    say(p, tidied.text, bubbleSecs(tidied.text));
    p.sayDim = true;
  }
  if (chat.open === "line") closeChat();
  else draw();
}

async function report(n: number): Promise<void> {
  const a = await ask("/v1/game/talk/reports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ n }),
  });
  if (a.status === 200) chat.reported.add(n);
  else tell("That report didn't go through. Try again.");
  draw();
}

interface Box {
  readonly root: HTMLElement;
  readonly log: HTMLElement;
  readonly list: HTMLElement;
  readonly note: HTMLElement;
  readonly line: HTMLElement;
  readonly field: HTMLInputElement;
  readonly count: HTMLElement;
}

// The line sits over a phone's keyboard: how much of the page the keyboard covers.
function overKeyboard(root: HTMLElement): void {
  const v = typeof visualViewport === "undefined" ? null : visualViewport;
  const covered = v ? Math.max(0, window.innerHeight - v.offsetTop - v.height) : 0;
  root.style.setProperty("--kb", `${Math.round(covered)}px`);
}

// Made once and kept: the field is never put back into the page, which would close a phone's keyboard.
function boxOf(): Box {
  if (chat.box) return chat.box;
  const life = scope();
  const field = el("input", "k-field", {
    type: "text",
    autocomplete: "off",
    enterKeyHint: "send",
    maxLength: 400,
    placeholder: "Say something",
    "aria-label": "Say something",
  });
  const count = el("span", "count");
  const list = el("div", "log k-scroll", { role: "log", "aria-label": "Chat" });
  const box: Box = {
    root: el("div", "", { id: "chat", hidden: true }),
    log: el("div", "k-plaque chat-log", {}, list),
    list,
    note: el("div", "k-plaque note", { role: "status" }),
    line: el("div", "k-plaque chat-line", {}, field, count),
    field,
    count,
  };
  box.root.append(box.log, box.note, box.line);
  document.body.append(box.root);
  life.on(field, "keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") send();
    else if (e.key === "Escape") closeChat();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  life.on(field, "input", () => draw());
  life.on(list, "click", (e) => picked(e.target));
  const v = typeof visualViewport === "undefined" ? null : visualViewport;
  if (v) {
    life.on(v, "resize", () => overKeyboard(box.root));
    life.on(v, "scroll", () => overKeyboard(box.root));
  }
  chat.box = box;
  return box;
}

function picked(on: EventTarget | null): void {
  if (!(on instanceof Element) || on.closest(".report")) return;
  const n = Number(on.closest<HTMLElement>("[data-n]")?.dataset.n);
  if (!Number.isInteger(n)) return;
  chat.picked = chat.picked === n ? null : n;
  draw();
}

function reportOf(n: number): HTMLElement {
  const spend = { on: `report:${n}`, price: 0 };
  if (chat.reported.has(n)) return el("span", "report k-dim", { text: "Reported" });
  const press = el(
    "button",
    `report k-btn sm${asking(spend) ? " asking" : ""}`,
    { type: "button" },
    asksAgain(spend, ["Report"], "Report?"),
  );
  const life = chat.life;
  if (life)
    life.on(press, "click", () => {
      if (pressedTwice(life, spend, draw)) void report(n);
    });
  return press;
}

function rowOf(l: Logged, you: string | undefined): HTMLElement {
  const words = [el("b", "", { text: l.name }), " ", el("span", "", { text: l.text })];
  if (l.player === you || l.n === null) return el("div", `line${l.n === null ? " k-dim" : ""}`, {}, ...words);
  const row = el("button", "line", { type: "button", "data-n": l.n }, ...words);
  return chat.picked === l.n ? el("div", "picked", {}, row, reportOf(l.n)) : row;
}

function draw(): void {
  const open = chat.open !== "shut";
  if (!open && !chat.note && !chat.box) return;
  const box = boxOf();
  box.root.hidden = !open && !chat.note;
  overKeyboard(box.root);
  box.note.hidden = !chat.note;
  box.note.textContent = chat.note?.text ?? "";
  box.line.hidden = !open;
  const left = (chat.talk?.most ?? 0) - countOf(box.field.value);
  box.count.hidden = left > COUNT_FROM;
  box.count.textContent = String(left);
  box.count.classList.toggle("over", left < 0);
  box.log.hidden = chat.open !== "log";
  if (box.log.hidden) return;
  const you = member()?.id;
  const list = box.list;
  const atEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 4;
  const lines = chat.log.lines();
  list.replaceChildren(
    ...(lines.length > 0
      ? lines.map((l) => rowOf(l, you))
      : [el("div", "k-dim", { text: "Nobody has said anything yet." })]),
  );
  if (atEnd) list.scrollTop = list.scrollHeight;
}
