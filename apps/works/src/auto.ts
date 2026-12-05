/**
 * Filled side orders handed over by the page itself, while the member's switch for it is on
 * (`screen.autoHandOver`, kept on this device alone). Each goes by the page's own hand-over
 * (`handOver`, in `events.ts`), the one a press sends, marked as sent by the page (`auto`) so that
 * Leaf counts it as a chore, not as the member at the keys. Nothing of the rules hands an order over:
 * a yard whose page is closed keeps its filled orders waiting, as it always has.
 *
 * Never in a visit, nor while the letter about a time away waits to be read: once it is put away,
 * what it listed to hand over goes. One order at a time, `AUTO.gap` seconds apart, each once whoever
 * came for it waits at the gate, so a burst looks and sounds as handing them over by hand does, and a
 * page opened with every hook filled sends one in its first batch, not eight.
 *
 * Each order is tried once a page load. One that was not handed over after all (Leaf said it was not
 * filled, its copy having run ahead of Leaf's) is tried again only once the page has read Leaf's yard
 * since, and at most `AUTO.tries` times in all: a refusal can never loop. Order ids are never used
 * again, so what was tried is kept by id.
 */

import { type ActOf, counting, isFilled, type Yard } from "@sequoia-leaf/factory";

import { walkers } from "./actors.ts";
import { S } from "./state.ts";
import { keepScreen, screen, takesCommands, yardReads } from "./yard.ts";

/** How the page hands orders over itself: seconds of the screen's clock between two, and the most times one order is tried a page load. */
export const AUTO = { gap: 1, tries: 3 } as const;

/** Where the page is when it asks what to hand over itself. */
export interface Moment {
  /** The switch. */
  readonly on: boolean;
  readonly visiting: boolean;
  /** The letter about a time away is up, or waits to be. */
  readonly letter: boolean;
  /** The yard takes commands now (`takesCommands`): not while Leaf's yard is being taken. */
  readonly takes: boolean;
  /** How many times the copy has become Leaf's yard as read (`yardReads`). */
  readonly reads: number;
}

/** An order the page has tried to hand over itself: how many times, and the reads of Leaf's yard by the last. */
export interface Tried {
  readonly times: number;
  readonly reads: number;
}

/** Whether an order may be tried (again): never tried, or tried fewer than `AUTO.tries` times and Leaf's yard read since. */
const mayTry = (t: Tried | undefined, reads: number): boolean =>
  t === undefined || (t.times < AUTO.tries && reads > t.reads);

/** The orders to hand over now, of those ready (filled, counting, their caller at the gate), in the board's order. */
export function due(m: Moment, ready: readonly number[], tried: ReadonlyMap<number, Tried>): number[] {
  if (!m.on || m.visiting || m.letter || !m.takes) return [];
  return ready.filter((id) => mayTry(tried.get(id), m.reads));
}

/** The hand-over of an order, as the page does it: marked when the page does it by itself. */
export const handOverAct = (order: number, auto: boolean): ActOf<"handOver"> =>
  auto ? { do: "handOver", order, auto: true } : { do: "handOver", order };

/** An order tried once more, at so many reads of Leaf's yard. */
export const triedAgain = (t: Tried | undefined, reads: number): Tried => ({ times: (t?.times ?? 0) + 1, reads });

/** Whoever came for an order waits at the gate for it, or nobody is coming. */
function atGate(id: number): boolean {
  const p = walkers.find((q) => q.order === id && !q.gone);
  return !p || p.path.length === 0;
}

/** The filled orders on a yard's board that count, each with its caller at the gate. */
export const ready = (w: Yard): number[] =>
  w.board.filter((o) => isFilled(o.want, o.filled) && counting(o, w.tick) && atGate(o.id)).map((o) => o.id);

/** What the page has tried this load, and when (the screen's clock, `S.t`) it last handed one over itself. */
const auto = { tried: new Map<number, Tried>(), at: -Infinity };

/**
 * With the switch on, hands the first order due over by `hand` (the page's hand-over, marked), at
 * most one each `AUTO.gap` seconds. `letter`: the letter about a time away is up. Gives the order, or null.
 */
export function handOverDue(letter: boolean, hand: (order: number) => unknown): number | null {
  if (S.t < auto.at + AUTO.gap) return null;
  const w = S.world;
  const reads = yardReads();
  const moment: Moment = {
    on: screen.autoHandOver === true,
    visiting: S.visiting !== null,
    letter: letter || w.away !== null,
    takes: takesCommands(),
    reads,
  };
  const [id] = due(moment, ready(w), auto.tried);
  if (id === undefined) return null;
  auto.tried.set(id, triedAgain(auto.tried.get(id), reads));
  auto.at = S.t;
  hand(id);
  return id;
}

/** Turns the switch on or off, and keeps it on this device. */
export function setAutoHandOver(on: boolean): void {
  if (on) screen.autoHandOver = true;
  else delete screen.autoHandOver;
  keepScreen();
}

/** Forgets what was tried (for tests: each is a page load of its own). */
export function forgetTried(): void {
  auto.tried.clear();
  auto.at = -Infinity;
}
