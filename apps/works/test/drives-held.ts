/**
 * What the riders of a batch of the pony trap's random drives may see (`test/drives.ts`), held by the drives'
 * pins (`drives.pins.ts`, `drives-23.pins.ts`): every drive arrives; none of the faults a rider must never see
 * is seen; and what is held at what it is, each for its reason in the pin, is no worse.
 */
import { expect } from "bun:test";

import { barsSaid, type Drove, droveWords, ridersSaw } from "./drives.ts";

/** What a batch's riders may see at most, each for its reason (pixels, frames, seconds, pixels a second each second). */
export interface Most {
  /** Off its way's lanes and roads as the land lays them, but crossing a square; and crossing one. */
  readonly off: number;
  readonly offSquare: number;
  /** Frames against its way. */
  readonly against: number;
  /** Turns where it stood, and of them, round. */
  readonly turns: number;
  readonly turnsBack: number;
  /** The hardest it slowed on its way, and coming to stand at its end. */
  readonly brake: number;
  readonly stop: number;
  /** Times the bar's count went up, frames it was wrong, and the longest run of those, in seconds. */
  readonly barRises: number;
  readonly barWrong: number;
  readonly barWrongLongest: number;
  /** Sent elsewhere mid-drive, the longest it took to come onto its new way, in seconds. */
  readonly toWay: number;
}

/** Every drive of a batch arrived, as a rider would have it: nothing they must never see, and nothing worse than `most`. */
export function held(ended: readonly Drove[], drives: number, most: Most): void {
  expect(ended.filter((d) => d.ended !== "arrived").map((d) => droveWords(d, true))).toEqual([]);
  expect(ended.length).toBe(drives);
  const r = ridersSaw(ended);
  const b = barsSaid(ended);
  // Never standing mid-drive but for a search the bar says it waits on, nor longer than it asked for that way ahead
  // (`PLAN_AHEAD`, three seconds); never crawling but onto a point it turns at or its end; once on its way's lanes
  // and roads, never more than a tile off every lane and road for more than a quarter of a second but for its last
  // leg; never faster than a bend allows; never a knock; the count of its way left never up with no way joined on;
  // after a press, the bar never naming the place it was going to before.
  expect({
    stood: r.stood,
    waited: r.longest <= 3,
    creepsElse: r.creepsElse,
    offRoad: r.offLongest <= 0.25,
    fast: r.fast,
    bumps: r.bumps,
    rises: r.rises,
    stale: b.stale,
  }).toEqual({ stood: 0, waited: true, creepsElse: 0, offRoad: true, fast: 0, bumps: 0, rises: 0, stale: 0 });
  const seen: Record<keyof Most, number> = {
    off: r.off,
    offSquare: r.offSquare,
    against: r.against,
    turns: r.turns,
    turnsBack: r.turnsBack,
    brake: r.brake,
    stop: r.stop,
    barRises: b.rises,
    barWrong: b.wrong,
    barWrongLongest: b.wrongLongest,
    toWay: r.toWay,
  };
  const over = KEYS.filter((k) => seen[k] > most[k]).map(
    (k) => `${k} ${Math.round(seen[k] * 10) / 10} (at most ${most[k]})`,
  );
  expect(over).toEqual([]);
}

/** Each of `Most`, in the order said. */
const KEYS: readonly (keyof Most)[] = [
  "off",
  "offSquare",
  "against",
  "turns",
  "turnsBack",
  "brake",
  "stop",
  "barRises",
  "barWrong",
  "barWrongLongest",
  "toWay",
];
