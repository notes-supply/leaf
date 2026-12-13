/**
 * What the Clock section shows, as plain values: nothing of the page is here. A clock is a percent
 * kept as a fraction (`ratio.ts`): 100 is a piece's own pace. What a clock is, how far it goes, what
 * a piece draws at one and the slots it uses are the rules' (`@sequoia-leaf/factory`'s `clocks.ts`);
 * whether the yard would take one is asked of whoever mounts the section (`ClockView.refusal`),
 * which asks the rules. What a piece takes and makes a minute goes with its clock in a straight line.
 *
 * The section (`section.ts`) shows a `ClockView`; `view.ts` makes one of a yard.
 */
import { asClock, type Clock, CLOCK_LEAST, CLOCK_MOST, SLOT_POINTS, slotsFor } from "@sequoia-leaf/factory";

import type { Matched } from "./match.ts";
import { asNumber, over, pair, plus, type Ratio, ratio, same, times } from "./ratio.ts";

/** A piece's own pace, in percent. */
export const FULL = ratio(100);
/** The most slots a piece uses, and where the slider holds: half pace, a piece's own, and the most each slot gives. */
export const MOST_SLOTS = (CLOCK_MOST - 100) / SLOT_POINTS;
export const HOLDS: readonly number[] = [
  50,
  ...Array.from({ length: MOST_SLOTS + 1 }, (_, k) => 100 + k * SLOT_POINTS),
];

/** A percent as the rules' clock (a share of a piece's own pace, in its lowest terms): null for one they do not keep. */
export function asRules(percent: Ratio): Clock | null {
  const sent = pair(ratio(percent.n, percent.d * 100n));
  return sent ? asClock(sent[0], sent[1]) : null;
}

/** The slots a piece at a percent uses, as the rules count them. */
export const slotsAt = (percent: Ratio): number => slotsFor(asRules(percent));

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
  /** What it draws at a clock, and what a burner gives, in power: the rules' own numbers. Null for one that does neither. */
  readonly draws: ((clock: Clock) => number) | null;
  readonly gives: ((clock: Clock) => number) | null;
  /** How much of the last minute it worked, 0 to 1; null where none of it has been counted. */
  readonly worked: number | null;
  /** What Match would set it to, or why it has nothing to set (`match.ts`). */
  readonly match: Matched;
}

/** Whether the yard may set a clock one side of 100, and where it may not, the card of what opens it (null where nothing is said to). */
export type Gate = { readonly open: true } | { readonly open: false; readonly by: string | null };

/** What the section shows and sets: one piece, or a selection of them set together. */
export interface ClockView {
  readonly pieces: readonly Clocked[];
  /** The yard's overclock slots: how many no piece uses now, of how many it has. */
  readonly slots: { readonly free: number; readonly of: number };
  /** Below 100, and above it. */
  readonly under: Gate;
  readonly above: Gate;
  /** Where the slider's scale ends, where that is short of the most a clock is: 100 for Factories alone, which run down only. */
  readonly most?: number;
  /** Why the yard would not set every piece to a clock, in the rules' words; null if it would, or they are all at it already. */
  readonly refusal: (clock: Clock) => string | null;
  /** Says why something was refused, as the page says any refusal. */
  readonly refuse: (why: string) => void;
  /**
   * Sets every piece to a clock. Called once for each change a player finishes (a drag let go, a key
   * let go, a field entered), never while one is made. Null where nothing may be set.
   */
  readonly set: ((clock: Clock) => void) | null;
  /**
   * Each piece its own clock, in the pieces' order, null for one left as it is: why the yard would not
   * set them (whole or not at all, in the rules' words; null if it would), and the setting of them, as
   * one change. Match's.
   */
  readonly refusalEach: (clocks: readonly (Clock | null)[]) => string | null;
  readonly setEach: ((clocks: readonly (Clock | null)[]) => void) | null;
}

/** The slots the view's pieces use now. */
export const used = (v: ClockView): number => v.pieces.reduce((n, p) => n + slotsAt(p.clock), 0);

/** The one clock the pieces share, or null where they differ. */
export function shared(v: ClockView): Ratio | null {
  const [first, ...others] = v.pieces;
  return first !== undefined && others.every((p) => same(p.clock, first.clock)) ? first.clock : null;
}

/** The highest hold the yard would set every piece to at once, and the lowest clock: each asked of the rules. */
export const reach = (v: ClockView): number => HOLDS.toReversed().find((p) => p > 100 && fits(v, ratio(p))) ?? 100;
export const floor = (v: ClockView): number => (fits(v, ratio(CLOCK_LEAST)) ? CLOCK_LEAST : 100);
const fits = (v: ClockView, percent: Ratio): boolean => judge(v, percent).ok;

/** A percent as the yard would take it; or not, with the rules' why where they have one, and the slots it would use. */
export type Verdict =
  | { readonly ok: true; readonly clock: Clock }
  | { readonly ok: false; readonly why: string | null; readonly needs: number };

export function judge(v: ClockView, percent: Ratio): Verdict {
  const clock = asRules(percent);
  if (clock === null) return { ok: false, why: null, needs: 0 };
  const why = v.refusal(clock);
  return why === null ? { ok: true, clock } : { ok: false, why, needs: slotsFor(clock) * v.pieces.length };
}

/**
 * What a press of Match would do: each piece that waited set to what it did (`clocks`, in the pieces'
 * order, null for one left as it is); or with none to set, why, by the piece that came nearest:
 * counting still, never waited, or nothing arrived and nothing was taken.
 */
export type Matching =
  { readonly is: "to"; readonly clocks: readonly (Clock | null)[] } | { readonly is: "counting" | "even" | "none" };

export function matching(v: ClockView): Matching {
  const clocks = v.pieces.map((p) =>
    p.match.is === "to" && !same(p.match.clock, p.clock) ? asRules(p.match.clock) : null,
  );
  if (clocks.some((c) => c !== null)) return { is: "to", clocks };
  const all = new Set(v.pieces.map((p) => p.match.is));
  return { is: all.has("counting") ? "counting" : all.has("even") || all.has("to") ? "even" : "none" };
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
  const all = clock === null ? null : asRules(clock);
  let draws = 0;
  let gives = 0;
  let slots = 0;
  for (const p of v.pieces) {
    const at = clock ?? p.clock;
    const kept = all ?? asRules(p.clock);
    if (kept) {
      draws += p.draws?.(kept) ?? 0;
      gives += p.gives?.(kept) ?? 0;
      slots += slotsFor(kept);
    }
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
 * track running from 0 to the most a clock is, or to `most` where its scale ends sooner): the nearest, or a hold's where the point is within
 * `hold` of one (the same measure). Never below the least.
 */
export function pointed(at: number, hold: number, most: number = CLOCK_MOST): number {
  const raw = Math.max(0, Math.min(1, at)) * most;
  const held = HOLDS.find((mark) => mark <= most && Math.abs(raw - mark) <= hold * most);
  return Math.max(CLOCK_LEAST, held ?? Math.round(raw));
}

/** A whole percent a step on from a clock: from between two, the next whole one that way. */
export function stepped(clock: Ratio, by: number): number {
  const at = asNumber(clock);
  return by > 0 ? Math.floor(at) + by : Math.ceil(at) + by;
}
