/**
 * Heat: the reactors and the generators that take their heat (`kinds/reactor.ts`, `kinds/generator.ts`), as the tick
 * runs them in its power (`tick.ts`), by the numbers of `content/reactor.ts`. Which pieces touch, a tile of one beside
 * a tile of the other, is worked out with the plumbing (`heatOf`); each tick (`heatOn`):
 *
 * - a reactor with no rod alight takes one, if it holds one and fewer spent rods than it may;
 * - one burns while its rod lasts and it has room for all the heat it could make, its neighbours all burning too: it
 *   makes `heat`, and as much again for each reactor touching it that burns this tick, up to `neighbours`. One with
 *   no room waits with its rod, burning none of it, and is no neighbour's; its rod burned out, a spent rod waits at
 *   its front;
 * - then each generator, in tile order, takes heat from the reactors it touches, in theirs, up to `takes`, and gives
 *   it as power.
 *
 * Reactors and generators are the tick's in tile order, so every yard runs them alike, on the page and on Leaf.
 */
import { REACTOR_INFO } from "./content/reactor.ts";
import { toward } from "./land.ts";
import { pieceOf, piecesTiles, roomRound } from "./sizes.ts";
import { NONE, POWER, REACTOR, ROD, SPENT } from "./tables.ts";
import { held, holderOf, take, type Yard } from "./yard.ts";

/** The reactors and generators in reach, and which touch which, each list by its place in `reactors`. */
export interface Heat {
  readonly reactors: Int32Array;
  /** Each reactor's neighbours, the reactors it touches: from `nearAt[k]` to `nearAt[k + 1]` in `near`. */
  readonly nearAt: Int32Array;
  readonly near: Int32Array;
  readonly generators: Int32Array;
  /** Each generator's reactors, those it touches: from `fromAt[g]` to `fromAt[g + 1]` in `from`. */
  readonly fromAt: Int32Array;
  readonly from: Int32Array;
  /** For the tick: whether each reactor burns this tick. */
  readonly burns: Uint8Array;
}

/** The pieces touching the piece on its own tile `i`: each by its own tile, once, in tile order. */
export function touchingPieces(y: Yard, i: number): number[] {
  const own = piecesTiles(y, i);
  const out = new Set<number>();
  for (const t of own)
    for (let d = 0; d < 4; d++) {
      const o = toward(y.land, t, d);
      if (o < 0 || (y.kind[o] ?? NONE) === NONE) continue;
      const p = pieceOf(y, o);
      if (p !== i) out.add(p);
    }
  return [...out].toSorted((a, b) => a - b);
}

/** The reactors of `reactors` (their places) a piece touches. */
function reactorsBy(y: Yard, i: number, place: ReadonlyMap<number, number>): number[] {
  return touchingPieces(y, i).flatMap((p) => (y.kind[p] === REACTOR && place.has(p) ? [place.get(p) ?? 0] : []));
}

/** Lists, one after another, as a start for each and the whole run (`nearAt`, `near`). */
function runs(lists: readonly (readonly number[])[]): { at: Int32Array; all: Int32Array } {
  const at = new Int32Array(lists.length + 1);
  lists.forEach((l, k) => (at[k + 1] = (at[k] ?? 0) + l.length));
  return { at, all: Int32Array.from(lists.flat()) };
}

/** The reactors and generators of a yard, by their own tiles in tile order, and which touch which. */
export function heatOf(y: Yard, reactors: readonly number[], generators: readonly number[]): Heat {
  const place = new Map(reactors.map((i, k) => [i, k]));
  const near = runs(reactors.map((i) => reactorsBy(y, i, place)));
  const from = runs(generators.map((i) => reactorsBy(y, i, place)));
  return {
    reactors: Int32Array.from(reactors),
    nearAt: near.at,
    near: near.all,
    generators: Int32Array.from(generators),
    fromAt: from.at,
    from: from.all,
    burns: new Uint8Array(reactors.length),
  };
}

/** A yard with no reactor or generator. */
export const NO_HEAT: Heat = heatOfNone();
function heatOfNone(): Heat {
  const none = new Int32Array(0);
  return {
    reactors: none,
    nearAt: new Int32Array(1),
    near: none,
    generators: none,
    fromAt: new Int32Array(1),
    from: none,
    burns: new Uint8Array(0),
  };
}

/** How many spent rods a reactor's row holds waiting at its front. */
const spentIn = (y: Yard, r: number): number => (y.holders.out[r] === SPENT ? 1 + (y.holders.more[r] ?? 0) : 0);

/** A tick of heat (see above): what the generators give, in thousandths of power. */
export function heatOn(y: Yard, heat: Heat, waiting: Uint8Array): number {
  // Read field by field: a destructuring allocates on each call in the tick (`budgets.test.ts`).
  const reactors = heat.reactors;
  const nearAt = heat.nearAt;
  const near = heat.near;
  const generators = heat.generators;
  const fromAt = heat.fromAt;
  const from = heat.from;
  const burns = heat.burns;
  const h = y.holders;
  const per = REACTOR_INFO.heat;
  const neighbours = REACTOR_INFO.neighbours;
  const rodTicks = REACTOR_INFO.rodTicks;
  const holds = REACTOR_INFO.holds;
  const spentMost = REACTOR_INFO.spentMost;
  const takes = REACTOR_INFO.takes;
  for (let k = 0; k < reactors.length; k++) {
    const i = reactors[k] ?? 0;
    const r = holderOf(y, i);
    if ((h.work[r] ?? 0) === 0 && spentIn(y, r) < spentMost && held(h, r, ROD) > 0) {
      take(h, r, ROD);
      h.work[r] = rodTicks;
      roomRound(y, i, waiting);
    }
    const most = per * (1 + Math.min(neighbours, (nearAt[k + 1] ?? 0) - (nearAt[k] ?? 0)));
    burns[k] = (h.work[r] ?? 0) > 0 && (h.fuel[r] ?? 0) + most <= holds ? 1 : 0;
  }
  for (let k = 0; k < reactors.length; k++) {
    if (burns[k] !== 1) continue;
    let alongside = 0;
    for (let n = nearAt[k] ?? 0; n < (nearAt[k + 1] ?? 0); n++) alongside += burns[near[n] ?? 0] ?? 0;
    const i = reactors[k] ?? 0;
    const r = holderOf(y, i);
    h.fuel[r] = (h.fuel[r] ?? 0) + per * (1 + Math.min(neighbours, alongside));
    const left = (h.work[r] ?? 1) - 1;
    h.work[r] = left;
    if (left > 0) continue;
    if (h.out[r] === SPENT) h.more[r] = (h.more[r] ?? 0) + 1;
    else h.out[r] = SPENT;
    roomRound(y, i, waiting);
  }
  let gave = 0;
  for (let g = 0; g < generators.length; g++) {
    let room = takes;
    for (let f = fromAt[g] ?? 0; f < (fromAt[g + 1] ?? 0) && room > 0; f++) {
      const r = holderOf(y, reactors[from[f] ?? 0] ?? 0);
      const took = Math.min(room, h.fuel[r] ?? 0);
      h.fuel[r] = (h.fuel[r] ?? 0) - took;
      room -= took;
    }
    h.fuel[holderOf(y, generators[g] ?? 0)] = takes - room;
    gave += takes - room;
  }
  return gave * REACTOR_INFO.unit * POWER;
}

/** The power the generators gave on the last tick, in thousandths, as they keep it (`Holders.fuel`). */
export function heatGiven(y: Yard, heat: Heat): number {
  let gave = 0;
  for (let g = 0; g < heat.generators.length; g++) gave += y.holders.fuel[holderOf(y, heat.generators[g] ?? 0)] ?? 0;
  return gave * REACTOR_INFO.unit * POWER;
}
