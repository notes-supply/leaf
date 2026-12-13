/**
 * Boxes: a design done in one piece of 3 by 3 tiles (`designs.ts`, `kinds/box.ts`), as many as a member
 * likes, none ticking an inside. A box keeps to its design's window (`DESIGN_WINDOW` working ticks, in
 * half-ticks as a machine of grade 1 works them): by the end of each half-tick `t` of it, it has taken
 * in `floor(t × I / W)` of each thing its design took in (`I` in the window `W`) and given out
 * `floor(t × O / W)` of each it gave out, so over any whole window it takes and gives exactly what its
 * design measured, evenly, never ahead of it. Short of a thing it takes, or with no room for what it
 * makes, it does not go on, and loses nothing. Its clock, below 100% only, slows it as any machine's
 * does; its draw is its design's on the clock's curve. It costs what its design's pieces cost, and
 * gives that back taken away.
 */
import { DESIGN_WINDOW } from "./content/machines.ts";
import type { Design, Measured } from "./designs.ts";
import { pieceOf } from "./sizes.ts";
import { ALL_ITEMS, BOX, gradeOf, price } from "./tables.ts";
import { at } from "./tiles.ts";
import { type BoxRun, changed, held, holderOf, type Pace, take, type Yard } from "./yard.ts";

/** A box's window in half-ticks: a machine of grade 1 works two a tick. */
export const BOX_HALVES = 2 * DESIGN_WINDOW;
/** The most things a box gives out of, one by each way out of its front. */
export const BOX_OUTS = 3;
/** The ways out of its front each of its outputs leaves by, by how many it has: the middle alone, the two ends, or all three. */
const PORTS: readonly (readonly number[])[] = [[], [1], [0, 2], [0, 1, 2]];

/** How many a minute of a window's `each`, rounded up: what a box holds of a thing at most, never under one. */
const minute = (each: number): number => Math.max(1, Math.ceil(each / (DESIGN_WINDOW / 600)));

/** A box's pace from what its design measured: its things in and out as short lists, what it holds of each at most, its ways out. */
export function paceOf(made: Measured): Pace {
  const ins = ALL_ITEMS.filter((n) => (made.ins[n] ?? 0) > 0);
  const outs = ALL_ITEMS.filter((n) => (made.outs[n] ?? 0) > 0).slice(0, BOX_OUTS);
  const inEach = Float64Array.from(ins, (n) => made.ins[n] ?? 0);
  const outEach = Float64Array.from(outs, (n) => made.outs[n] ?? 0);
  return {
    draw: made.draw,
    ins: Uint8Array.from(ins),
    inEach,
    inMost: inEach.map(minute),
    outs: Uint8Array.from(outs),
    outEach,
    outMost: outEach.map(minute),
    ports: Uint8Array.from(PORTS[outs.length] ?? []),
  };
}

/** The player's design of a number: their home's (`Yard.designs`, the player's); none where they keep no such design. */
export const designOf = (y: Yard, id: number | undefined): Design | null =>
  id === undefined ? null : ((y.home ?? y).designs.find((d) => d.id === id) ?? null);

/** Each design's pace, worked out once: a design is never changed in place. */
const PACES = new WeakMap<Measured, Pace>();
const paced = (d: Design): Pace => {
  const known = PACES.get(d.made);
  if (known) return known;
  const p = paceOf(d.made);
  PACES.set(d.made, p);
  return p;
};

/** A box doing the player's design of a number, with what it has made waiting (`made`, by its outs), nothing where not said. */
export function boxRun(y: Yard, id: number, made?: readonly number[]): BoxRun {
  const d = designOf(y, id);
  const pace = d && paced(d);
  const run = new Float64Array(BOX_OUTS);
  pace?.outMost.forEach((most, k) => (run[k] = Math.min(most, Math.max(0, Math.floor(made?.[k] ?? 0)))));
  return { design: id, pace, made: run };
}

/** What a design's pieces cost, every one at its price: what a box of it costs, and gives back taken away. */
export const piecesPrice = (d: Design): number =>
  d.pieces.reduce((sum, p) => sum + price(p.kind, gradeOf(p.kind, p.grade ?? 1), p.span), 0);

/** What a box of the player's design of a number costs: its design's pieces; nothing where they keep no such design. */
export function boxPrice(y: Yard, id: number | undefined): number {
  const d = designOf(y, id);
  return d ? piecesPrice(d) : 0;
}

/** Every box of a design standing, in the player's home and every outpost, made to do it as it is measured now: what it made waiting kept, as far as it holds. */
export function refreshBoxes(y: Yard, id: number): void {
  const home = y.home ?? y;
  for (const place of [home, ...home.outposts])
    for (const [i, run] of place.boxes) {
      if (run.design !== id) continue;
      place.boxes.set(i, boxRun(place, id, Array.from(run.made)));
      // Its draw may be another: the plumbing's power is worked out again.
      changed(place);
    }
}

/** How many boxes of a design stand, in the player's home and every outpost. */
export function boxesOf(y: Yard, id: number): number {
  const home = y.home ?? y;
  let n = 0;
  for (const place of [home, ...home.outposts]) for (const b of place.boxes.values()) if (b.design === id) n++;
  return n;
}

/** The design of the box standing on a tile's own tile, or none. */
export const boxDesignAt = (y: Yard, i: number): number | undefined =>
  y.kind[i] === BOX ? y.boxes.get(i)?.design : undefined;

/** What came of swapping a box's design: the Coins it cost (below 0, given back), or why not. */
export type Swapped = { readonly ok: true; readonly cost: number } | { readonly ok: false; readonly why: string };

/**
 * The box on (x, z) made to do another of its player's designs, paying the difference in its price, or
 * getting it back (`coins` in the purse). What it held that the new design takes it keeps, as much as that
 * holds; the rest it held and what it had made are let go, and it begins the new design's window.
 */
export function swapBox(y: Yard, x: number, z: number, id: number, coins: number): Swapped {
  const t = at(y, x, z);
  const i = t < 0 ? t : pieceOf(y, t);
  const run = i < 0 || y.kind[i] !== BOX ? undefined : y.boxes.get(i);
  if (!run) return { ok: false, why: "There is no Factory there" };
  if (run.design === id) return { ok: false, why: "It does that design already" };
  const d = designOf(y, id);
  if (d === null) return { ok: false, why: "There is no such design" };
  if (d.made.stamp === "") return { ok: false, why: "Its design is still being measured" };
  if (d.made.why !== undefined) return { ok: false, why: d.made.why };
  const cost = boxPrice(y, id) - boxPrice(y, run.design);
  if (cost > coins) return { ok: false, why: `Not enough Coins: ${cost - coins} short` };
  const next = boxRun(y, id);
  const h = y.holders;
  const r = holderOf(y, i);
  for (const n of ALL_ITEMS) {
    const has = held(h, r, n);
    if (has === 0) continue;
    const a = next.pace ? next.pace.ins.indexOf(n) : -1;
    take(h, r, n, a < 0 ? has : Math.max(0, has - (next.pace?.inMost[a] ?? 0)));
  }
  h.work[r] = 0;
  y.boxes.set(i, next);
  changed(y);
  return { ok: true, cost };
}
