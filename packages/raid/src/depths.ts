import { type Kept, utcWeekStart } from "@sequoia-leaf/core";

import { ENDLESS_WAYS, type EndlessWay, isEndlessWay } from "./content/endless.ts";
import { isHeld } from "./endless.ts";
import { keptBoard } from "./foe.ts";
import { type Recorded, totalsOf } from "./record.ts";
import type { Fought, Run, RunSummary } from "./run.ts";
import { counts, courseOf, lanes } from "./way.ts";

export type Depths = Record<EndlessWay, number>;
export const noDepths = (): Depths => ({ wilds: 0, deep: 0 });

export interface Week {
  at: number;
  deepest: Depths;
}

export function weekAt(week: Week, now: number): Week {
  const at = utcWeekStart(now);
  return week.at >= at ? week : { at, deepest: noDepths() };
}

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const field = (v: unknown, key: string): unknown =>
  typeof v === "object" && v !== null ? Object.entries(v).find(([k]) => k === key)?.[1] : undefined;
export function readDepths(v: unknown): Depths {
  const out = noDepths();
  for (const way of ENDLESS_WAYS) {
    const room = field(v, way);
    if (whole(room)) out[way] = room;
  }
  return out;
}
export function readWeek(v: unknown): Week {
  const at = field(v, "at");
  return { at: whole(at) ? at : 0, deepest: readDepths(field(v, "deepest")) };
}

export interface Apart {
  deepest: Depths;
  week: Week;
}
export const noApart = (): Apart => ({ deepest: noDepths(), week: readWeek(undefined) });
export const readApart = (v: unknown): Apart => ({
  deepest: readDepths(field(v, "deepest")),
  week: readWeek(field(v, "week")),
});

export interface Deepest {
  room: number;
}

export function reached(
  s: { readonly ever: Depths; readonly week: Week },
  run: Pick<Run, "room" | "way">,
  { setup, outcome }: Fought,
  guest: boolean,
): Kept[] {
  const course = run.way.course.id;
  if (!counts(run.way).deepest || !isEndlessWay(course) || outcome.result !== "win") return [];
  const lane = lanes(run.way);
  const deepest: Deepest = { room: run.room + 1 };
  const kept: Kept[] = [];
  const held = isHeld(run, run.room) ? lane.held(run.room) : null;
  if (held !== null) kept.push({ slot: held, data: keptBoard(setup), held: true });
  const ever = lane.depth("ever");
  if (ever !== null && deepest.room > s.ever[course]) {
    s.ever[course] = deepest.room;
    kept.push({ slot: ever, data: deepest });
  }
  const week = lane.depth("week");
  if (week !== null && deepest.room > s.week.deepest[course]) {
    s.week.deepest[course] = deepest.room;
    kept.push({ slot: week, data: deepest });
  }
  return guest ? [] : kept;
}

export function paidFor(run: Recorded, summary: RunSummary): RunSummary {
  const { last, paysThrough } = courseOf(run.way);
  const won = totalsOf(run).cleared.includes(paysThrough - 1);
  return last >= paysThrough && won ? { ...summary, ending: "won" } : summary;
}
