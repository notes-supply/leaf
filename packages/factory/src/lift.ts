/**
 * A block lifted out to be measured (`designs.ts`, `measure.ts`): its pieces stood on a bare land of their own with
 * everything open and all of it in power, a crate that never runs out at each line that came into it, fed one thing a
 * line as a player brings things (`feedsOf`), and a crate emptied every tick at each line that left it. Nothing here
 * runs it: `measure.ts` does.
 */
import type { Design, Edge } from "./designs.ts";
import { RULES } from "./kinds/list.ts";
import { type Land, landOf, toward } from "./land.ts";
import { CHARGED } from "./launch.ts";
import { emptyYard } from "./newyard.ts";
import { type Piece, placed, stand } from "./pieces.ts";
import { isBig, outsOf, pieceOf } from "./sizes.ts";
import {
  ALL_GOALS,
  ALL_ITEMS,
  CARRIES,
  CRATE,
  goal,
  type Item,
  ITEM_COUNT,
  LEAPFROG,
  NONE,
  type Open,
  openOf,
  RECIPE,
  SPANS,
} from "./tables.ts";
import { ahead, at, otherMouth } from "./tiles.ts";
import {
  armAt,
  nextOf,
  outletMask,
  passingMask,
  portTo,
  sendsOf,
  takes,
  wants,
  wayOut,
  waysOf,
  wireOf,
} from "./wire.ts";
import { changed, held, holderOf, type Holders, place, type Yard } from "./yard.ts";
/**
 * The tiles the piece on a tile hands things to: a tunnel's way-in mouth its far mouth, under the
 * ground; a piece with ways each way open; a piece of more than one tile each of its ways out; any
 * other the one tile it hands to.
 */
export function handsTo(y: Yard, t: number, n: Item | null = null): number[] {
  const i = pieceOf(y, t);
  const k = y.kind[i] ?? NONE;
  if (k === NONE) return [];
  if (SPANS[k] === 1 && (y.span[i] ?? 0) > 0) return [otherMouth(y, i)];
  const out: number[] = [];
  const send = (from: number, to: number) => {
    if (to < 0) return;
    const mask = outletMask(y, from, to);
    if (!mask) out.push(to);
    else for (let bit = 0; mask >> bit !== 0; bit++) if (mask & (1 << bit)) out.push(armAt(y, from, bit));
  };
  if (waysOf(k) > 0) {
    const ways = n === null ? 7 : sendsOf(y, i, n);
    for (let w = 0; w < waysOf(k); w++) if ((ways >> w) & 1) send(i, wayOut(y, i, w));
  } else if (isBig(k)) outsOf(y, i).forEach((o, port) => send(i + o.dx + o.dy * y.land.w, portTo(y, i, port)));
  else send(i, nextOf(y, i));
  return out;
}

/** The research a yard knows before its charged cells lose bars, and how often they do (`beat.ts`). */
const CHARGING = goal(CHARGED.known);
export const BEAT = CHARGED.beat;

/** The lands designs are lifted onto, by size: all one owned plot, nothing on them. */
const LANDS = new Map<number, Land>();
export function bare(w: number, h: number): Land {
  const key = w * 4096 + h;
  const known = LANDS.get(key);
  if (known) return known;
  const n = w * h;
  const land = landOf({
    w,
    h,
    deposit: new Uint8Array(n).fill(NONE),
    water: new Uint8Array(n),
    trunk: new Uint8Array(n),
    plot: new Uint8Array(n),
    plots: [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }],
    depot: [0, 0],
  });
  LANDS.set(key, land);
  return land;
}

/** What is open to a lifted design: everything, power without end, and a clock for every piece that keeps one. */
export const EVERYTHING: Open = { ...openOf(ALL_GOALS), depot: 1e9, slots: 1e6 };
/** The same, run on a tick its cells lose a bar, with no beat of its own: the beat is given apart, its feeding crates spared (`tick`). */
export const QUIET: Open = {
  ...EVERYTHING,
  done: Uint8Array.from(EVERYTHING.done, (v, g) => (g === CHARGING ? 0 : v)),
};

/** A feeding crate: its row, what it feeds in turn, and what it had left of each before the tick (`tick`). */
export interface Feed {
  readonly row: number;
  readonly things: readonly Item[];
  readonly before: Float64Array;
}

/** A design lifted out: its yard, its feeding crates, its emptied crates' rows, and the tiles of all its crates. */
export interface Lifted {
  readonly y: Yard;
  readonly feeds: readonly Feed[];
  readonly sinks: readonly number[];
  readonly ours: ReadonlySet<number>;
}

/**
 * The pieces a line coming in on the tile `from` takes the thing `n` to that take it: along the
 * carriers from it, but the lifted design's own crates (`ours`), by the ways a sorter sends `n`; with
 * no thing, every piece it reaches by any way that is no carrier. By their own tiles.
 */
function reached(y: Yard, from: number, ours: ReadonlySet<number>, n: Item | null): number[] {
  const found: number[] = [];
  const seen = new Set<number>();
  const next = [from];
  for (let t = next.pop(); t !== undefined; t = next.pop()) {
    const i = pieceOf(y, t);
    const k = y.kind[i] ?? NONE;
    if (k === NONE || seen.has(i) || ours.has(i)) continue;
    seen.add(i);
    if (k === LEAPFROG) {
      if (n !== null && !wants(y, i, n)) continue;
      const o = nextOf(y, i);
      if (o >= 0 && takes(y, o, ahead(y, i))) next.push(o);
      continue;
    }
    if (CARRIES[k] !== 1) {
      if (n === null || wants(y, i, n)) found.push(i);
      continue;
    }
    if (SPANS[k] === 1 && (y.span[i] ?? 0) > 0) {
      next.push(otherMouth(y, i));
      continue;
    }
    const passing = passingMask(wireOf(y), i);
    for (let bit = 0; passing >> bit !== 0; bit++) if (passing & (1 << bit)) next.push(armAt(y, i, bit));
    for (const o of handsTo(y, i, n)) if (takes(y, o, i)) next.push(o);
  }
  return found;
}

/** How many of the thing `n` the piece on its own tile `i` takes a go: its recipe's, or one. */
function needOf(y: Yard, i: number, n: Item): number {
  const rec = RECIPE[y.set[i] ?? NONE];
  const part = rec ? rec.from.indexOf(n) : -1;
  return rec && part >= 0 ? (rec.need[part] ?? 1) : 1;
}

/**
 * What each line coming in on the tiles `from` is fed, as a player brings things to a block: one thing
 * a line, where lines enough reach. Each piece a line reaches is brought each thing it takes, but those
 * something in the design is told to make, by one line that reaches it with that thing, the line given
 * fewest yet; a line given nothing then brings, of what the pieces it reaches take, the thing they take
 * most of a go. Several things on one line go on in turn.
 */
function feedsOf(y: Yard, from: readonly number[], ours: ReadonlySet<number>): Item[][] {
  const made = new Set<number>();
  for (let i = 0; i < y.kind.length; i++) {
    const rec = RECIPE[y.set[i] ?? NONE];
    if (rec && !ours.has(i) && RULES[y.kind[i] ?? NONE]?.set.recipe) made.add(rec.out);
  }
  const wanted = (i: number): Item[] => ALL_ITEMS.filter((n) => !made.has(n) && wants(y, i, n));
  const reaching = from.map((t) => reached(y, t, ours, null));
  // For each line, each thing it may bring, and to which pieces.
  const brings = reaching.map((pieces, k) => {
    const things = new Map<Item, number[]>();
    for (const n of new Set(pieces.flatMap(wanted))) {
      const to = reached(y, from[k] ?? -1, ours, n);
      if (to.length > 0) things.set(n, to);
    }
    return things;
  });
  const fed: Item[][] = from.map(() => []);
  const consumers = [...new Set(reaching.flat())].toSorted((a, b) => a - b);
  for (const c of consumers) {
    // Each thing it takes with the lines that bring it, those fewest lines bring first: a line that alone may
    // bring one thing is given that, before a line that may bring either is given the one it shares.
    const lined = wanted(c)
      .map((n) => ({ n, lines: brings.flatMap((things, k) => (things.get(n)?.includes(c) ? [k] : [])) }))
      .toSorted((a, b) => a.lines.length - b.lines.length);
    for (const { n, lines } of lined) {
      if (lines.length === 0 || lines.some((k) => fed[k]?.includes(n))) continue;
      const k = lines.reduce((best, l) => ((fed[l]?.length ?? 0) < (fed[best]?.length ?? 0) ? l : best));
      fed[k]?.push(n);
    }
  }
  fed.forEach((things, k) => {
    if (things.length > 0) return;
    let most: Item | null = null;
    let need = 0;
    for (const [n, to] of brings[k] ?? []) {
      const each = Math.max(...to.map((c) => needOf(y, c, n)));
      if (each > need) [most, need] = [n, each];
    }
    if (most !== null) things.push(most);
  });
  return fed.map((things) => things.toSorted((a, b) => a - b));
}

/** Lifts a design's pieces out onto a land of their own with their crates; says why not, which only a change of the rules can. */
export function lift(
  pieces: readonly Piece[],
  w: number,
  h: number,
  edges: readonly Edge[],
  designs: readonly Design[] = [],
  given?: readonly (readonly Item[])[],
): Lifted | string {
  const y = emptyYard(bare(w + 2, h + 2), 0, false);
  y.open = EVERYTHING;
  y.designs = [...designs];
  const did = stand(y, placed(pieces, 0, 1, 1), Infinity);
  if (!did.ok) return did.why;
  const crates = edges.map((e) => {
    const i = at(y, e.x + 1, e.y + 1);
    place(y, i, CRATE, e.dir);
    y.holders.open[holderOf(y, i)] = e.feeds ? 1 : 0;
    return i;
  });
  return supply(y, crates, given);
}

/** Run a floor in full power with one supply or collection point per hatch, in design order. */
export function supply(y: Yard, crates: readonly number[], given?: readonly (readonly Item[])[]): Lifted {
  y.open = EVERYTHING;
  y.lit.fill(1);
  y.powered = true;
  changed(y);
  wireOf(y);
  const ours = new Set(crates);
  const feeding = crates.filter((i) => y.holders.open[holderOf(y, i)] === 1);
  const things =
    given ??
    feedsOf(
      y,
      feeding.map((i) => toward(y.land, i, y.dir[i] ?? 0)),
      ours,
    );
  const feeds: Feed[] = feeding.map((i, k) => ({
    row: holderOf(y, i),
    things: things[k] ?? [],
    before: new Float64Array((things[k] ?? []).length),
  }));
  const sinks = crates.map((i) => holderOf(y, i)).filter((r) => y.holders.open[r] === 0);
  return { y, feeds, sinks, ours };
}

/** How many of each thing a feeding crate is filled with, and filled again by once its fewest falls under half. */
export const FILL = 1_000;

/** Puts `c` of the thing `n` into a holder's row, or with `c` below 0 takes as many. */
export function fill(h: Holders, r: number, n: number, c: number): void {
  const k = r * ITEM_COUNT + n;
  const had = h.stock[k] ?? 0;
  h.kinds[r] = (h.kinds[r] ?? 0) + (had + c > 0 ? 1 : 0) - (had > 0 ? 1 : 0);
  h.stock[k] = had + c;
  h.count[r] = (h.count[r] ?? 0) + c;
}

/** What a feeding crate has not yet let into the design of the thing `n`: what it holds and the one it has out. */
export const left = (h: Holders, r: number, n: number): number => held(h, r, n) + (h.out[r] === n ? 1 : 0);
