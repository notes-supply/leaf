/**
 * The yard's lane: the dirt a cart would wear from the yard's gate to the depot's door (the trunk), and
 * from the trunk to each loading dock and cart dock (a branch each). It is a generator of the yard alone:
 * the same yard and gate give the same lane on every page, the owner's and a neighbour's.
 *
 * - **The way a cart would drive.** The trunk is the cheapest way over the land's tiles from the gate's
 *   inside tile to the tile at the depot's door; each branch is the cheapest way from any tile of the trunk
 *   or an earlier branch to a tile beside its dock. Nothing that
 *   stands is crossed: a machine, the depot, a redwood, the stream but at a ford, land off the site. A belt
 *   lies flat and may be crossed, dearly, so a lane meets a line of belts square and goes over it in one
 *   tile, as a cart would. Where no way exists the lane stops at the free tile it reached nearest its end,
 *   never under a factory.
 * - **Natural.** A tile costs a little more where the ground's own noise says (so open ground is crossed
 *   in long bends, not a ruler line), more on land the yard has not cleared, and more beside what stands
 *   (it keeps a tile clear where it can). The tiles' middles are then smoothed, wandered across by the
 *   ground's noise where they are, and drawn at a width that varies by the same noise: never a dead-straight
 *   run, a branch leaving at a soft angle as it bends into the trunk.
 * - **Steady.** Everything that shapes it is a function of the place, never of how far along the lane a
 *   point is, so a bend changes the lane only near it. A tile made dearer that no way crosses leaves every
 *   way as it was (each search's ties go by the tile's place), so a piece put down away from the lane is
 *   nothing to it: `laneFor` keeps the lane it had, and works it out again only when the gate, the depot,
 *   the docks, or the cost of a tile it crosses changed, or a tile anywhere came cheaper (a piece taken
 *   up), as a pure function would.
 * - **Free.** What the floor draws is a field of numbers made once (`field`): each 4 art pixels, how far
 *   that point is outside the lane's edge, read by the CPU's floor and the card's alike (`laneTd`, the
 *   shader's `laneAt`, the same integers). A frame reads nothing of it; the floor is made again only where
 *   the field changed (`laneMoved`).
 */
import {
  CARRIES,
  CARTDOCK,
  FIXED,
  type Land,
  LOADING,
  nextOf,
  NONE,
  redwoodAt,
  TILE_PX,
  type Yard,
} from "@sequoia-leaf/factory";
import { vnoise } from "@sequoia-leaf/kit/util.ts";

import { layoutRevision } from "./layout-revision.ts";
import { atOnce } from "./steps.ts";

/** Art pixels between the field's points. */
export const SAMPLE = 4;
/** A field's point no lane is near. */
export const FAR = 255;
/** How a field's point keeps how far it is outside the lane's edge: `td * 4 + 64`, clamped to a byte (-16 to 47.75 art pixels). */
const ZERO = 64;

/** A box of whole numbers. */
export interface IBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * The yard's gate as the lane reads it: the middle of its sill (the yard's pixels), the way out through it
 * (a step of one across or down), the tile just inside it, where the lane's search begins, and where the lane
 * comes from outside (`mouth`, the yard's pixels): past the sill, on the world's lane where the gate meets it.
 */
export interface Gate {
  readonly x: number;
  readonly y: number;
  readonly out: readonly [number, number];
  readonly tile: readonly [number, number];
  readonly mouth: readonly [number, number];
  readonly half?: number;
}

/** A way of the lane: its middle line (the yard's pixels, x then y), and its half-width at each point. */
export interface Way {
  readonly at: Float32Array;
  readonly half: Float32Array;
}

/** A lane: its ways (the trunk first, gate to door, then each branch, trunk to dock), the tiles it covers, and its field. */
export interface Lane {
  readonly ways: readonly Way[];
  /** By tile of the land: 1 where the lane's ground reaches into the tile. */
  readonly tiles: Uint8Array;
  /** By tile: 1 on the tiles its searches went by (`laneFor` asks whether a change touched them). */
  readonly path: Uint8Array;
  /** The field's points in `box` (in points, from the land's corner), row by row: `td * 4 + 64` clamped, `FAR` where nothing is near. */
  readonly field: Uint8Array;
  readonly box: IBox;
  /** Whether the trunk reached the depot's door (else it stopped at the free tile nearest it). */
  readonly reached: boolean;
}

/** The tile at the depot's door: under the middle of its south side. */
export const doorTile = (land: Land): readonly [number, number] => [land.depot[0], land.depot[1] + 2];

/** How dear a tile is to a cart, by what is on it; `Infinity` where none goes. */
const COST = {
  /** Every tile, and as much more at most as the ground's noise says there. */
  base: 1,
  rough: 0.75,
  /** The desire line's ground, rougher and over longer drifts: the line bends through open ground, not across it by a ruler. */
  roughStill: 2.2,
  /** Land the yard has not cleared, times: to a cart, and to the desire line, which keeps to the yard but between its gate and its fence. */
  wild: 1.8,
  wildStill: 4,
  /** A belt crossed. */
  belt: 7,
  /** Beside (or corner to corner with) what stands. */
  beside: 0.6,
  /** The ground's part of a tile on the lane's desire line (`desireOf`), times. */
  desired: 0.3,
} as const;

/** The ground's own roughness by tile, kept by the land: the noise a cart reads, and the rougher one the desire line reads, worked out once. */
const roughs = new WeakMap<Land, { readonly cart: Float32Array; readonly still: Float32Array }>();
function* roughOf(land: Land) {
  const had = roughs.get(land);
  if (had) return had;
  const cart = new Float32Array(land.w * land.h);
  const still = new Float32Array(land.w * land.h);
  for (let i = 0; i < cart.length; i++) {
    if ((i & 2047) === 0) yield;
    if (land.plot[i] === NONE) continue;
    const tx = i % land.w;
    const ty = (i - tx) / land.w;
    cart[i] = COST.base + COST.rough * vnoise(tx / 5.3, ty / 5.3, 63);
    still[i] = COST.base + COST.roughStill * vnoise(tx / 7.5, ty / 7.5, 66);
  }
  const made = { cart, still };
  roughs.set(land, made);
  return made;
}

/**
 * The land's tiles as a cart reads them: each one's cost (`Infinity` where none goes). On the lane's desire line
 * (`desire`, by tile) the ground's part costs a third, so the way keeps to it and steps round what stands on it
 * near where it stands. `still`: as the land lies with nothing built on it but the depot, for the desire line itself.
 */
export function costsOf(y: Yard, desire: Uint8Array | null, still = false): Float32Array {
  return atOnce(costSteps(y, desire, still));
}

function* costSteps(y: Yard, desire: Uint8Array | null, still = false) {
  const { land } = y;
  const { w, h } = land;
  const ground = yield* roughOf(land);
  const rough = still ? ground.still : ground.cart;
  const owned = land.plots.map((p) => y.plots.includes(p.plot));
  const beside = still ? null : new Uint8Array(w * h);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if ((i & 4095) === 0) yield;
    const k = y.kind[i] ?? NONE;
    const plot = land.plot[i] ?? NONE;
    const built = k !== NONE && (still ? FIXED[k] === 1 : CARRIES[k] !== 1);
    const blocked = plot === NONE || (land.water[i] === 1 && land.ford[i] !== 1) || redwoodAt(y, i) || built;
    if (blocked) {
      // Mark the neighbours of a blocked tile once. Most open tiles have none.
      if (beside && plot !== NONE) {
        const x = i % w;
        const left = x > 0 ? 1 : 0;
        const right = x < w - 1 ? 1 : 0;
        for (let j = i >= w ? i - w : i; j <= i + w && j < out.length; j += w) beside.fill(1, j - left, j + right + 1);
      }
      out[i] = Infinity;
      continue;
    }
    let c = rough[i] ?? COST.base;
    if (!(owned[plot] ?? false)) c *= still ? COST.wildStill : COST.wild;
    if (desire?.[i] === 1) c *= COST.desired;
    if (k !== NONE && !still) c += COST.belt;
    out[i] = c;
  }
  // Multiple neighbours cost just as much as one. Add after rounding to the tile's stored precision.
  if (beside) for (let i = 0; i < out.length; i++) if (beside[i] === 1) out[i] = (out[i] ?? 0) + COST.beside;
  return out;
}

// A read replaces the yard but keeps its land. Never compare local revisions across
// copies. Each land holds just its last search inputs and result, with no yard attached.
function sameSamples(a: Float32Array | Uint8Array, b: Float32Array | Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

type Desire = { readonly key: string; readonly line: Uint8Array; readonly costs: Float32Array };
const desires = new WeakMap<Yard, Desire>();
const recentDesire = new WeakMap<Land, Desire>();

/**
 * The lane's desire line, by tile: the way a cart would wear from the gate to the door, and from it to each dock,
 * over the land as it lies with nothing built on it but the depot; the dock nearest the trunk first, each later one
 * from the trunk or from a branch already laid, whichever is nearer, so tracks to docks near each other fork late. It moves only with the gate, the depot, the docks
 * and the plots the yard owns, so a piece put down on the lane bends the lane round it and back onto this line,
 * near the piece, and the lane comes back to it when the piece is taken up.
 */
export function desireOf(y: Yard, gate: Gate): Uint8Array {
  return atOnce(desireSteps(y, gate));
}

function* desireSteps(y: Yard, gate: Gate) {
  const { land } = y;
  const docks = docksOf(y);
  const key = `${gate.tile.join()}|${land.depot.join()}|${docks.join()}|${y.plots.join()}`;
  const had = desires.get(y);
  if (had?.key === key) return had.line;
  const { w, h } = land;
  const costs = yield* costSteps(y, null, true);
  const recent = recentDesire.get(land);
  if (recent?.key === key && sameSamples(recent.costs, costs)) {
    desires.set(y, recent);
    return recent.line;
  }
  const owned = ownedTiles(y);
  const line = new Uint8Array(w * h);
  const start = startOf(land, costs, gate);
  const door = doorTile(land);
  const doorAt = door[1] * w + door[0];
  if (start >= 0) {
    const want = new Uint8Array(w * h);
    want[doorAt] = 1;
    const paths = search(land, costs, owned);
    yield* paths.find([start], want, 1);
    const end = (paths.dist[doorAt] ?? Infinity) < Infinity ? doorAt : nearestReached(land, paths.dist, door);
    const tiles = end < 0 ? [] : back(paths.by, end);
    for (const t of tiles) line[t] = 1;
    if (docks.length > 0 && tiles.length > 0) {
      // The nearest dock to the trunk first; each later one from the trunk or a branch already laid, so tracks fork late.
      want[doorAt] = 0;
      for (const d of docks) want[d] = 1;
      yield* paths.find(tiles, want, docks.length);
      const near = paths.dist;
      const order = docks.toSorted((a, b) => (near[a] ?? Infinity) - (near[b] ?? Infinity) || a - b);
      for (const d of order) {
        if (near[d] === Infinity) continue;
        yield* paths.through(() => near[d] ?? Infinity);
        const run = back(paths.by, d);
        for (const t of run) line[t] = 1;
        paths.add(run);
      }
    }
  }
  const made = { key, line, costs };
  desires.set(y, made);
  recentDesire.set(land, made);
  return line;
}

/** By tile: 1 on a plot the yard owns. */
function ownedTiles(y: Yard): Uint8Array {
  const { plot, plots } = y.land;
  const byPlot = plots.map((p) => Number(y.plots.includes(p.plot)));
  const out = new Uint8Array(plot.length);
  for (let i = 0; i < plot.length; i++) out[i] = byPlot[plot[i] ?? NONE] ?? 0;
  return out;
}

/** The docks of a yard, by tile, in the land's order: each loading dock and cart dock. */
export function docksOf(y: Yard): number[] {
  const out: number[] = [];
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i];
    if ((k === LOADING || k === CARTDOCK) && y.part[i] === 0) out.push(i);
  }
  return out;
}

/** The eight steps, across before corners: across, down, and how long each is. */
const STEP_X = Int8Array.of(1, -1, 0, 0, 1, -1, 1, -1);

// Every step costs at least 0.3 (base ground on the desire line). A tile's
// predecessors therefore all lie in earlier quarter-cost buckets. Finish
// those first and the order inside a bucket cannot change the cheapest way.
// Keep the exact prices in dist. The buckets only decide what to visit next.
const PER_COST = Math.ceil(1 / (COST.base * COST.desired));

/** A bucket queue with one entry per waiting tile. A cheaper offer moves it
 * between lists instead of leaving another copy for a later search step. */
class Frontier {
  #heads = new Int32Array(512);
  // Links are tile + 1, with 0 for no link. At the head, back is -(bucket + 1).
  readonly #back: Int32Array;
  readonly #next: Int32Array;
  #low = Infinity;
  #size = 0;

  constructor(tiles: number) {
    this.#back = new Int32Array(tiles);
    this.#next = new Int32Array(tiles);
  }

  clear(): void {
    if (!this.#size) return;
    this.#heads.fill(0);
    this.#back.fill(0);
    this.#low = Infinity;
    this.#size = 0;
  }

  waiting(limit: number): boolean {
    if (!this.#size) return false;
    while (this.#heads[this.#low] === 0) this.#low++;
    return this.#low <= limit * PER_COST;
  }

  push(cost: number, tile: number): void {
    const bucket = Math.floor(cost * PER_COST);
    if (bucket >= this.#heads.length) {
      const heads = new Int32Array(Math.max(this.#heads.length * 2, bucket + 1));
      heads.set(this.#heads);
      this.#heads = heads;
    }
    const back = this.#back[tile] ?? 0;
    if (back) this.#unlink(tile, back);
    else this.#size++;
    const next = this.#heads[bucket] ?? 0;
    if (next) this.#back[next - 1] = tile + 1;
    this.#next[tile] = next;
    this.#back[tile] = -bucket - 1;
    this.#heads[bucket] = tile + 1;
    if (bucket < this.#low) this.#low = bucket;
  }

  pop(): number {
    const tile = (this.#heads[this.#low] ?? 0) - 1;
    this.#unlink(tile, -this.#low - 1);
    this.#back[tile] = 0;
    this.#size--;
    if (!this.#size) this.#low = Infinity;
    return tile;
  }

  #unlink(tile: number, back: number): void {
    const next = this.#next[tile] ?? 0;
    if (back < 0) this.#heads[-back - 1] = next;
    else this.#next[back - 1] = next;
    if (next) this.#back[next - 1] = back;
  }
}

/**
 * The cheapest ways from `from` (each at no cost) over the land's tiles, until every wanted
 * tile is reached, keeping each tile's predecessor (-1 for none). A step across a
 * fence (between land the yard owns and not) is never a corner: a lane goes through a hedge square.
 *
 * A new branch adds starting tiles, so distances can only get cheaper. Keep the frontier and give
 * just the new tiles cost zero. Up to the previous price of the next dock, relax every improvement.
 * No more expensive path can win. The order of the docks is decided once, before the first branch.
 */
function search(land: Land, costs: Float32Array, owned: Uint8Array) {
  const { w, h } = land;
  const dist = new Float64Array(w * h);
  const by = new Int32Array(w * h);
  const queue = new Frontier(dist.length);
  function add(tiles: readonly number[]) {
    for (const t of tiles) {
      if (!((costs[t] ?? Infinity) < Infinity) || dist[t] === 0) continue;
      dist[t] = 0;
      by[t] = -1;
      queue.push(0, t);
    }
  }
  // Carry the tile offsets from row to row. Only the x coordinate needs
  // a separate bounds check to avoid wrapping round the end of a row.
  const offsets = Int32Array.of(1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w);
  function expand(limit: number, left: number, wanted?: Uint8Array): number {
    for (let count = 0; count < 512 && left > 0 && queue.waiting(limit); count++) {
      const t = queue.pop();
      const price = dist[t] ?? Infinity;
      if (wanted?.[t] === 1) left--;
      const tx = t % w;
      for (let s = 0; s < 8; s++) {
        const dx = STEP_X[s] ?? 0;
        const nx = tx + dx;
        const n = t + (offsets[s] ?? 0);
        if (nx < 0 || nx >= w || n < 0 || n >= costs.length) continue;
        const c = costs[n] ?? Infinity;
        const known = dist[n] ?? Infinity;
        if (c === Infinity || price >= known) continue;
        if (s >= 4) {
          // No corner cut past what stands, and none through a fence.
          if ((costs[t + dx] ?? Infinity) === Infinity || (costs[n - dx] ?? Infinity) === Infinity) continue;
          if (owned[t] !== owned[n]) continue;
        }
        const d = price + (s < 4 ? c : c * Math.SQRT2);
        if (d < known) {
          dist[n] = d;
          by[n] = t;
          queue.push(d, n);
        } else if (d === known) {
          // A tie goes to the cheaper predecessor, then the smaller tile,
          // regardless of the order in its bucket or when a branch was added.
          const was = by[n] ?? -1;
          const cost = dist[was] ?? Infinity;
          if (price < cost || (price === cost && t < was)) by[n] = t;
        }
      }
    }
    return left;
  }
  // Keep the frontier while a long search yields between batches.
  // A new branch can lower the price of reaching a dock. Recheck that
  // bound between batches, keeping all ties at the new price.
  function* through(limit: () => number, left = Infinity, wanted?: Uint8Array) {
    let price = limit();
    while (left > 0 && queue.waiting(price)) {
      left = expand(price, left, wanted);
      price = limit();
      if (left > 0 && queue.waiting(price)) yield;
    }
  }
  // Once the trunk is traced, its tiles are the new sources. Reuse the
  // same yard-sized arrays for its branches, private to this drawing.
  function* find(from: readonly number[], wanted: Uint8Array, wants: number, enough = () => Infinity) {
    dist.fill(Infinity);
    by.fill(-1);
    queue.clear();
    add(from);
    yield* through(enough, wants, wanted);
  }
  return { dist, by, add, through, find };
}

/** The tiles back from `t` to where its search began, that one first. */
function back(by: Int32Array, t: number): number[] {
  const out: number[] = [];
  for (let k = t; k >= 0; k = by[k] ?? -1) out.push(k);
  return out.toReversed();
}

/** Of the tiles a search reached, the one nearest `to` (then the cheaper, then the first in the land): where a way with no end stops. */
function nearestReached(land: Land, dist: Float64Array, to: readonly [number, number]): number {
  let best = -1;
  let bestFar = Infinity;
  for (let i = 0; i < dist.length; i++) {
    const d = dist[i] ?? Infinity;
    if (d === Infinity) continue;
    const tx = i % land.w;
    const [fx, fy] = [tx - to[0], (i - tx) / land.w - to[1]];
    const far = Math.sqrt(fx * fx + fy * fy);
    if (far < bestFar - 1e-9 || (Math.abs(far - bestFar) <= 1e-9 && d < (dist[best] ?? Infinity))) {
      best = i;
      bestFar = far;
    }
  }
  return best;
}

/** The tiles round a dock a cart may stand on to meet it: beside it, off the belt it gives onto, and free. */
function besideDock(y: Yard, costs: Float32Array, i: number): number[] {
  const { w, h } = y.land;
  const tx = i % w;
  const ty = (i - tx) / w;
  const ahead = y.kind[i] === CARTDOCK ? nextOf(y, i) : -1;
  const out: number[] = [];
  for (const [dx, dy] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const) {
    const [nx, ny] = [tx + dx, ty + dy];
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const n = ny * w + nx;
    if (n === ahead || (costs[n] ?? Infinity) === Infinity) continue;
    out.push(n);
  }
  return out;
}

/** A tile's middle, in the yard's pixels. */
const middle = (land: Land, t: number): [number, number] => {
  const tx = t % land.w;
  return [tx * TILE_PX + TILE_PX / 2, ((t - tx) / land.w) * TILE_PX + TILE_PX / 2];
};

/** How the noise wanders a way's middle across it, and widens it, at most (art pixels), and over how far each changes. */
const WANDER = { most: 3.6, over: 36 } as const;
/** And where the ground is free a tile round it, a slower, wider sway: open ground is crossed in long bends. */
const SWAY = { most: 6.5, over: 120, points: 8 } as const;
const WIDE = { trunk: 5.4, branch: 4.4, more: 2.4, over: 38 } as const;

/**
 * A way's middle line from its tiles' middles (`pts`, pixels, x then y): smoothed (each point the mean of those
 * near it, weighted to it, the ends kept), cut at its corners twice (points about 4 pixels apart, the ends kept),
 * wandered across by the ground's noise where each point is (but near its ends, which meet the gate, the door and
 * the docks), each with its half-width by the noise there; one that stops short (`fades`) narrowing to its end. Every point is worked out from the tiles near it alone,
 * so a bend somewhere changes the line only there.
 */
function shape(pts: readonly number[], base: number, room: (x: number, y: number) => boolean, fades = false): Way {
  const n = pts.length / 2;
  let xs: number[] = [];
  let ys: number[] = [];
  const W = [1, 2, 3, 2, 1];
  for (let k = 0; k < n; k++) {
    if (k === 0 || k === n - 1) {
      xs.push(pts[2 * k] ?? 0);
      ys.push(pts[2 * k + 1] ?? 0);
      continue;
    }
    let [sx, sy, sw] = [0, 0, 0];
    for (let d = -2; d <= 2; d++) {
      const j = Math.min(n - 1, Math.max(0, k + d));
      const wt = W[d + 2] ?? 0;
      sx += (pts[2 * j] ?? 0) * wt;
      sy += (pts[2 * j + 1] ?? 0) * wt;
      sw += wt;
    }
    xs.push(sx / sw);
    ys.push(sy / sw);
  }
  for (let pass = 0; pass < 2 && xs.length > 2; pass++) {
    const [cx, cy] = [[xs[0] ?? 0], [ys[0] ?? 0]];
    for (let k = 0; k + 1 < xs.length; k++) {
      const [ax, ay, bx, by] = [xs[k] ?? 0, ys[k] ?? 0, xs[k + 1] ?? 0, ys[k + 1] ?? 0];
      cx.push(ax * 0.75 + bx * 0.25, ax * 0.25 + bx * 0.75);
      cy.push(ay * 0.75 + by * 0.25, ay * 0.25 + by * 0.75);
    }
    cx.push(xs.at(-1) ?? 0);
    cy.push(ys.at(-1) ?? 0);
    [xs, ys] = [cx, cy];
  }
  const m = xs.length;
  const out = new Float32Array(2 * m);
  const half = new Float32Array(m);
  // How much of the sway each point has: the share of the points near it with the ground free a tile round them.
  const free = xs.map((x, j) => (room(x, ys[j] ?? 0) ? 1 : 0));
  const sway = free.map((_, j) => {
    let [n, d] = [0, 0];
    for (let k = Math.max(0, j - SWAY.points); k <= Math.min(m - 1, j + SWAY.points); k++, d++) n += free[k] ?? 0;
    return n === d ? 1 : 0;
  });
  const [fx, fy, lx, ly] = [xs[0] ?? 0, ys[0] ?? 0, xs[m - 1] ?? 0, ys[m - 1] ?? 0];
  for (let j = 0; j < m; j++) {
    const [x, y] = [xs[j] ?? 0, ys[j] ?? 0];
    const [px, py] = [xs[Math.max(0, j - 1)] ?? x, ys[Math.max(0, j - 1)] ?? y];
    const [qx, qy] = [xs[Math.min(m - 1, j + 1)] ?? x, ys[Math.min(m - 1, j + 1)] ?? y];
    const len = Math.hypot(qx - px, qy - py) || 1;
    const ends = Math.min(1, Math.hypot(x - fx, y - fy) / 14, Math.hypot(x - lx, y - ly) / 14);
    const swayed = (vnoise(x / SWAY.over, y / SWAY.over, 67) - 0.5) * 2 * SWAY.most * (sway[j] ?? 0);
    const off = ((vnoise(x / WANDER.over, y / WANDER.over, 64) - 0.5) * 2 * WANDER.most + swayed) * ends;
    out[2 * j] = x - ((qy - py) / len) * off;
    out[2 * j + 1] = y + ((qx - px) / len) * off;
    // A way that stops short of where it was going fades out over its last tile and a half.
    const fade = fades ? Math.max(0.25, Math.min(1, Math.hypot(x - lx, y - ly) / 24)) : 1;
    half[j] = (base + WIDE.more * vnoise(x / WIDE.over, y / WIDE.over, 65)) * fade;
  }
  return { at: out, half };
}

/** A field's value for a point `td` art pixels outside the lane's edge. */
const enc = (td: number): number => Math.max(0, Math.min(FAR, Math.round(td * 4) + ZERO));

/** How far past a way's edge its field is worked out, in art pixels: beyond it the floor reads nothing of it. */
const BAND = 8;

/** The field of `ways` over a land, in the box they reach (in points, clamped to the land). */
function* fieldOf(land: Land, ways: readonly Way[]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const wy of ways)
    for (let j = 0; j < wy.half.length; j++) {
      const r = (wy.half[j] ?? 0) + BAND;
      const [x, y] = [wy.at[2 * j] ?? 0, wy.at[2 * j + 1] ?? 0];
      [x0, y0, x1, y1] = [Math.min(x0, x - r), Math.min(y0, y - r), Math.max(x1, x + r), Math.max(y1, y + r)];
    }
  const [mw, mh] = [(land.w * TILE_PX) / SAMPLE, (land.h * TILE_PX) / SAMPLE];
  if (x0 === Infinity) return { field: new Uint8Array(0), box: { x: 0, y: 0, w: 0, h: 0 } };
  const bx = Math.max(0, Math.floor(x0 / SAMPLE));
  const by = Math.max(0, Math.floor(y0 / SAMPLE));
  const bw = Math.max(0, Math.min(mw, Math.ceil(x1 / SAMPLE)) - bx + 1);
  const bh = Math.max(0, Math.min(mh, Math.ceil(y1 / SAMPLE)) - by + 1);
  const field = new Uint8Array(bw * bh).fill(FAR);
  // Keep the inner pixel loop out of the suspended generator.
  function stamp(wy: Way, first: number) {
    const m = wy.half.length;
    const end = Math.min(m, first + 256);
    for (let j = first; j < end; j++) {
      const k = Math.min(m - 1, j + 1);
      const [ax, ay, bx2, by2] = [wy.at[2 * j] ?? 0, wy.at[2 * j + 1] ?? 0, wy.at[2 * k] ?? 0, wy.at[2 * k + 1] ?? 0];
      const [ha, hb] = [wy.half[j] ?? 0, wy.half[k] ?? 0];
      const r = Math.max(ha, hb) + BAND;
      const rr = r * r;
      const [dx, dy] = [bx2 - ax, by2 - ay];
      const ll = dx * dx + dy * dy;
      const i0 = Math.max(bx, Math.floor((Math.min(ax, bx2) - r) / SAMPLE));
      const i1 = Math.min(bx + bw - 1, Math.ceil((Math.max(ax, bx2) + r) / SAMPLE));
      const j0 = Math.max(by, Math.floor((Math.min(ay, by2) - r) / SAMPLE));
      const j1 = Math.min(by + bh - 1, Math.ceil((Math.max(ay, by2) + r) / SAMPLE));
      for (let jj = j0; jj <= j1; jj++) {
        const py = jj * SAMPLE - ay;
        const row = (jj - by) * bw - bx;
        for (let ii = i0; ii <= i1; ii++) {
          const px = ii * SAMPLE - ax;
          const t = ll > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / ll)) : 0;
          const qx = px - dx * t;
          const qy = py - dy * t;
          const d2 = qx * qx + qy * qy;
          if (d2 > rr) continue;
          const v = enc(Math.sqrt(d2) - (ha + (hb - ha) * t));
          const at = row + ii;
          if (v < (field[at] ?? FAR)) field[at] = v;
        }
      }
    }
  }
  for (const wy of ways)
    for (let j = 0; j < wy.half.length; j += 256) {
      yield;
      stamp(wy, j);
    }
  return { field, box: { x: bx, y: by, w: bw, h: bh } };
}

/** A field's point (in points from the land's corner), `FAR` outside its box. */
const pointOf = (l: Pick<Lane, "field" | "box">, i: number, j: number): number => {
  const b = l.box;
  return i < b.x || j < b.y || i >= b.x + b.w || j >= b.y + b.h ? FAR : (l.field[(j - b.y) * b.w + (i - b.x)] ?? FAR);
};

/**
 * How far a pixel of the land (whole art pixels from its corner, none negative) is outside the lane's edge,
 * in art pixels (below 0 inside), as the card works it out too: the four points round it, weighted in
 * sixteenths, as whole numbers.
 */
export function laneTd(l: Pick<Lane, "field" | "box">, x: number, y: number): number {
  const [i, j, fx, fy] = [x >> 2, y >> 2, x & 3, y & 3];
  const s =
    (4 - fx) * (4 - fy) * pointOf(l, i, j) +
    fx * (4 - fy) * pointOf(l, i + 1, j) +
    (4 - fx) * fy * pointOf(l, i, j + 1) +
    fx * fy * pointOf(l, i + 1, j + 1);
  return s / 64 - 16;
}

/** By tile: 1 where any of the field's points in it, or on its edge, lies inside the lane's edge widened by a pixel. */
function tilesOf(land: Land, l: Pick<Lane, "field" | "box">): Uint8Array {
  const out = new Uint8Array(land.w * land.h);
  const per = TILE_PX / SAMPLE;
  const b = l.box;
  for (let j = b.y; j < b.y + b.h; j++)
    for (let i = b.x; i < b.x + b.w; i++) {
      if (pointOf(l, i, j) >= enc(1)) continue;
      for (const ty of j % per === 0 ? [j / per - 1, j / per] : [Math.floor(j / per)])
        for (const tx of i % per === 0 ? [i / per - 1, i / per] : [Math.floor(i / per)])
          if (tx >= 0 && ty >= 0 && tx < land.w && ty < land.h) out[ty * land.w + tx] = 1;
    }
  return out;
}

/**
 * Where the lane's search begins: the tile just inside the gate, or where something stands on it, the first
 * free of those beside it and those further in (two each way across, three in); -1 for none.
 */
function startOf(land: Land, costs: Float32Array, gate: Gate): number {
  const [ox, oy] = gate.out;
  for (let d = 0; d <= 3; d++)
    for (const s of [0, 1, -1, 2, -2]) {
      const tx = gate.tile[0] - ox * d + oy * s;
      const ty = gate.tile[1] - oy * d + ox * s;
      if (tx < 0 || ty < 0 || tx >= land.w || ty >= land.h) continue;
      if ((costs[ty * land.w + tx] ?? Infinity) < Infinity) return ty * land.w + tx;
    }
  return -1;
}

/** The yard's lane from its gate, as it is now: the generator itself, worked out whole. */
export function makeLane(y: Yard, gate: Gate, costs: Float32Array = costsOf(y, desireOf(y, gate))): Lane {
  return atOnce(trace(y, gate, costs));
}

export type LanePart = "lane costs" | "lane" | "lane field";
type LaneLap = (part: LanePart) => void;

function* trace(y: Yard, gate: Gate, costs: Float32Array, before?: Lane, lap?: LaneLap) {
  const { land } = y;
  const { w } = land;
  const owned = ownedTiles(y);
  const path = new Uint8Array(w * land.h);
  /** Whether the ground is free (a cart may go) on the tile under a point and every tile round it. */
  const room = (x: number, y: number): boolean => {
    const [tx, ty] = [Math.floor(x / TILE_PX), Math.floor(y / TILE_PX)];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [tx + dx, ty + dy];
        if (nx < 0 || ny < 0 || nx >= w || ny >= land.h || (costs[ny * w + nx] ?? Infinity) === Infinity) return false;
      }
    return true;
  };
  const start = startOf(land, costs, gate);
  const door = doorTile(land);
  const doorAt = door[1] * w + door[0];
  const ways: Way[] = [];
  let reached = false;
  if (start >= 0) {
    const wanted = new Uint8Array(w * land.h);
    wanted[doorAt] = 1;
    const found = search(land, costs, owned);
    yield* found.find([start], wanted, 1);
    reached = (found.dist[doorAt] ?? Infinity) < Infinity;
    const end = reached ? doorAt : nearestReached(land, found.dist, door);
    const tiles = end < 0 ? [] : back(found.by, end);
    for (const t of tiles) path[t] = 1;
    if (tiles.length > 0) {
      // From past the sill, out through the gate, to the door (into the depot's foot when it was reached).
      const pts: number[] = [gate.mouth[0], gate.mouth[1], gate.x, gate.y];
      for (const t of tiles) pts.push(...middle(land, t));
      if (reached) pts.push(door[0] * TILE_PX + TILE_PX / 2, door[1] * TILE_PX + 2);
      const trunk = shape(pts, WIDE.trunk, room, !reached);
      if (gate.half) {
        for (let i = 0; i < trunk.half.length; i++) {
          const x = trunk.at[i * 2] ?? 0,
            y = trunk.at[i * 2 + 1] ?? 0;
          const inward = Math.hypot(x - gate.mouth[0], y - gate.mouth[1]);
          const taper = Math.max(0, Math.min(1, (inward - TILE_PX) / (3 * TILE_PX)));
          if (taper === 1) break;
          const width = trunk.half[i] ?? WIDE.trunk;
          trunk.half[i] = width + (gate.half - width) * (1 - taper * taper * (3 - 2 * taper));
        }
      }
      ways.push(trunk);
      // Each dock's branch: the cheapest way to a tile beside it, the dock nearest the trunk first, each later one from the
      // trunk or a branch already laid, so tracks to docks near each other fork late, as the desire line's do.
      const docks = docksOf(y);
      if (docks.length > 0) {
        wanted[doorAt] = 0;
        const beside = docks.map((d) => besideDock(y, costs, d));
        let wants = 0;
        for (const b of beside)
          for (const t of b)
            if (wanted[t] === 0) {
              wanted[t] = 1;
              wants++;
            }
        const nearest = (n: number): number => {
          let cost = Infinity;
          for (const t of beside[n] ?? []) cost = Math.min(cost, found.dist[t] ?? Infinity);
          return cost;
        };
        // One side of each dock is enough. An isolated or costly far side
        // need not send the search across the land. No remaining step can
        // change the order once it costs more than every dock's best offer.
        yield* found.find(tiles, wanted, wants, () => {
          let last = 0;
          for (let n = 0; n < beside.length; n++) if (beside[n]?.length) last = Math.max(last, nearest(n));
          return last;
        });
        /** The line laid so far each tile is on (the trunk, or a branch), and its place on it. */
        const onLine = new Map<number, { readonly line: number[]; readonly k: number }>();
        tiles.forEach((t, k) => onLine.set(t, { line: tiles, k }));
        const order = docks
          .map((_, n) => n)
          .toSorted((a, b) => nearest(a) - nearest(b) || (docks[a] ?? 0) - (docks[b] ?? 0));
        for (const n of order) {
          const d = docks[n] ?? -1;
          const sides = beside[n] ?? [];
          if (!sides.length) continue;
          yield* found.through(() => nearest(n));
          let [end2, best] = [-1, Infinity];
          for (const t of sides) if ((found.dist[t] ?? Infinity) < best) [end2, best] = [t, found.dist[t] ?? Infinity];
          const got = end2 >= 0;
          if (!got) end2 = nearestReached(land, found.dist, [d % w, Math.floor(d / w)]);
          if (end2 < 0) continue;
          const run = back(found.by, end2);
          if (run.length < 2 && !got) continue;
          for (const t of run) path[t] = 1;
          // Bent into the line it leaves: two of that line's tiles on, the way the branch was going.
          const join = run[0] ?? -1;
          const at = onLine.get(join);
          const line = at?.line ?? tiles;
          const k = at?.k ?? 0;
          const next = run[1] ?? join;
          const [jx, jy] = middle(land, join);
          const [nx, ny] = middle(land, next);
          const ahead = (t: number | undefined): number => {
            if (t === undefined) return -Infinity;
            const [tx, ty] = middle(land, t);
            return (jx - tx) * (nx - jx) + (jy - ty) * (ny - jy);
          };
          const on = ahead(line[k - 1]) >= ahead(line[k + 1]) ? [line[k - 2], line[k - 1]] : [line[k + 2], line[k + 1]];
          const pts2: number[] = [];
          for (const t of on) if (t !== undefined) pts2.push(...middle(land, t));
          for (const t of run) pts2.push(...middle(land, t));
          if (got) pts2.push(...middle(land, d));
          ways.push(shape(pts2, WIDE.branch, room, !got));
          found.add(run);
          run.forEach((t, j) => {
            if (!onLine.has(t)) onLine.set(t, { line: run, k: j });
          });
        }
      }
    }
  }
  lap?.("lane");
  // A cheaper tile requires a new search, but often changes no way. Equal centres, widths and
  // path tiles mean the field, its floor pixels and the card's copy are all still current.
  if (
    before &&
    before.reached === reached &&
    before.ways.length === ways.length &&
    ways.every((way, i) => {
      const was = before.ways[i];
      return was && sameSamples(was.at, way.at) && sameSamples(was.half, way.half);
    }) &&
    sameSamples(before.path, path)
  )
    return before;
  const { field, box } = yield* fieldOf(land, ways);
  yield;
  const lane = { ways, path, field, box, reached, tiles: new Uint8Array(0) };
  return { ...lane, tiles: tilesOf(land, lane) };
}

/** What a lane was worked out from, kept with it for `laneFor`. */
interface Kept {
  readonly lane: Lane;
  readonly rev: number;
  readonly gate: string;
  readonly depot: string;
  readonly docks: string;
  readonly plots: string;
  readonly costs: Float32Array;
  /** Costs when we traced the lane, before any harmless edits away from it. */
  readonly traced: Float32Array;
}

const kept = new WeakMap<Yard, Kept>();
const recentLane = new WeakMap<Land, Kept>();

/**
 * The yard's lane from `gate`, kept by the yard: worked out again only when it could come out otherwise
 * (the gate, the depot or the docks changed, a tile a way crosses got dearer, or a tile anywhere got
 * cheaper without restoring the original costs); else the very same lane, so nothing drawn from it is made again.
 */
export function laneFor(y: Yard, gate: Gate): Lane {
  return atOnce(laneSteps(y, gate));
}

/** The same lane for a layout that can give the browser a turn before it is shown. */
export function* laneSteps(y: Yard, gate: Gate, lap?: LaneLap): Generator<void, Lane> {
  const had = kept.get(y);
  const gateKey = `${gate.x},${gate.y},${gate.out.join()},${gate.tile.join()},${gate.mouth.join()},${gate.half ?? 0}`;
  const depot = y.land.depot.join();
  if (had && had.rev === layoutRevision(y) && had.gate === gateKey) return had.lane;
  const desire = yield* desireSteps(y, gate);
  const costs = yield* costSteps(y, desire);
  const docks = docksOf(y)
    .map((i) => `${i}:${y.kind[i]}:${y.dir[i] ?? 0}`)
    .join();
  const plots = y.plots.join();
  // The next plot's lane may already have been traced during the read.
  const previous = had?.plots === plots ? had : recentLane.get(y.land);
  // Only edits to this copy can use the off-path shortcut. Lifting a piece
  // can make tiles cheaper, but restoring the exact costs of the original
  // search always yields the same lane, even on a fresh copy.
  const reuse =
    previous &&
    previous.gate === gateKey &&
    previous.depot === depot &&
    previous.docks === docks &&
    previous.plots === plots &&
    ((previous === had ? same(previous, costs) : sameSamples(previous.costs, costs)) ||
      (previous.traced !== previous.costs && sameSamples(previous.traced, costs)));
  lap?.("lane costs");
  const lane = reuse ? previous.lane : yield* trace(y, gate, costs, previous?.lane, lap);
  if (!reuse) lap?.("lane field");
  const traced = reuse ? previous.traced : costs;
  const made = { lane, rev: layoutRevision(y), gate: gateKey, depot, docks, plots, costs, traced };
  kept.set(y, made);
  recentLane.set(y.land, made);
  return lane;
}

/** Whether the lane `had` was made from holds with `costs`: no tile came cheaper, and none it goes by came dearer. */
function same(had: Kept, costs: Float32Array): boolean {
  const was = had.costs;
  if (was.length !== costs.length) return false;
  const path = had.lane.path;
  for (let i = 0; i < costs.length; i++) {
    const [a, b] = [was[i] ?? 0, costs[i] ?? 0];
    if (a === b) continue;
    if (b < a || path[i] === 1) return false;
  }
  return true;
}

/**
 * The box (the land's art pixels) in which two lanes' fields differ, widened by what the floor draws off a
 * lane's edge (its rim and the darker grass by it, its edge's wander); null where they are the same.
 */
export function laneMoved(a: Pick<Lane, "field" | "box"> | null, b: Pick<Lane, "field" | "box"> | null): IBox | null {
  if (a === b) return null;
  const boxes = [a?.box, b?.box].filter((x): x is IBox => x !== undefined && x.w > 0 && x.h > 0);
  if (boxes.length === 0) return null;
  const [x0, y0] = [Math.min(...boxes.map((x) => x.x)), Math.min(...boxes.map((x) => x.y))];
  const [x1, y1] = [Math.max(...boxes.map((x) => x.x + x.w)), Math.max(...boxes.map((x) => x.y + x.h))];
  let [mx0, my0, mx1, my1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let j = y0; j < y1; j++)
    for (let i = x0; i < x1; i++) {
      const [va, vb] = [a ? pointOf(a, i, j) : FAR, b ? pointOf(b, i, j) : FAR];
      if (va === vb) continue;
      [mx0, my0, mx1, my1] = [Math.min(mx0, i), Math.min(my0, j), Math.max(mx1, i), Math.max(my1, j)];
    }
  if (mx0 === Infinity) return null;
  const pad = SAMPLE + 4;
  return {
    x: mx0 * SAMPLE - pad,
    y: my0 * SAMPLE - pad,
    w: (mx1 - mx0) * SAMPLE + 2 * pad,
    h: (my1 - my0) * SAMPLE + 2 * pad,
  };
}
