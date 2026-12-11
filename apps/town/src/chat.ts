// Talk in the town and the camps: the dock's chat button, one line to type in, the room's log, and
// a line over the speaker's head. The server says what is said; a line it holds is shown only here.
import { type Held, type Line, MOST_UNITS, tidy } from "@sequoia-leaf/core";
import { asking, asksAgain, el, keepingFocus, pic, pressedTwice, shown } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { say } from "./actors.ts";
import { bubbleSecs, ChatLog, heldWords, type Logged } from "./chatlog.ts";
import { faceFor } from "./faces.ts";
import { type Actor, G, hooks } from "./game.ts";
import { closeCard, setDockEnd } from "./hud.ts";
import { TOWN_KEYS } from "./keymap.ts";
import { PAL } from "./sprites.ts";
import { drawnAs } from "./visitors.ts";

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

const FLAG = ["w.......", "wrrr....", "wrrRrrr.", "wrrRrr..", "w..Rrrr.", "c.......", "c.......", "c......."];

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

async function readAgain(): Promise<void> {
  const a = await ask("/v1/game/talk");
  chat.talk = a.status === 200 ? readTalk(a.body) : null;
  showButton();
}

function buttonOf(): HTMLElement {
  if (chat.button) return chat.button;
  const art = shown(outlined(bitmap(BUBBLE, PAL), INK), 1);
  const b = el("button", "k-slot", { type: "button", id: "talk", "aria-label": "Chat" }, art);
  tip(b, () => TOWN_KEYS.titled("Chat", "chat"));
  scope().on(b, "click", () => (chat.open === "log" ? closeChat() : openChat("log")));
  chat.button = b;
  return b;
}

// The button and the field follow whether talk is open.
function showButton(): void {
  const on = talkOpen();
  setDockEnd(on ? buttonOf() : null);
  chat.button?.classList.toggle("lit", chat.open === "log");
  chat.button?.setAttribute("aria-expanded", String(chat.open === "log"));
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
    chat.life.on(document, "pointerdown", (e) => {
      if (e.target instanceof Node && !chat.box?.root.contains(e.target) && !chat.button?.contains(e.target))
        closeChat();
    });
  }
  chat.open = open;
  chat.picked = null;
  draw(true);
  chat.box?.field.focus({ preventScroll: true });
  showButton();
}

/** Whether chat took the press of Back. */
export function closeChat(): boolean {
  if (chat.open === "shut") return false;
  chat.open = "shut";
  chat.picked = null;
  chat.life?.close();
  chat.life = null;
  chat.box?.field.blur();
  draw();
  showButton();
  return true;
}

function send(): void {
  const field = chat.box?.field;
  const t = chat.talk;
  const me = member();
  if (!field || !t || !me) return;
  const tidied = tidy(field.value, t.most);
  if (!tidied.ok) {
    if (tidied.why === "empty") closeChat();
    else tell(heldWords("too_long", undefined, () => ""));
    return;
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
  else draw(true);
}

async function report(n: number): Promise<void> {
  const a = await ask("/v1/game/talk/reports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ n }),
  });
  if (a.status !== 200) return tell("That report didn't go through. Try again.");
  chat.reported.add(n);
  draw();
}

interface Box {
  readonly root: HTMLElement;
  readonly list: HTMLElement;
  readonly note: HTMLElement;
  readonly line: HTMLElement;
  readonly field: HTMLTextAreaElement;
  readonly count: HTMLElement;
  readonly submit: HTMLButtonElement;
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
  const field = el("textarea", "k-field", {
    rows: 1,
    autocomplete: "off",
    enterKeyHint: "send",
    maxLength: MOST_UNITS,
    placeholder: "Say something",
    "aria-label": "Say something",
  });
  const count = el("span", "count");
  const submit = el("button", "k-btn send", { type: "button", text: "Send" });
  const list = el("div", "log k-scroll", { role: "log", "aria-label": "Chat" });
  const box: Box = {
    root: el("div", "", { id: "chat", hidden: true }),
    list,
    note: el("div", "chat-note", { role: "status" }),
    line: el("div", "chat-line", {}, field, count, submit),
    field,
    count,
    submit,
  };
  box.root.append(list, box.note, box.line);
  document.body.append(box.root);
  life.on(field, "keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      if (!e.repeat) send();
    } else if (e.key === "Escape") closeChat();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  life.on(field, "input", () => draft(box));
  life.on(submit, "mousedown", (e) => e.preventDefault());
  life.on(submit, "click", () => {
    field.focus({ preventScroll: true });
    send();
  });
  life.on(list, "click", (e) => picked(e.target));
  const v = typeof visualViewport === "undefined" ? null : visualViewport;
  if (v) {
    life.on(v, "resize", () => overKeyboard(box.root));
    life.on(v, "scroll", () => overKeyboard(box.root));
  }
  chat.box = box;
  return box;
}

// Typing only changes the composer. Leave the live log, its selection and its scroll position alone.
function draft(box: Box): void {
  const text = box.field.value;
  const left = (chat.talk?.most ?? 0) - countOf(text);
  box.count.hidden = left > COUNT_FROM;
  box.count.textContent = String(left);
  box.count.classList.toggle("over", left < 0);
  box.submit.disabled = text.trim() === "";
}

function picked(on: EventTarget | null): void {
  if (!(on instanceof Element)) return;
  if (on.closest("button.report")) {
    const n = chat.picked;
    if (n !== null && chat.life && pressedTwice(chat.life, reportSpend(n), draw)) void report(n);
    return;
  }
  const n = Number(on.closest<HTMLElement>("[data-n]")?.dataset.n);
  if (!Number.isInteger(n)) return;
  chat.picked = chat.picked === n ? null : n;
  draw();
}

const reportSpend = (n: number) => ({ on: `report:${n}`, price: 0 });

function reportOf(n: number): HTMLElement {
  const spend = reportSpend(n);
  if (chat.reported.has(n)) return el("span", "report", { role: "status", text: "Reported" });
  const confirm = asking(spend);
  const label = confirm ? "Confirm report" : "Report message";
  return el(
    "button",
    confirm ? "report asking" : "report",
    { type: "button", "data-keep": spend.on, "aria-label": label, title: label },
    asksAgain(spend, [shown(bitmap(FLAG, PAL))], "Report?"),
  );
}

function rowOf(l: Logged, you: string | undefined): HTMLElement {
  const mine = l.player === you;
  const actor = mine ? G.player : drawnAs(l.player);
  const face = pic(actor?.body?.face ?? faceFor(l.player, l.name, !mine));
  const words = el("span", "", {}, el("b", mine ? "mine" : "", { text: `${l.name}:` }), " ", l.text);
  if (mine || l.n === null) return el("div", l.n === null ? "line pending" : "line", {}, face, words);
  const row = el("button", "line", { type: "button", "data-n": l.n, "data-keep": l.n }, face, words);
  return chat.picked === l.n ? el("div", "picked", {}, row, reportOf(l.n)) : row;
}

function draw(latest = false): void {
  const open = chat.open !== "shut";
  if (!open && !chat.note && !chat.box) return;
  const box = boxOf();
  box.root.hidden = !open && !chat.note;
  overKeyboard(box.root);
  box.note.hidden = !chat.note;
  box.note.textContent = chat.note?.text ?? "";
  box.line.hidden = !open;
  if (open) draft(box);
  const list = box.list;
  list.hidden = chat.open !== "log";
  if (list.hidden) return;
  const you = member()?.id;
  const atEnd = latest || list.scrollTop + list.clientHeight >= list.scrollHeight - 4;
  const lines = chat.log.lines();
  keepingFocus(list, () =>
    list.replaceChildren(
      ...(lines.length > 0
        ? lines.map((l) => rowOf(l, you))
        : [el("div", "k-dim", { text: "Nobody has said anything yet." })]),
    ),
  );
  if (atEnd) list.scrollTop = list.scrollHeight;
}
