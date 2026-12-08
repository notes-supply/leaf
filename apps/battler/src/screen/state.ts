import { bannersIn, PEOPLE } from "@sequoia-leaf/figures/people.ts";
import { makeHold, openPlay, type Play, type Trouble, waitingLook } from "@sequoia-leaf/kit/play.ts";
import {
  type Almanac,
  type Catalog,
  catalogOf,
  type Era,
  isPredicted,
  isRunCommand,
  LEGACY_ERA,
  type Looks,
  newAlmanac,
  newLooks,
  predict,
  type RaidCommand,
  type RaidNote,
  readNotes,
  readView,
  refusalText,
  roomsFought,
  type Roster,
  type RunView,
  type Slot,
  type TableView,
} from "@sequoia-leaf/raid";

import { keepPrefs, newPrefs, type Prefs, readPrefs } from "./keep.ts";
import { endedOf, type Event, type Screen, step, type Table } from "./screen.ts";

export type { Slot } from "@sequoia-leaf/raid";

export const S: {
  run: RunView | null;
  slot: Slot;
  laid: { run: RunView | null; endless: RunView | null };
  almanac: Almanac;
  looks: Looks;
  trail: number;
  runs: number;
  week: TableView["week"];
  apart: TableView["apart"];
  roster: Roster;
  era: Era;
  prefs: Prefs;
  screen: Screen;
} = {
  run: null,
  slot: "main",
  laid: { run: null, endless: null },
  almanac: newAlmanac(),
  looks: newLooks(),
  trail: 0,
  runs: 0,
  week: { at: 0, deepest: { wilds: 0, deep: 0 } },
  apart: { deepest: { wilds: 0, deep: 0 }, week: { at: 0, deepest: { wilds: 0, deep: 0 } } },
  roster: {},
  era: LEGACY_ERA,
  prefs: newPrefs(),
  screen: { at: "front" },
};

// The catalogue of a run's things (a seat's run is in its sitting's era), or, with no run, of Leaf's view of the table: never a newer one, and never the page's own clock.
export const catalogFor = (run: { readonly era: Era } | null): Catalog => catalogOf(run ?? S);

export type Did = { ok: true; notes: RaidNote[] } | { ok: false; why: string };

export interface Seated {
  run(): RunView | null;
  table(): Table;
  doNow(command: RaidCommand): Did | null;
  ask(command: RaidCommand, waiting: Element | null): Promise<Did | null>;
}
export const LIVE: { seat: Seated | null } = { seat: null };

type NotesHeard = (notes: readonly RaidNote[]) => void;
const noteHearers: NotesHeard[] = [];
const changeHearers: (() => void)[] = [];
const refusalHearers: ((why: string) => void)[] = [];
const heldHearers: (() => void)[] = [];
const screenHearers: ((before: Screen, now: Screen) => void)[] = [];

export const onNotes = (fn: NotesHeard): void => void noteHearers.push(fn);
export const onChange = (fn: () => void): void => void changeHearers.push(fn);
export const onRefused = (fn: (why: string) => void): void => void refusalHearers.push(fn);
export const onHeld = (fn: () => void): void => void heldHearers.push(fn);
export const onScreen = (fn: (before: Screen, now: Screen) => void): void => void screenHearers.push(fn);

export function changed(): void {
  for (const fn of changeHearers) fn();
}
export function tellNotes(notes: readonly RaidNote[]): void {
  for (const fn of noteHearers) fn(notes);
}
export function refuse(why: string): void {
  for (const fn of refusalHearers) fn(why);
}

let table: Play<TableView, RaidCommand, RaidNote> | null = null;
const STEADY: ReadonlySet<RaidCommand["do"]> = new Set(["trail", "look", "buyLook"]);
export const hold = makeHold();
export function heldOff(command: RaidCommand): boolean {
  if (!hold.held(STEADY.has(command.do))) return false;
  for (const fn of heldHearers) fn();
  return true;
}
export const busy = (): boolean => hold.held(true);

const picture = (): string =>
  JSON.stringify([S.run, S.laid, S.almanac, S.looks, S.trail, S.runs, S.week, S.apart, S.roster, S.era]);

const inSlot = (view: TableView, slot: Slot): RunView | null => view.held[slot];

function take(view: TableView): void {
  S.almanac = view.almanac;
  S.looks = view.looks;
  S.trail = view.trail;
  S.runs = view.begun[S.slot];
  S.week = view.week;
  S.apart = view.apart;
  S.roster = view.roster;
  S.era = view.era;
  PEOPLE.see(bannersIn(catalogOf(view)));
  S.laid = { run: view.held.main, endless: view.held.endless };
  S.run = LIVE.seat ? LIVE.seat.run() : (inSlot(view, S.slot) ?? endedOf(S.screen)?.run ?? null);
}

export const tableNow = (): Table =>
  LIVE.seat?.table() ?? { run: table ? inSlot(table.state, S.slot) : null, runs: S.runs };

export const pagesKey = (id: string | null): string =>
  `${id}:${S.era}:${S.runs}:${S.run?.room ?? 0}:${endedOf(S.screen) ? 1 : 0}:${laidKey()}`;

export const laidKey = (): string =>
  [S.laid.run, S.laid.endless].map((r) => (r ? `${r.room}.${roomsFought(r)}.${r.resolve}` : "-")).join(":");

export function playSlot(slot: Slot): void {
  S.slot = slot;
  if (table) take(table.state);
}

const aimed = (command: RaidCommand): RaidCommand =>
  S.slot === "endless" && isRunCommand(command) ? { ...command, slot: "endless" } : command;

let moving = false;
const moves: Event[] = [];
export function go(event: Event): void {
  moves.push(event);
  if (moving) return;
  moving = true;
  try {
    for (let ev = moves.shift(); ev; ev = moves.shift()) {
      const before = S.screen;
      S.screen = step(before, ev);
      if (S.screen === before) continue;
      if (S.screen.at === "front") LIVE.seat = null;
      if (table) take(table.state);
      if (S.screen.at === "after" && before.at === "fight" && !LIVE.seat) void settleRoom();
      for (const fn of screenHearers) fn(before, S.screen);
    }
  } finally {
    moving = false;
  }
}

async function settleRoom(): Promise<void> {
  const play = table;
  if (!play) return;
  const answer = await hold.until(false, play.send(aimed({ do: "take" })));
  take(play.state);
  if ("refused" in answer) {
    go({ e: "elsewhere", ...tableNow() });
    return;
  }
  tellNotes(answer.notes);
  go({ e: "taken", notes: answer.notes });
}

export const leafView = (): TableView | null => table?.state ?? null;

export async function openTable(player: string, trouble: (why: Trouble) => void): Promise<Trouble | null> {
  S.prefs = readPrefs();
  const opened = await openPlay<TableView, RaidCommand, RaidNote>(
    "raid",
    { view: readView, notes: readNotes },
    { player },
  );
  if ("trouble" in opened) return opened.trouble;
  table = opened;
  take(opened.state);
  opened.onTrouble(trouble);
  opened.onState((view) => {
    const before = picture();
    take(view);
    if (hold.asking() || picture() === before) return;
    go({ e: "leaf", ...tableNow() });
    changed();
  });
  return null;
}

async function sent(play: Play<TableView, RaidCommand, RaidNote>, command: RaidCommand): Promise<void> {
  const answer = await play.send(command, (copy) => {
    const redone = predict(copy, command);
    return redone && "view" in redone ? redone.view : copy;
  });
  if ("refused" in answer) refuse(refusalText(answer.refused, play.state));
}

export function doNow(asked: RaidCommand): Did | null {
  if (LIVE.seat) return LIVE.seat.doNow(asked);
  const play = table;
  const command = aimed(asked);
  if (!play || heldOff(command)) return null;
  const guess = predict(play.state, command);
  if (!guess) return null;
  if ("refused" in guess) {
    const why = refusalText(guess.refused, play.state);
    refuse(why);
    return { ok: false, why };
  }
  void sent(play, command);
  take(play.state);
  tellNotes(guess.notes);
  changed();
  return { ok: true, notes: guess.notes };
}

export function doOrAsk(c: RaidCommand): void {
  if (isPredicted(c)) doNow(c);
  else void ask(c);
}

export async function ask(asked: RaidCommand, waiting: Element | null = null): Promise<Did | null> {
  if (LIVE.seat) return LIVE.seat.ask(asked, waiting);
  const play = table;
  const command = aimed(asked);
  if (!play || heldOff(command)) return null;
  const answer = await hold.until(STEADY.has(command.do), waitingLook(waiting, play.send(command)));
  take(play.state);
  if ("refused" in answer) {
    const why = refusalText(answer.refused, play.state);
    refuse(why);
    changed();
    return { ok: false, why };
  }
  tellNotes(answer.notes);
  changed();
  return { ok: true, notes: answer.notes };
}

export const waitingForLeaf = (): boolean => table?.waiting() ?? false;

export async function again(): Promise<void> {
  await table?.refresh();
  if (table) take(table.state);
}

export function prefsChanged(): void {
  keepPrefs(S.prefs);
  changed();
}
