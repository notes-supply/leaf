import { waitingLook } from "@sequoia-leaf/kit/play.ts";
import { type FightResult, foughtOf, isPlanning, type RunView } from "@sequoia-leaf/raid";
import type { SittingCommand } from "@sequoia-leaf/raid/sitting/commands.ts";
import { sideOf } from "@sequoia-leaf/raid/sitting/sitting.ts";
import { predict, type SeatView, type SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { OWN } from "../sides.ts";
import { changed, type Did, go, heldOff, hold, LIVE, refuse, S, type Seated, tellNotes } from "../state.ts";
import type { Answer, Gone, Line } from "./line.ts";
import {
  CLOSED_UNSTARTED,
  closedUnstarted,
  NOT_SEATED,
  paidLines,
  refusalWords,
  scoutable,
  scoutedRun,
  seatedAt,
} from "./reads.ts";

interface Wanted {
  ready: { room: number; on: boolean } | null;
  watched: number | null;
}
const L: {
  line: Line | null;
  before: RunView | null;
  wanted: Wanted;
  scout: number | null;
} = { line: null, before: null, wanted: { ready: null, watched: null }, scout: null };
const viewHearers: ((view: SittingView, was: SittingView) => void)[] = [];
const goneHearers: ((why: Gone) => void)[] = [];
const doneHearers: ((why: string | null) => void)[] = [];

export const liveLine = (): Line | null => L.line;
export const liveView = (): SittingView | null => L.line?.view ?? null;
export const atLiveTable = (): boolean => LIVE.seat === SEAT;
export const mineOf = (view: SittingView): SeatView | null =>
  view.you === null ? null : (view.seats[view.you] ?? null);

export const onSeatView = (fn: (view: SittingView, was: SittingView) => void): void => void viewHearers.push(fn);
export const onLineGone = (fn: (why: Gone) => void): void => void goneHearers.push(fn);
export const onDone = (fn: (why: string | null) => void): void => void doneHearers.push(fn);

export const scouting = (): number | null => L.scout;

export function scoutAt(seat: number | null): boolean {
  const view = L.line?.view;
  const to = !view || seat === view.you || !scoutable(view) || !view.seats[seat ?? -1] ? null : seat;
  if (to === L.scout) return false;
  L.scout = to;
  return true;
}

const playedOut = (view: SittingView): boolean => view.stage.at === "fight" && L.wanted.watched === view.room;

export const FIGHT_FIRST = "Your fight is still on. Look at other boards once it ends.";
export const BACK_FIRST = "That is not your board. Back to yours first.";

export function shownRun(view: SittingView): RunView | null {
  const run = view.run;
  if (!run) return null;
  if (L.scout !== null && scoutable(view)) return scoutedRun(view, L.scout);
  if (S.screen.at === "plan" && playedOut(view))
    return { ...run, stage: { phase: "plan", picks: [] }, foe: { ...run.foe, who: "", figures: [] }, last: null };
  if (mineOf(view)?.place != null || run.stage.phase === "over") return { ...run, stage: { phase: "plan", picks: [] } };
  if (view.stage.at === "carousel" && run.stage.phase === "plan")
    return { ...run, stage: { phase: "plan", picks: [] }, foe: { ...run.foe, who: "", figures: [] } };
  return run;
}

const words = (a: { refused: string; why?: string }): string => refusalWords(a.refused, a.why);

const ours = (line: Line): boolean => L.line === line && atLiveTable();

function answered(line: Line, answer: Answer): Did | null {
  if (!ours(line)) return null;
  S.run = shownRun(line.view);
  if ("refused" in answer) {
    const why = words(answer);
    refuse(why);
    changed();
    return { ok: false, why };
  }
  tellNotes(answer.notes);
  changed();
  return { ok: true, notes: answer.notes };
}

async function sent(line: Line, command: SittingCommand, quiet = false): Promise<void> {
  const answer = await line.send(command, (view) => {
    const redone = predict(view, command);
    return redone && "view" in redone ? redone.view : view;
  });
  if (!("refused" in answer)) return;
  if (!quiet) answered(line, answer);
  else if (ours(line)) {
    S.run = shownRun(line.view);
    changed();
  }
}

function shownNow(line: Line, command: SittingCommand, quiet = false): Did | null {
  const guess = predict(line.view, command);
  if (!guess) return null;
  if ("refused" in guess) {
    const why = words(guess);
    if (!quiet) refuse(why);
    return { ok: false, why };
  }
  if (!quiet && !isPlanning(command)) L.scout = null;
  const was = line.view;
  void sent(line, command, quiet);
  if (ours(line)) {
    S.run = shownRun(line.view);
    tellNotes(guess.notes);
  }
  if (isPlanning(command)) changed();
  else for (const fn of viewHearers) fn(line.view, was);
  return { ok: true, notes: guess.notes };
}

async function asked(command: SittingCommand, waiting: Element | null): Promise<Did | null> {
  const line = L.line;
  if (!line) return null;
  return answered(line, await hold.until(false, waitingLook(waiting, line.send(command))));
}

function scoutingOff(): Did | null {
  if (L.scout === null) return null;
  refuse(BACK_FIRST);
  return { ok: false, why: BACK_FIRST };
}

const SEAT: Seated = {
  run: () => (L.line ? shownRun(L.line.view) : null),
  table: () => ({ run: L.line ? shownRun(L.line.view) : null, runs: S.runs }),
  doNow(command) {
    const line = L.line;
    if (!line || heldOff(command) || !isPlanning(command)) return null;
    return scoutingOff() ?? shownNow(line, command);
  },
  ask(command, waiting) {
    if (heldOff(command)) return Promise.resolve(null);
    const off = scoutingOff();
    if (off) return Promise.resolve(off);
    if (isPlanning(command)) return asked(command, waiting);
    const why = "At a live table the clock sets out.";
    refuse(why);
    return Promise.resolve({ ok: false, why });
  },
};

export function takeFromRing(offer: number): Did | null {
  const line = L.line;
  return line && atLiveTable() ? shownNow(line, { do: "pick", offer }) : null;
}

export function readyUp(on: boolean): Did | null {
  const line = L.line;
  if (!line || !atLiveTable()) return null;
  L.wanted.ready = { room: line.view.room, on };
  return shownNow(line, { do: "ready", on, room: line.view.room });
}

export function watchedFight(): Did | null {
  const line = L.line;
  if (!line || !atLiveTable()) return null;
  L.wanted.watched = line.view.room;
  return shownNow(line, { do: "watched", room: line.view.room }, true);
}

function resendWanted(line: Line): void {
  const { view } = line;
  const { ready, watched } = L.wanted;
  if (ready && !(view.stage.at === "plan" && view.room === ready.room)) L.wanted.ready = null;
  if (watched !== null && !(view.stage.at === "fight" && view.room === watched)) L.wanted.watched = null;
  const you = view.you;
  if (line.waiting() || you === null) return;
  const want = L.wanted;
  if (want.ready && view.stage.at === "plan" && view.stage.ready.includes(you) !== want.ready.on)
    shownNow(line, { do: "ready", on: want.ready.on, room: want.ready.room }, true);
  if (want.watched !== null && view.stage.at === "fight" && !view.stage.done.includes(you))
    shownNow(line, { do: "watched", room: want.watched }, true);
}

function fighting(view: SittingView): RunView | null {
  const run = view.stage.at === "fight" && mineOf(view)?.place === null ? view.run : null;
  return run && foughtOf(run) ? run : null;
}

export function sitAt(): boolean {
  const view = L.line?.view;
  const mine = view ? mineOf(view) : null;
  if (!view || !mine) return false;
  OWN.side = (setup) => sideOf(setup, mine.who);
  LIVE.seat = SEAT;
  L.before = fighting(view);
  return true;
}

export function fightBegins(view: SittingView): void {
  L.before = fighting(view);
}

export function paidFor(view: SittingView): { result: FightResult | null; lines: string[] } | null {
  const before = L.before;
  L.before = null;
  if (!before || !view.run) return null;
  const result = foughtOf(before)?.outcome.result ?? null;
  return { result, lines: paidLines(result, before, view.run) };
}

export function stepBack(): void {
  if (!atLiveTable()) return;
  go({ e: "sit", run: null, runs: S.runs });
}

export function doneWithTable(why: string | null = null): void {
  stepBack();
  L.line?.close();
  L.line = null;
  L.before = null;
  L.wanted = { ready: null, watched: null };
  L.scout = null;
  for (const fn of doneHearers) fn(why);
}

export function takeUp(line: Line): void {
  if (L.line) doneWithTable();
  L.line = line;
  L.before = null;
  L.scout = null;
  const seen = { view: line.view };
  line.onView((view) => {
    if (L.line !== line) return;
    const was = seen.view;
    seen.view = view;
    if (!seatedAt(view, line.player)) return doneWithTable(closedUnstarted(view, was) ? CLOSED_UNSTARTED : NOT_SEATED);
    if (!scoutable(view) || (was.stage.at === "fight" && view.stage.at !== "fight")) L.scout = null;
    for (const fn of viewHearers) fn(view, was);
  });
  line.onRead(() => {
    if (L.line === line) resendWanted(line);
  });
  line.onGone((why) => {
    if (L.line !== line) return;
    for (const fn of goneHearers) fn(why);
    doneWithTable();
  });
}
