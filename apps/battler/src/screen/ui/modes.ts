import { whole } from "@sequoia-leaf/core";
import type { Board as Standings } from "@sequoia-leaf/kit/person.ts";
import {
  type Almanac,
  type Apart,
  type Course,
  COURSES,
  ENDLESS,
  type EndlessWay,
  offered,
  ROOM_COUNT,
  type RunView,
  TRAIL_COUNT,
  trailCleared,
  trailOpen,
  TRAILS,
  unfought,
  type Way,
  wayOn,
  wayWords,
  type Week,
} from "@sequoia-leaf/raid";

import type { Glyph } from "../art/icons.ts";
import { courseName, type DepthBoard, depthBoard, type Span } from "./endless.ts";

export interface At {
  readonly run: RunView | null;
  readonly almanac: Almanac;
  readonly trail: number;
  readonly own: boolean;
  readonly standings: Standings | null;
  readonly endless: RunView | null;
  readonly week: Week;
  readonly apart: Apart;
  readonly depths: ReadonlyMap<string, DepthBoard>;
  readonly span: Span;
  readonly tables?: TablesRecord | null;
}

export interface TablesRecord {
  readonly played: number;
  readonly won: number;
  readonly four: number;
}

export type CategoryId = "normal" | "endless" | "versus";
export interface Category {
  readonly id: CategoryId;
  readonly name: string;
  readonly icon: Glyph;
}
export const CATEGORIES: readonly Category[] = [
  { id: "normal", name: "Normal", icon: "door" },
  { id: "endless", name: "Endless", icon: "flame" },
  { id: "versus", name: "Versus", icon: "swords" },
];

export interface BoardRow {
  readonly place: number | null;
  readonly name: string;
  readonly value: string;
  readonly you: boolean;
}
export interface Board {
  readonly title: string;
  readonly figures?: string;
  readonly rows: readonly BoardRow[];
  readonly you: BoardRow | null;
}

export type ModeId = "trails" | "endless" | "deep" | "live";
export interface Mode {
  readonly id: ModeId;
  readonly category: CategoryId;
  readonly name: string;
  readonly text: string;
  readonly closed: (at: At) => string | null;
  readonly setOut: ((at: At) => Way) | null;
  readonly tables?: true;
  readonly run: (at: At) => RunView | null;
  readonly board: (at: At) => Board;
  readonly ends?: (at: At) => string | null;
}

export const trailClosed = (almanac: Almanac, trail: number): string | null =>
  trailOpen(almanac, trail) ? null : `Clear ${TRAILS[trail - 1]?.name ?? "the one before"} first.`;

export const records = (a: Almanac): Board => ({
  title: "Your records",
  rows: [
    ...TRAILS.map((t, i) => {
      const best = a.best[i] ?? 0;
      return { place: null, name: t.name, value: best > 0 ? `Room ${best}` : "-", you: false };
    }),
    {
      place: null,
      name: "Trails cleared",
      value: `${TRAILS.filter((_, i) => trailCleared(a, i)).length} of ${TRAIL_COUNT}`,
      you: false,
    },
  ],
  you: null,
});

export const guildBoard = (s: Standings): Board => ({
  title: "Bosses beaten",
  rows: s.top.map((r) => ({ place: r.place, name: r.name, value: whole(r.score), you: r.you })),
  you: s.you ? { place: s.you.place, name: "You", value: whole(s.you.score), you: true } : null,
});

const wayFor = (course: Course, own: boolean): Way => {
  const mine = wayOn(course, {});
  return own && offered(mine) ? mine : wayOn(course);
};

export const THE_TRAILS: Mode = {
  id: "trails",
  category: "normal",
  name: COURSES.trail.name,
  text: `${ROOM_COUNT} rooms on one of ${TRAIL_COUNT} trails, each harder than the one before and paying more.`,
  closed: (at) => trailClosed(at.almanac, at.trail),
  setOut: (at) => wayFor({ id: "trail", trail: at.trail }, at.own),
  run: (at) => (at.run && at.run.stage.phase !== "over" ? at.run : null),
  board: (at) => (at.standings && at.standings.top.length > 0 ? guildBoard(at.standings) : records(at.almanac)),
};

const endlessOn = (at: At, way: EndlessWay): RunView | null => (at.endless?.way.course.id === way ? at.endless : null);
function otherWay(at: At, way: EndlessWay): { closed: string | null; ends: string | null } {
  const other = at.endless && at.endless.way.course.id !== way ? at.endless : null;
  const course = other?.way.course.id;
  if (!other || course === undefined || course === "trail") return { closed: null, ends: null };
  const name = courseName(course);
  return unfought(other)
    ? { closed: `Your raid in ${name} has not fought a room yet.`, ends: null }
    : { closed: null, ends: `A new raid ends your raid in ${name}.` };
}
export const boardKey = (own: boolean, way: EndlessWay, span: Span): string => `${own ? "own." : ""}${way}:${span}`;
const endlessMode = (id: ModeId, way: EndlessWay, text: string, title: string): Mode => ({
  id,
  category: "endless",
  name: courseName(way),
  text,
  closed: (at) => otherWay(at, way).closed,
  setOut: (at) => wayFor({ id: way }, at.own),
  run: (at) => endlessOn(at, way),
  board: (at) => {
    const span: Span = way === "deep" ? "week" : at.span;
    const kept = at.own ? at.apart : { deepest: at.almanac.deepest, week: at.week };
    const own = span === "week" ? kept.week.deepest[way] : kept.deepest[way];
    const figures = wayWords(wayFor({ id: way }, at.own)).figures;
    return { ...depthBoard(title, at.depths.get(boardKey(at.own, way, span)) ?? null, own), figures };
  },
  ends: (at) => otherWay(at, way).ends,
});

export const THE_WILDS: Mode = endlessMode(
  "endless",
  "wilds",
  "Rooms without end, until your health runs out. Your raid on a trail is kept as it is.",
  "Deepest room",
);
export const THE_DEEP_WOODS: Mode = endlessMode(
  "deep",
  "deep",
  `Rooms without end. From room ${ENDLESS.heldFrom + 1}, each sparring room is held by the last member to win it this week, and you meet their board. Win it, and your board holds it.`,
  "Deepest this week",
);

export const tablesBoard = (r: TablesRecord | null): Board => ({
  title: "Your tables",
  rows: [
    { place: null, name: "Played", value: r ? whole(r.played) : "-", you: false },
    { place: null, name: "Won", value: r ? whole(r.won) : "-", you: false },
    { place: null, name: "In the first four", value: r ? whole(r.four) : "-", you: false },
  ],
  you: null,
});

export const LIVE_TABLES: Mode = {
  id: "live",
  category: "versus",
  name: "Live tables",
  text: "Up to 8 at one table, each on their own board. Regulars sit in the empty seats.",
  closed: () => null,
  setOut: null,
  tables: true,
  run: () => null,
  board: (at) => tablesBoard(at.tables ?? null),
};

export const MODES: readonly Mode[] = [THE_TRAILS, THE_WILDS, THE_DEEP_WOODS, LIVE_TABLES];

export const laidOut = (at: At): { mode: Mode; run: RunView }[] =>
  MODES.flatMap((mode) => {
    const run = mode.run(at);
    return run ? [{ mode, run }] : [];
  });

export const shownModes = (modes: readonly Mode[]): Mode[] =>
  modes.filter((m) => m.setOut !== null || m.tables === true);
export const shownCategories = (modes: readonly Mode[]): Category[] =>
  CATEGORIES.filter((c) => shownModes(modes).some((m) => m.category === c.id));

export const ENDS_THE_RUN = "A new raid ends the one you are on.";

export interface Foot {
  readonly button: "setOut" | "carryOn";
  readonly anew: boolean;
  readonly off: boolean;
  readonly line: string | null;
}
export function footOf(mode: Mode, at: At): Foot {
  const run = mode.run(at);
  const why = mode.closed(at);
  if (!run) return { button: "setOut", anew: false, off: why !== null, line: why ?? mode.ends?.(at) ?? null };
  if (unfought(run)) return { button: "carryOn", anew: false, off: false, line: null };
  return { button: "carryOn", anew: true, off: why !== null, line: why ?? ENDS_THE_RUN };
}

export function listed(board: Board, most: number): { top: readonly BoardRow[]; under: BoardRow | null } {
  const top = board.rows.slice(0, most);
  return { top, under: top.some((r) => r.you) ? null : (board.rows.find((r) => r.you) ?? board.you) };
}
