/**
 * A yard's clocks as the Clock section shows them (`ClockView`, `clock.ts`): for the pieces with a
 * clock on some tiles (one piece, or an area marked), what each takes and makes a minute at 100%
 * (the rules' `flowAtFull`), what it draws or gives at any clock (`drawAt`, `givesAt`), the yard's
 * overclock slots, and whether the rules would take a clock (`locked`, `clocksRefusal`), in their
 * words. Nothing here decides a rule, and nothing reaches the page: what sets a clock and says a
 * refusal is handed in.
 */
import {
  ALL_ITEMS,
  BURNS,
  type Clock,
  clockAt,
  clockedOn,
  clockOpenedBy,
  clocksRefusal,
  type Counts,
  counts,
  drawAt,
  drawnAt,
  flowAtFull,
  GATHERING,
  givesAt,
  holderOf,
  locked,
  NONE,
  POWER,
  sameClock,
  slotsUsed,
  type Yard,
} from "@sequoia-leaf/factory";

import { itemRef, nodeRef } from "../ui/refs.ts";
import { type Clocked, type ClockView, FULL, type Gate, type Rate } from "./clock.ts";
import { type Ratio, ratio } from "./ratio.ts";

/** The share of its grade's pace the piece on a tile runs at, as the rules hold its clock: 1 with none. */
export function clockShare(y: Yard, i: number): number {
  const c = clockAt(y.holders, holderOf(y, i));
  return c === null ? 1 : c.n / c.d;
}

/** Whether a yard may set clocks at all: below 100%, or above it. */
export const mayClock = (y: Yard): boolean => y.open.underclock || y.open.overclock;

/**
 * A rate the rules give as a number, as the fraction it is. Every rate is a small whole number over
 * another (ticks, parts, a mix's shares), so the simplest fraction that is that very number is it:
 * 6.666666666666667 is 20/3.
 */
export function fraction(x: number): Ratio {
  let [h0, k0, h1, k1] = [0, 1, 1, 0];
  for (let v = x, step = 0; step < 40; step++) {
    const a = Math.floor(v);
    [h0, k0, h1, k1] = [h1, k1, a * h1 + h0, a * k1 + k0];
    if (h1 / k1 === x || v === a) break;
    v = 1 / (v - a);
  }
  return ratio(h1, k1);
}

/** A clock of the rules' (a share of a piece's own pace; null for 100%) as a percent. */
const percentOf = (c: Clock | null): Ratio => (c === null ? FULL : ratio(100 * c.n, c.d));
/** The clock of the piece on its own tile `i`, as a percent. */
export const percentAt = (y: Yard, i: number): Ratio => percentOf(clockAt(y.holders, holderOf(y, i)));

/** What a count of things a minute is as rates under a label, in the tables' order. */
const ratesOf = (label: string, of: Counts): Rate[] =>
  ALL_ITEMS.filter((n) => (of[n] ?? 0) > 0).map((n) => ({
    ref: itemRef(n),
    label,
    perMinute: fraction(of[n] ?? 0),
  }));

/** The piece on its own tile `i`, as the section counts it. `worked`: how much of the last minute it worked, where that is counted. */
function clocked(y: Yard, i: number, worked: number | null): Clocked {
  const k = y.kind[i] ?? NONE;
  const [made, needed] = [counts(), counts()];
  flowAtFull(y, i, made, needed);
  const burns = BURNS[k] ?? null;
  const base = drawnAt(k, y.grade[i] ?? 0);
  return {
    clock: percentAt(y, i),
    rates: [...ratesOf(burns ? "Burns" : "Takes", needed), ...ratesOf(k === GATHERING ? "Gathers" : "Makes", made)],
    draws: base > 0 ? (c) => drawAt(base, c) / POWER : null,
    gives: burns ? (c) => givesAt(burns.gives, c) / POWER : null,
    worked,
  };
}

/** One side of 100%: open, or locked with the card of the goal that opens it, where one does. */
function gate(open: boolean, flag: "underclock" | "overclock"): Gate {
  if (open) return { open: true };
  const by = clockOpenedBy(flag);
  return { open: false, by: by === null ? null : nodeRef(by) };
}

/** What the page does for the section: sets a clock on some tiles, and says why something was refused. */
export interface ClockHands {
  readonly set: (tiles: readonly number[], c: Clock) => void;
  readonly refuse: (why: string) => void;
}

/**
 * The clocks of the pieces on some tiles, or null where none of them has one or the yard may set
 * none. `worked` gives how much of the last minute a piece worked, by its own tile. With no hands
 * (`null`), nothing may be set.
 */
export function clockView(
  y: Yard,
  tiles: readonly number[],
  worked: (i: number) => number | null,
  hands: ClockHands | null,
): ClockView | null {
  const own = mayClock(y) ? clockedOn(y, tiles) : [];
  if (own.length === 0) return null;
  const h = y.holders;
  return {
    pieces: own.map((i) => clocked(y, i, worked(i))),
    slots: { free: Math.max(0, y.open.slots - slotsUsed(y)), of: y.open.slots },
    under: gate(y.open.underclock, "underclock"),
    above: gate(y.open.overclock, "overclock"),
    // The command's own two refusals, in its order: what is not unlocked, then the slots. A clock every piece has already is no change, and none.
    refusal: (c) =>
      (c.n === c.d ? null : locked(y.open, c.n < c.d ? { underclock: true } : { overclock: true })) ??
      (own.every((i) => sameClock(clockAt(h, holderOf(y, i)), c)) ? null : clocksRefusal(y, own, c)),
    refuse: hands?.refuse ?? (() => undefined),
    set: hands ? (c) => hands.set(own, c) : null,
  };
}
