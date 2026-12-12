/**
 * What a clock means, as plain values: nothing of the page is here, and nothing of a yard. A clock
 * is a percent kept as a fraction (`ratio.ts`): 100 is a piece's own pace. What a piece takes and
 * makes a minute goes with its clock in a straight line; what it draws follows the curve
 * (`POWER`), and what a burner gives goes in a straight line with its fuel. Over 100 a piece uses
 * the yard's slots, 1 for each 50 points begun (`slotsFor`).
 *
 * The section (`section.ts`) shows a `ClockView`, and asks only `set` of whoever mounts it.
 */
import { asNumber, compare, over, pair, plus, type Ratio, ratio, same, times } from "./ratio.ts";

/** A clock goes no lower and no higher, in percent. */
export const LOWEST = 1;
export const HIGHEST = 250;
/** A piece's own pace. */
export const FULL = ratio(100);
/** Where the slider holds: half pace, a piece's own, and the most each slot gives. */
export const HOLDS: readonly number[] = [50, 100, 150, 200, 250];
/** The points over 100 one slot gives, and the most slots a piece uses. */
export const SLOT_SPAN = 50;
export const MOST_SLOTS = (HIGHEST - 100) / SLOT_SPAN;
/** What a piece draws goes with its clock to this power: at half pace 40%, at twice 2.5 times. */
export const POWER = 1.321928;

/** The slots a piece at a clock uses: none up to 100, then 1 for each 50 points begun. */
export function slotsFor(clock: Ratio): number {
  const past = clock.n - 100n * clock.d;
  const span = BigInt(SLOT_SPAN) * clock.d;
  return past <= 0n ? 0 : Number((past + span - 1n) / span);
}

/** One thing a piece takes or makes a minute at its own pace, under what its card calls that ("Takes", "Makes", "Gathers", "Burns"). */
export interface Rate {
  /** The thing's card (`refs.ts`): its picture and its name are that card's. */
  readonly ref: string;
  readonly label: string;
  readonly perMinute: Ratio;
}

/** One piece with a clock. */
export interface Clocked {
  /** Its clock now, in percent. */
  readonly clock: Ratio;
  /** What it takes and makes a minute at 100, in the order its card lists them. */
  readonly rates: readonly Rate[];
  /** What it draws at 100, or for a burner what it gives. */
  readonly power: { readonly gives: boolean; readonly base: number };
  /** How much of the last minute it worked, 0 to 1; null where a minute has not been counted. */
  readonly worked: number | null;
}

/** What the section shows and sets: one piece, or a selection of them set together. */
export interface ClockView {
  readonly pieces: readonly Clocked[];
  /** The yard's slots: how many no piece uses now, of how many it has. */
  readonly slots: { readonly free: number; readonly of: number };
  /** Under 100: null once the yard may, else the card of what unlocks it. */
  readonly under: string | null;
  /**
   * Sets every piece's clock to `n / d` percent. Called once for each change a player finishes (a
   * drag let go, a key let go, a field entered), never while one is made. Null where nothing may
   * be set (a visit).
   */
  readonly set: ((n: number, d: number) => void) | null;
}

/** The slots the view's pieces use now. */
export const used = (v: ClockView): number => v.pieces.reduce((n, p) => n + slotsFor(p.clock), 0);

/** The one clock the pieces share, or null where they differ. */
export function shared(v: ClockView): Ratio | null {
  const [first, ...others] = v.pieces;
  return first !== undefined && others.every((p) => same(p.clock, first.clock)) ? first.clock : null;
}

/** The highest whole clock the yard's slots allow every piece at once: 100, 150, 200 or 250. */
export function reach(v: ClockView): number {
  const each = Math.floor((v.slots.free + used(v)) / Math.max(1, v.pieces.length));
  return 100 + SLOT_SPAN * Math.min(MOST_SLOTS, each);
}

/** The lowest clock the yard may set. */
export const floor = (v: ClockView): number => (v.under === null ? LOWEST : 100);

/** Whether a clock may be set on every piece of a view, and with how many slots; else why not, and for slots how many it needs. */
export type Verdict =
  | { readonly ok: true; readonly n: number; readonly d: number }
  | { readonly ok: false; readonly why: "low" | "high" | "under" | "inexact" }
  | { readonly ok: false; readonly why: "slots"; readonly needs: number };

export function judge(v: ClockView, clock: Ratio): Verdict {
  if (compare(clock, ratio(LOWEST)) < 0) return { ok: false, why: "low" };
  if (compare(clock, ratio(HIGHEST)) > 0) return { ok: false, why: "high" };
  if (v.under !== null && compare(clock, FULL) < 0) return { ok: false, why: "under" };
  const needs = slotsFor(clock) * v.pieces.length;
  if (needs > v.slots.free + used(v)) return { ok: false, why: "slots", needs };
  const sent = pair(clock);
  return sent === null ? { ok: false, why: "inexact" } : { ok: true, n: sent[0], d: sent[1] };
}

/** One thing's total a minute over the pieces. */
export interface Total {
  readonly ref: string;
  readonly label: string;
  /** What the pieces take or make of it a minute at 100: what a typed number is measured against. */
  readonly base: Ratio;
  readonly perMinute: Ratio;
}

/** What the pieces come to at a clock set on all of them, or each at its own (`clock` null). */
export interface Reading {
  readonly totals: readonly Total[];
  readonly draws: number;
  readonly gives: number;
  readonly slots: number;
}

export function reading(v: ClockView, clock: Ratio | null): Reading {
  const totals = new Map<string, Total>();
  let draws = 0;
  let gives = 0;
  let slots = 0;
  for (const p of v.pieces) {
    const at = clock ?? p.clock;
    const share = asNumber(at) / 100;
    if (p.power.gives) gives += p.power.base * share;
    else draws += p.power.base * share ** POWER;
    slots += slotsFor(at);
    for (const r of p.rates) {
      const key = `${r.label}|${r.ref}`;
      const now = times(r.perMinute, ratio(at.n, at.d * 100n));
      const had = totals.get(key);
      totals.set(key, {
        ref: r.ref,
        label: r.label,
        base: had ? plus(had.base, r.perMinute) : r.perMinute,
        perMinute: had ? plus(had.perMinute, now) : now,
      });
    }
  }
  return { totals: [...totals.values()], draws, gives, slots };
}

/** The clock at which the pieces together take or make so many of a thing a minute; null for a thing they have none of. */
export const clockFor = (total: Pick<Total, "base">, perMinute: Ratio): Ratio | null =>
  over(times(perMinute, FULL), total.base);

/**
 * The whole percent a point along the slider comes to (`at`, 0 at its start to 1 at its end, the
 * track running from 0 to 250): the nearest, or a hold's where the point is within `hold` of one
 * (the same measure). Never below 1.
 */
export function pointed(at: number, hold: number): number {
  const raw = Math.max(0, Math.min(1, at)) * HIGHEST;
  const held = HOLDS.find((mark) => Math.abs(raw - mark) <= hold * HIGHEST);
  return Math.max(LOWEST, held ?? Math.round(raw));
}

/** A whole percent a step on from a clock: from between two, the next whole one that way. */
export function stepped(clock: Ratio, by: number): number {
  const at = asNumber(clock);
  return by > 0 ? Math.floor(at) + by : Math.ceil(at) + by;
}
