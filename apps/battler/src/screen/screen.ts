import {
  type BossId,
  type Fought,
  foughtOf,
  isBossId,
  type News,
  type Payout,
  playsAsKept,
  type RaidNote,
  resolveFight,
  roomsFought,
  type RunSummary,
  type RunView,
} from "@sequoia-leaf/raid";

import { cachedSummary, matchesSummary } from "./resolve-cache.ts";
import { acrossOf, decided } from "./sides.ts";

export interface Ended {
  run: RunView;
  summary: RunSummary;
  paid: Payout;
  news: News[];
}

export interface Counts {
  acorns: number;
  resolve: number;
  xp: number;
  level: number;
}

export interface Playback {
  key: string;
  fought: Fought;
  kept: boolean;
  room: number;
  boss: BossId | null;
  before: Counts;
  again?: true;
}

export interface Takings {
  notes: readonly RaidNote[] | null;
  counted: number;
  landed: number;
  done: boolean;
}

export type Screen =
  | { at: "front" }
  | { at: "plan"; looking: boolean }
  | { at: "fight"; play: Playback }
  | { at: "after"; play: Playback; takings: Takings }
  | { at: "over"; ended: Ended };
export type At = Screen["at"];

export interface Table {
  run: RunView | null;
  runs: number;
}

export type Event =
  | { e: "front" }
  | ({ e: "sit" } & Table)
  | ({ e: "leaf" } & Table)
  | { e: "played"; key: string }
  | { e: "taken"; notes: readonly RaidNote[] }
  | ({ e: "elsewhere" } & Table)
  | { e: "count"; upTo: number }
  | { e: "landed" }
  | { e: "counted" }
  | ({ e: "carry" } & Table)
  | { e: "ended"; ended: Ended }
  | { e: "look" }
  | ({ e: "watch" } & Table);

const counts = (run: RunView): Counts => ({ acorns: run.acorns, resolve: run.resolve, xp: run.xp, level: run.level });

export const playbackKey = (run: Pick<RunView, "room">, fought: Fought, runs: number): string =>
  `${runs}:${run.room}:${fought.setup.seed}`;

export function playbackOf(run: RunView, fought: Fought, runs: number): Playback {
  const cached = cachedSummary(fought.setup);
  const expected = decided(fought.setup, fought.outcome);
  return {
    key: playbackKey(run, fought, runs),
    fought,
    kept: cached ? matchesSummary(cached, expected) : playsAsKept({ ...fought, outcome: expected }),
    room: run.room,
    boss: run.foe.figures.map((p) => p.kind).find(isBossId) ?? null,
    before: counts(run),
  };
}

export const watchable = (run: Pick<RunView, "last" | "record" | "stage">): boolean =>
  run.stage.phase === "plan" && run.last !== null && run.record.length > 0;
export function againOf(run: RunView, runs: number): Playback | null {
  const setup = run.last;
  const room = run.record.at(-1)?.room;
  if (!setup || room === undefined || !watchable(run)) return null;
  const fought: Fought = { setup, outcome: cachedSummary(setup) ?? resolveFight(setup) };
  return {
    key: `again:${runs}:${roomsFought(run)}`,
    fought,
    kept: true,
    room,
    boss:
      acrossOf(setup)
        .figures.map((p) => p.kind)
        .find(isBossId) ?? null,
    before: counts(run),
    again: true,
  };
}
export const facing = (screen: Screen, run: RunView): RunView =>
  screen.at === "fight" && screen.play.again
    ? { ...run, room: screen.play.room, foe: acrossOf(screen.play.fought.setup) }
    : run;

function sat({ run, runs }: Table): Screen {
  if (!run || run.stage.phase === "over") return { at: "front" };
  const fought = foughtOf(run);
  return fought ? { at: "fight", play: playbackOf(run, fought, runs) } : { at: "plan", looking: false };
}

export function endedIn(notes: readonly RaidNote[]): Ended | null {
  for (const note of notes) {
    if (note.t === "ended") return { run: note.run, summary: note.summary, paid: note.paid, news: note.news };
  }
  return null;
}

export function endedOf(screen: Screen): Ended | null {
  if (screen.at === "over") return screen.ended;
  return screen.at === "after" && screen.takings.notes ? endedIn(screen.takings.notes) : null;
}

function playedOut(screen: Screen, key: string): Screen {
  if (screen.at !== "fight" || screen.play.key !== key) return screen;
  return screen.play.again
    ? { at: "plan", looking: false }
    : { at: "after", play: screen.play, takings: { notes: null, counted: 0, landed: 0, done: false } };
}
function countedOut(screen: Screen, ev: Extract<Event, { e: "count" | "landed" | "counted" }>): Screen {
  if (screen.at !== "after" || !screen.takings.notes) return screen;
  const t = screen.takings;
  const takings =
    ev.e === "count"
      ? { ...t, counted: Math.max(t.counted, Math.min(ev.upTo, t.notes?.length ?? 0)) }
      : ev.e === "landed"
        ? { ...t, landed: t.landed + 1 }
        : { ...t, done: true };
  return { ...screen, takings };
}
function watched(screen: Screen, ev: Table): Screen {
  const play = ev.run && (screen.at === "plan" || screen.at === "front") ? againOf(ev.run, ev.runs) : null;
  return play ? { at: "fight", play } : screen;
}

export function step(screen: Screen, ev: Event): Screen {
  switch (ev.e) {
    case "front":
      return screen.at === "fight" || screen.at === "after" ? screen : { at: "front" };
    case "sit":
      return sat(ev);
    case "leaf": {
      if (screen.at !== "plan") return screen;
      const now = sat(ev);
      return now.at === "plan" ? { at: "plan", looking: screen.looking && ev.run?.last != null } : now;
    }
    case "played":
      return playedOut(screen, ev.key);
    case "taken":
      return screen.at === "after" && screen.takings.notes === null
        ? { ...screen, takings: { ...screen.takings, notes: ev.notes } }
        : screen;
    case "elsewhere":
      return screen.at === "after" && screen.takings.notes === null ? sat(ev) : screen;
    case "count":
    case "landed":
    case "counted":
      return countedOut(screen, ev);
    case "carry": {
      if (screen.at !== "after" || !screen.takings.notes) return screen;
      const ended = endedIn(screen.takings.notes);
      return ended ? { at: "over", ended } : sat(ev);
    }
    case "ended":
      return { at: "over", ended: ev.ended };
    case "look":
      return screen.at === "plan" ? { at: "plan", looking: !screen.looking } : screen;
    case "watch":
      return watched(screen, ev);
  }
}

export function shownCounts(screen: Screen, run: RunView): Counts {
  const own = counts(run);
  if (screen.at === "fight") return screen.play.before;
  if (screen.at !== "after" || screen.takings.done) return own;
  const { before } = screen.play;
  const { notes, counted, landed } = screen.takings;
  const seen = (notes ?? []).slice(0, counted);
  const levels = (notes ?? []).some((n) => n.t === "level");
  const has = (t: RaidNote["t"]): boolean => seen.some((n) => n.t === t);
  return {
    acorns: Math.min(own.acorns, before.acorns + landed),
    resolve: has("resolve") ? own.resolve : before.resolve,
    xp: has("level") || (!levels && has("xp")) ? own.xp : before.xp,
    level: has("level") ? own.level : before.level,
  };
}
