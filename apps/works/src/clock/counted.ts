/**
 * What the pieces of the clock whose card is up did in the last minute, counted by the page a tick at
 * a time (`counters.ts`, as a grower's and a launch pad's are): the rules keep nothing for it. After
 * each tick the yard has run, each piece watched is counted as it stands (`condition`, which after a
 * tick says whether the piece works the next): at work, held up, or neither (`match.ts`), a minute of
 * ticks kept, for Match; and for "Worked", as worked for the share of ticks the yard's power lets it
 * work (`machineRate`), a second at a time.
 *
 * Whoever shows the clock says which pieces are watched (`watch`: those of the card that is up, from
 * when a piece's own card comes up, before its Clock is pressed for), and none are while no such card
 * is (`unwatch`): then the yard runs on as it always has. A piece whose clock changes is counted
 * afresh: what it did at another clock says nothing of this one. Leaf's yard read in place of the
 * page's copy keeps the counts (`keepCounts`).
 */
import {
  burningAt,
  BURNS,
  type Clock,
  clockAt,
  condition,
  hasClock,
  holderOf,
  machineRate,
  NONE,
  STATES,
  TROUBLE,
  type Yard,
} from "@sequoia-leaf/factory";

import { type Matched, matchOf, MINUTE, OUT, type Stood, WAITED, WORKED } from "./match.ts";
import { ratio } from "./ratio.ts";

/** Ticks in a second of the yard's clock, and seconds counted over. */
const EVERY = 10;
const SECONDS = 60;

/** What is counted of a piece's last minute: how much of it the piece worked, 0 to 1 (null until a second of it is counted: a tick or two say nothing), and what Match would set it to. */
export interface Counted {
  readonly worked: number | null;
  readonly match: Matched;
}

/**
 * One piece's count: the ticks of each second it worked, of how many, and the second last counted;
 * how it stood each tick of the last minute, by the tick's place in it; the ticks counted, from
 * after `from` to `tick`; and the clock it was counted at.
 */
interface Count {
  readonly worked: Float32Array;
  readonly ticks: Uint16Array;
  second: number;
  readonly stood: Uint8Array;
  from: number;
  tick: number;
  readonly clock: Clock | null;
}

/** The pieces watched, by their own tiles, in the yard they stand in, and each one's count. */
const watched: { yard: Yard | null; tiles: readonly number[]; readonly counts: Map<number, Count> } = {
  yard: null,
  tiles: [],
  counts: new Map(),
};

/** The pieces on these tiles of a yard (each its own tile) are counted from now; those watched already keep their counts. */
export function watch(y: Yard, tiles: readonly number[]): void {
  if (watched.yard !== y) watched.counts.clear();
  for (const i of watched.counts.keys()) if (!tiles.includes(i)) watched.counts.delete(i);
  watched.yard = y;
  watched.tiles = tiles;
}

/** No piece is counted. */
export function unwatch(): void {
  watched.yard = null;
  watched.tiles = [];
  watched.counts.clear();
}

/** Whether the page counts a tick at a time for a yard: while pieces of it are watched. */
export const counting = (y: Yard): boolean => watched.yard === y && watched.tiles.length > 0;

/** How the piece on a tile stands after the tick just run, and so whether it works the next (`match.ts`): at work, held up, or neither. */
function stoodNow(y: Yard, i: number): Stood {
  const c = condition(y, i);
  const state = c < 0 ? null : STATES[c % TROUBLE];
  if (BURNS[y.kind[i] ?? NONE]) return state === "giving" ? WORKED : state === "cold" ? WAITED : OUT;
  if (state === "working") return WORKED;
  return state === "waiting" || state === "starved" || state === "blocked" ? WAITED : OUT;
}

/** Whether the piece on a tile worked the tick just run, as a share of it: a burner burning; any other standing at work, the share power lets it. */
function workedNow(y: Yard, i: number, stood: Stood): number {
  if (BURNS[y.kind[i] ?? NONE]) return burningAt(y, i) ? 1 : 0;
  return stood === WORKED ? machineRate(y, i).share : 0;
}

/** A count begun after `tick`, of a piece at a clock. */
const begun = (tick: number, clock: Clock | null): Count => ({
  worked: new Float32Array(SECONDS),
  ticks: new Uint16Array(SECONDS),
  second: -1,
  stood: new Uint8Array(MINUTE),
  from: tick,
  tick,
  clock,
});

/** Counts the ticks up to `tick` as stood so, and worked for `share` of each: at most a minute of them. */
function note(c: Count, tick: number, stood: Stood, share: number): void {
  for (let t = Math.max(c.tick, tick - MINUTE) + 1; t <= tick; t++) {
    const second = Math.floor(t / EVERY);
    const at = second % SECONDS;
    if (second !== c.second) {
      c.second = second;
      c.worked[at] = 0;
      c.ticks[at] = 0;
    }
    c.worked[at] = (c.worked[at] ?? 0) + share;
    c.ticks[at] = (c.ticks[at] ?? 0) + 1;
    c.stood[t % MINUTE] = stood;
  }
  c.tick = tick;
  c.from = Math.max(c.from, tick - MINUTE);
}

/**
 * Notes how each piece watched stands after the tick the yard has just run. One no longer standing,
 * or with no clock, is forgotten; one whose clock has changed, or whose yard's tick is not after its
 * count's (Leaf's yard read afresh at an earlier tick), is counted afresh from this tick.
 */
export function noteClocks(y: Yard): void {
  if (watched.yard !== y) return;
  const h = y.holders;
  for (const i of watched.tiles) {
    const r = hasClock(y.kind[i] ?? NONE) ? holderOf(y, i) : -1;
    if (r < 0) {
      watched.counts.delete(i);
      continue;
    }
    const clock = clockAt(h, r);
    const had = watched.counts.get(i);
    const same = had && had.clock?.n === clock?.n && had.clock?.d === clock?.d && had.tick < y.tick;
    const count = had && same ? had : begun(y.tick - 1, clock);
    if (count !== had) watched.counts.set(i, count);
    const stood = stoodNow(y, i);
    note(count, y.tick, stood, workedNow(y, i, stood));
  }
}

/** Leaf's yard read afresh (`into`) in place of the page's copy (`from`): its pieces stay watched, their counts kept. */
export function keepCounts(from: Yard, into: Yard): void {
  if (watched.yard === from) watched.yard = into;
}

/** What is counted of the piece on its own tile `i` of a yard: nothing yet for one not watched, or not counted a tick. */
export function countedOf(y: Yard, i: number): Counted {
  const c = watched.yard === y ? watched.counts.get(i) : undefined;
  const now = clockAt(y.holders, holderOf(y, i));
  // Counted at another clock than it has now (set since the last tick): nothing of this one yet.
  if (!c || c.clock?.n !== now?.n || c.clock?.d !== now?.d) return { worked: null, match: { is: "counting" } };
  const ticks = c.ticks.reduce((n, t) => n + t, 0);
  // How it stood each tick counted, the oldest first.
  const stood = Uint8Array.from({ length: c.tick - c.from }, (_, k) => c.stood[(c.from + 1 + k) % MINUTE] ?? OUT);
  const clock = c.clock === null ? ratio(100) : ratio(100 * c.clock.n, c.clock.d);
  return {
    worked: ticks < EVERY ? null : c.worked.reduce((n, w) => n + w, 0) / ticks,
    match: matchOf(clock, stood, c.tick - c.from >= MINUTE),
  };
}
