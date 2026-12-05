/**
 * The waters of a region: rivers and lakes, worked out once when the region opens on a grid of
 * squares `CELL` tiles a side over the broad height (`relief.ts`). The cost is the grid's, fixed,
 * never the land's by the tile; asking which river is nearest a place (`nearest`) looks only at the
 * stretches filed under its square.
 *
 * The grid is flooded from the sea inward, lowest first (a priority flood): every square is reached
 * from a lower one of the eight round it (never across water running the other diagonal), which is
 * where its water runs, so every square drains to the sea, none in a loop, and no square's level is
 * below the one it drains to. A square the flood had to rise over is a hollow: a deep, not too wide
 * one holds a lake at its spill level, any other is filled to a plain (`raise`). The rivers are
 * drawn from the grid (`rivers.ts`).
 *
 * The world works them out; a page is sent them with the plan's base (`WatersSent`,
 * `plan-bytes.ts`), so opening a region costs its main thread none of this.
 */
import { isStill, lakeHold } from "./cover.ts";
import { Fields } from "./fields.ts";
import { Heap } from "./heap.ts";
import { type Line, linesApart } from "./lines.ts";
import { apart, hash } from "./noise.ts";
import { broad, groundAt } from "./relief.ts";
import { CELL, GRID, type Reach, Rivers } from "./rivers.ts";
import { shoreOf, shoreRoom } from "./shore.ts";
import { NearLists } from "./waters-near.ts";

export { CELL, GRID } from "./rivers.ts";
/** On level ground, so that water still runs. */
const RISE = 1e-5;
/**
 * How deep a hollow must be at its deepest for its water to stand as a lake, and how many squares it
 * may cover at most; a shallower one, or a wider, is filled to a plain, as sediment fills it.
 */
const LAKE_DEPTH = 0.03;
const LAKE_MOST = 30;
/** Across and down, then the diagonals. */
const STEP_X = [1, -1, 0, 0, 1, -1, 1, -1];
const STEP_Y = [0, 0, 1, -1, 1, 1, -1, -1];
/** How near the sea's level a river's water is, at most, whose valley may be carved below the sea (`clearOf`). */
const LOW_RIVER = 0.004;
/** Tiles: the valley it lies in. */
export const VALLEY = 160;

/** Within `VALLEY` of its channel. */
export interface Near {
  /** Whether a river is that near at all. */
  found: boolean;
  /** Tiles from the channel's edge: below 0 inside it. */
  u: number;
  /** The water's level there, and the channel's half width. */
  level: number;
  half: number;
  shallow: boolean;
  /** A unit step. */
  dx: number;
  dy: number;
  /** A unit step from the channel's middle line: across its bank, outward. */
  nx: number;
  ny: number;
}

export const noRiver = (): Near => ({
  found: false,
  u: 0,
  level: 0,
  half: 0,
  shallow: false,
  dx: 0,
  dy: 0,
  nx: 0,
  ny: 0,
});

/**
 * A lake a place lies in or beside: its level, how far inside its squares the place is (0 to 1), and
 * how that changes a tile east and a tile south; none where `level` is NaN.
 */
export interface LakeNear {
  level: number;
  inside: number;
  gx: number;
  gy: number;
}

/** To be filled (`Waters.lake`). */
export const noLake = (): LakeNear => ({ level: Number.NaN, inside: 0, gx: 0, gy: 0 });

/** The rivers' points as the land reads them, reach after reach: where each is, the water's level, the half width, whether it is shallow, and whether a stretch runs from it to the next. */
export interface RiverPoints {
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly level: ArrayLike<number>;
  readonly half: ArrayLike<number>;
  readonly shallow: ArrayLike<number>;
  readonly on: ArrayLike<number>;
}

/**
 * What of a region's waters the land reads once they are worked out: each square's lake (-1 for
 * none) and each lake's level, how much each square is raised, and the rivers' reaches and points.
 * The world sends a page these with the plan's base (`plan-bytes.ts`), and the page's waters are made
 * from them (`new Waters(seed, sent)`) rather than worked out again.
 */
export interface WatersSent {
  readonly lakeOf: Int32Array;
  readonly lakes: readonly number[];
  readonly raised: Float64Array;
  readonly reaches: readonly Reach[];
  readonly points: RiverPoints;
}

export class Waters implements WatersSent {
  readonly seed: number;
  /**
   * Each square's broad height, the level the flood came to, the square its water runs to (-1 at
   * sea), and how many squares drain through it: the grid the waters are worked out on. Empty in
   * waters made from what the world sent (`WatersSent`), which were never flooded here.
   */
  readonly height: Float64Array;
  readonly filled: Float64Array;
  readonly down: Int32Array;
  readonly drained: Float64Array;
  /** -1 for none. */
  readonly lakeOf: Int32Array;
  readonly lakes: number[];
  /** How much each square of a shallow hollow is raised, to the level it was filled to: the land adds it, drawn straight between squares. */
  readonly raised: Float64Array;
  /** `first` up to but not `end` in `points`. */
  readonly reaches: readonly Reach[];
  readonly points: RiverPoints;
  /** And the squares near a river near the sea's level (`clearOf`). */
  #near: NearLists | null = null;
  /** For where a lake's or the sea's own water stands (`still`), and the lake a place is read beside. */
  readonly #fields: Fields;
  readonly #stillLake: LakeNear = noLake();
  readonly #room = shoreRoom();
  readonly #shore = { aside: 0, above: 0 };
  /** Each stretch by the point it starts from, as `#index` works it out: where it starts, its way and length (squared, and itself), its half width where it starts and how it changes, and its least and most. */
  readonly #stretch = {
    ax: new Float64Array(0),
    ay: new Float64Array(0),
    vx: new Float64Array(0),
    vy: new Float64Array(0),
    long2: new Float64Array(0),
    step: new Float64Array(0),
    half0: new Float64Array(0),
    dHalf: new Float64Array(0),
    halfLeast: new Float64Array(0),
    halfMost: new Float64Array(0),
    /** Least and most across and down. */
    x0: new Float64Array(0),
    y0: new Float64Array(0),
    x1: new Float64Array(0),
    y1: new Float64Array(0),
  };

  /** Worked out from its seed, or made from what the world sent (`sent`), which must be of the same seed. */
  constructor(seed: number, sent: WatersSent | null = null) {
    this.seed = seed;
    if (sent !== null) {
      [this.height, this.filled, this.down, this.drained] = [
        new Float64Array(0),
        new Float64Array(0),
        new Int32Array(0),
        new Float64Array(0),
      ];
      [this.lakeOf, this.lakes, this.raised] = [sent.lakeOf, [...sent.lakes], sent.raised];
      this.#fields = new Fields(seed, this);
      [this.reaches, this.points] = [sent.reaches, sent.points];
      this.#index();
      return;
    }
    const n = GRID * GRID;
    [this.height, this.filled, this.down, this.drained] = [
      new Float64Array(n),
      new Float64Array(n),
      new Int32Array(n).fill(-1),
      new Float64Array(n),
    ];
    [this.lakeOf, this.lakes, this.raised] = [new Int32Array(n).fill(-1), [], new Float64Array(n)];
    for (let j = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++) this.height[j * GRID + i] = broad((i + 0.5) * CELL, (j + 0.5) * CELL, seed);
    const order = this.#flood();
    this.#drain(order);
    this.#findLakes();
    this.#fields = new Fields(seed, this);
    const rivers = new Rivers(this);
    this.reaches = rivers.reaches;
    this.points = rivers.points;
    this.#index();
  }

  sea(i: number): boolean {
    const [x, y] = [i % GRID, Math.floor(i / GRID)];
    return (this.height[i] ?? 0) < 0 || x === 0 || y === 0 || x === GRID - 1 || y === GRID - 1;
  }

  /**
   * Whether a lake's or the sea's own water stands at a tile, as the land has it (`isStill` of the
   * tile's height before any river carves it): where a river's mouth must reach.
   */
  still(x: number, y: number): boolean {
    const lake = this.lake(x, y, this.#stillLake);
    const sm = this.#fields.smooth(x, y);
    const h = groundAt(x, y, sm, lake.inside, this.seed);
    const hold = lakeHold(lake, x, y, this.seed);
    if (hold <= 0) return isStill(h, sm, lake, hold, 0);
    shoreOf(this.#fields, lake, x, y, sm, hold, this.seed, this.#room, this.#shore);
    return isStill(h, sm, lake, hold, this.#shore.aside);
  }

  /** Whether water running diagonally from a square to the one `dx`, `dy` from it would cross water running between the other two squares of their block. */
  #crosses(x: number, y: number, dx: number, dy: number): boolean {
    if (dx === 0 || dy === 0) return false;
    const a = y * GRID + x + dx;
    const b = (y + dy) * GRID + x;
    return this.down[a] === b || this.down[b] === a;
  }

  /** If it has not been reached and its water would not cross other water. */
  #reach(i: number, k: number, heap: Heap, seen: Uint8Array): void {
    const x = i % GRID;
    const y = (i - x) / GRID;
    const [dx, dy] = [STEP_X[k] ?? 0, STEP_Y[k] ?? 0];
    const [nx, ny] = [x + dx, y + dy];
    if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) return;
    const j = ny * GRID + nx;
    if (seen[j] === 1 || this.#crosses(x, y, dx, dy)) return;
    seen[j] = 1;
    // On level ground the rise is uneven, so that water finds a wandering way across a plain, not a straight one.
    const rise = RISE * (1 + 6 * hash(nx, ny, this.seed + 26));
    this.filled[j] = Math.max(this.height[j] ?? 0, (this.filled[i] ?? 0) + rise);
    this.down[j] = i;
    heap.push(this.filled[j] ?? 0, j);
  }

  /** Gives back the squares in the order they were reached. */
  #flood(): Int32Array {
    const n = GRID * GRID;
    const heap = new Heap();
    const seen = new Uint8Array(n);
    const order = new Int32Array(n);
    for (let i = 0; i < n; i++)
      if (this.sea(i)) {
        seen[i] = 1;
        this.filled[i] = this.height[i] ?? 0;
        heap.push(this.filled[i] ?? 0, i);
      }
    let count = 0;
    while (heap.size > 0) {
      const i = heap.pop() ?? -1;
      order[count++] = i;
      for (let k = 0; k < 8; k++) this.#reach(i, k, heap, seen);
    }
    return order.subarray(0, count);
  }

  /** From the last reached back to the sea. */
  #drain(order: Int32Array): void {
    for (const i of order) this.drained[i] = this.sea(i) ? 0 : 1;
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k] ?? 0;
      const to = this.down[i] ?? -1;
      if (to >= 0) this.drained[to] = (this.drained[to] ?? 0) + (this.drained[i] ?? 0);
    }
  }

  /** Every filled square joined to `start`. */
  #hollow(start: number, done: Uint8Array): number[] {
    const filled = (i: number): boolean => !this.sea(i) && (this.filled[i] ?? 0) - (this.height[i] ?? 0) > RISE * 50;
    const all = [start];
    done[start] = 1;
    for (let k = 0; k < all.length; k++) {
      const i = all[k] ?? 0;
      const x = i % GRID;
      for (const j of [x > 0 ? i - 1 : -1, x < GRID - 1 ? i + 1 : -1, i - GRID, i + GRID])
        if (j >= 0 && j < GRID * GRID && done[j] === 0 && filled(j)) {
          done[j] = 1;
          all.push(j);
        }
    }
    return all;
  }

  /** A deep one holds a lake at the level it spills at, a shallow one is raised to a plain. */
  #findLakes(): void {
    const done = new Uint8Array(GRID * GRID);
    for (let start = 0; start < GRID * GRID; start++) {
      if (done[start] === 1 || this.sea(start) || (this.filled[start] ?? 0) - (this.height[start] ?? 0) <= RISE * 50)
        continue;
      const cells = this.#hollow(start, done);
      const depth = Math.max(...cells.map((i) => (this.filled[i] ?? 0) - (this.height[i] ?? 0)));
      if (depth > LAKE_DEPTH && cells.length <= LAKE_MOST) {
        const n = this.lakes.length;
        for (const i of cells) this.lakeOf[i] = n;
        this.lakes.push(Math.max(...cells.map((i) => this.filled[i] ?? 0)));
      } else for (const i of cells) this.raised[i] = (this.filled[i] ?? 0) - (this.height[i] ?? 0);
    }
  }

  /** Where it lies in a shallow hollow: drawn straight between the squares' middles. */
  raise(x: number, y: number): number {
    const fx = x / CELL - 0.5;
    const fy = y / CELL - 0.5;
    const [i, j] = [Math.max(0, Math.min(GRID - 2, Math.floor(fx))), Math.max(0, Math.min(GRID - 2, Math.floor(fy)))];
    const [u, v] = [Math.max(0, Math.min(1, fx - i)), Math.max(0, Math.min(1, fy - j))];
    const r = this.raised;
    const at = j * GRID + i;
    const top = (r[at] ?? 0) * (1 - u) + (r[at + 1] ?? 0) * u;
    const low = (r[at + GRID] ?? 0) * (1 - u) + (r[at + GRID + 1] ?? 0) * u;
    return top * (1 - v) + low * v;
  }

  /**
   * Sorts every stretch into the squares within `VALLEY` of it, and its half width, so that a place
   * asks only its own square; and works out once what every stretch is asked for again and again:
   * where it starts, which way and how far it goes, and the least and the most of its half width.
   */
  #index(): void {
    const p = this.points;
    const n = p.x.length;
    const s = this.#stretch;
    s.ax = Float64Array.from(p.x);
    s.ay = Float64Array.from(p.y);
    for (const key of [
      "vx",
      "vy",
      "long2",
      "step",
      "half0",
      "dHalf",
      "halfLeast",
      "halfMost",
      "x0",
      "y0",
      "x1",
      "y1",
    ] as const)
      s[key] = new Float64Array(n);
    for (let k = 0; k + 1 < n; k++) this.#measure(k);
    this.#near = new NearLists(p, VALLEY, LOW_RIVER);
  }

  /** Its way and length, its half widths, and the box round its channel. */
  #measure(k: number): void {
    const p = this.points;
    const s = this.#stretch;
    const [ax, ay, bx, by] = [p.x[k] ?? 0, p.y[k] ?? 0, p.x[k + 1] ?? 0, p.y[k + 1] ?? 0];
    const [h0, h1] = [p.half[k] ?? 0, p.half[k + 1] ?? 0];
    const [vx, vy] = [bx - ax, by - ay];
    const most = Math.max(h0, h1);
    s.vx[k] = vx;
    s.vy[k] = vy;
    s.long2[k] = vx * vx + vy * vy || 1;
    s.step[k] = apart(vx, vy) || 1;
    s.half0[k] = h0;
    s.dHalf[k] = h1 - h0;
    s.halfLeast[k] = Math.min(h0, h1);
    s.halfMost[k] = most;
    [s.x0[k], s.y0[k], s.x1[k], s.y1[k]] = [
      Math.min(ax, bx) - most,
      Math.min(ay, by) - most,
      Math.max(ax, bx) + most,
      Math.max(ay, by) + most,
    ];
  }

  /**
   * The stretches that may lie within `VALLEY` of a place in a square (`sx`, `sy`): the square's
   * list, or none. A square's list holds every stretch whose channel's edge comes within `VALLEY` of
   * any place in it, in the order of the stretches.
   */
  near(sx: number, sy: number): Int32Array | undefined {
    if (sx < 0 || sy < 0 || sx >= GRID || sy >= GRID) return undefined;
    return this.#near?.of(sy * GRID + sx);
  }

  /**
   * The stretches that may be the nearest river of some tile of a box (`x0`, `y0`, `w` by `h`
   * tiles): every stretch of the lists of the squares the box lies in, in their order, but for those
   * that can be the nearest of no tile in it. A stretch is left out only where, by how far it is from
   * the box's middle, its channel's edge is further from every tile of the box than some stretch's
   * is from that tile, or further than `VALLEY`: each tile's nearest river, and which comes first where
   * two are as near, is the same among these as among all.
   */
  candidates(x0: number, y0: number, w: number, h: number): readonly number[] {
    const list = this.#inSquares(x0, y0, w, h);
    if (list.length === 0) return [];
    const [mx, my] = [x0 + (w - 1) / 2, y0 + (h - 1) / 2];
    // How far any tile of the box is from its middle.
    const r = apart((w - 1) / 2, (h - 1) / 2);
    const s = this.#stretch;
    if (this.#far.length < list.length) this.#far = new Float64Array(list.length * 2);
    const far = this.#far;
    // No tile's nearest channel edge is further than this: `VALLEY`, or the furthest some stretch's can be.
    let bound = VALLEY;
    for (let n = 0; n < list.length; n++) {
      const k = list[n] ?? 0;
      far[n] = this.#fromLine(k, mx, my);
      bound = Math.min(bound, (far[n] ?? 0) + r - (s.halfLeast[k] ?? 0));
    }
    // Sums of square roots are not exact: a hair's room, so that no stretch is left out by rounding.
    const kept: number[] = [];
    for (let n = 0; n < list.length; n++) {
      const k = list[n] ?? 0;
      if ((far[n] ?? 0) - r - (s.halfMost[k] ?? 0) <= bound + 1e-6) kept.push(k);
    }
    return kept;
  }

  /**
   * The stretches whose channels come within `most` tiles of some tile of a box (`x0`, `y0`, `w` by
   * `h` tiles), by the boxes round them: all that `across` may find there, looking no further than
   * `most`, in their order.
   */
  within(x0: number, y0: number, w: number, h: number, most: number): number[] {
    const s = this.#stretch;
    const list = this.#inSquares(x0, y0, w, h);
    const [x1, y1] = [x0 + w - 1, y0 + h - 1];
    const kept: number[] = [];
    for (let n = 0; n < list.length; n++) {
      const k = list[n] ?? 0;
      if (
        (s.x1[k] ?? 0) + most < x0 ||
        (s.x0[k] ?? 0) - most > x1 ||
        (s.y1[k] ?? 0) + most < y0 ||
        (s.y0[k] ?? 0) - most > y1
      )
        continue;
      kept.push(k);
    }
    return kept;
  }

  /**
   * Whether no river's channel comes within `margin` tiles of the stretch from `ax`, `ay` to `bx`,
   * `by` (by the channels' widest half widths), and no river near the sea's level runs within
   * `VALLEY` of it (whose valley may be carved below the sea): by the rivers' lines alone.
   */
  clearOf(ax: number, ay: number, bx: number, by: number, margin: number): boolean {
    const s = this.#stretch;
    const p = this.points;
    const line: Line = [ax, ay, bx, by];
    const [x0, y0] = [Math.floor(Math.min(ax, bx)), Math.floor(Math.min(ay, by))];
    const [w, h] = [Math.ceil(Math.max(ax, bx)) - x0 + 1, Math.ceil(Math.max(ay, by)) - y0 + 1];
    for (let j = Math.floor(y0 / CELL); j <= Math.floor((y0 + h - 1) / CELL); j++)
      for (let i = Math.floor(x0 / CELL); i <= Math.floor((x0 + w - 1) / CELL); i++)
        if (this.#near?.low[j * GRID + i] === 1) return false;
    for (const k of this.within(x0, y0, w, h, margin)) {
      const there: Line = [p.x[k] ?? 0, p.y[k] ?? 0, p.x[k + 1] ?? 0, p.y[k + 1] ?? 0];
      if (linesApart(line, there) < (s.halfMost[k] ?? 0) + margin) return false;
    }
    return true;
  }

  /**
   * Whether no river's channel comes within `margin` tiles of any tile of a box (`x0`, `y0`, `w` by
   * `h` tiles), by the boxes round the channels (so it may say no of a box a channel only passes
   * near, never yes of one it reaches), and no river near the sea's level runs within `VALLEY` of it
   * (whose valley may be carved below the sea): what `clearOf` says of a line, of a box.
   */
  clearOfBox(x0: number, y0: number, w: number, h: number, margin: number): boolean {
    for (let j = Math.floor(y0 / CELL); j <= Math.floor((y0 + h - 1) / CELL); j++)
      for (let i = Math.floor(x0 / CELL); i <= Math.floor((x0 + w - 1) / CELL); i++)
        if (this.#near?.low[j * GRID + i] === 1) return false;
    return this.within(x0, y0, w, h, margin).length === 0;
  }

  /** Whether any river's channel may come within `VALLEY` of a tile of a box (`x0`, `y0`, `w` by `h` tiles): whether any square it lies in has a list (`near`). Where none has, no tile of it has a river. */
  riverNear(x0: number, y0: number, w: number, h: number): boolean {
    for (let j = Math.floor(y0 / CELL); j <= Math.floor((y0 + h - 1) / CELL); j++)
      for (let i = Math.floor(x0 / CELL); i <= Math.floor((x0 + w - 1) / CELL); i++)
        if (this.near(i, j) !== undefined) return true;
    return false;
  }

  /** Each once, in their order. */
  #inSquares(x0: number, y0: number, w: number, h: number): ArrayLike<number> {
    const [i0, i1] = [Math.floor(x0 / CELL), Math.floor((x0 + w - 1) / CELL)];
    const [j0, j1] = [Math.floor(y0 / CELL), Math.floor((y0 + h - 1) / CELL)];
    if (i0 === i1 && j0 === j1) return this.near(i0, j0) ?? [];
    const all = new Set<number>();
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const k of this.near(i, j) ?? []) all.add(k);
    return [...all].toSorted((a, b) => a - b);
  }

  /** Whether any square a lake lies in is near enough to a box of tiles (`x0`, `y0` up to but not `x1`, `y1`) for a tile of it to lie in or beside the lake. */
  lakeNear(x0: number, y0: number, x1: number, y1: number): boolean {
    const [i0, i1] = [Math.floor(x0 / CELL - 0.5), Math.floor((x1 - 1) / CELL - 0.5) + 1];
    const [j0, j1] = [Math.floor(y0 / CELL - 0.5), Math.floor((y1 - 1) / CELL - 0.5) + 1];
    for (let j = Math.max(0, j0); j <= Math.min(GRID - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(GRID - 1, i1); i++)
        if ((this.lakeOf[j * GRID + i] ?? -1) >= 0) return true;
    return false;
  }

  /** Whether any square the land is raised in (a shallow hollow made a plain, `raise`) is near enough to a box of tiles (`x0`, `y0` up to but not `x1`, `y1`) for a tile of it to be raised: the squares `raise` draws between, as `lakeNear` reads a lake's. */
  raisedNear(x0: number, y0: number, x1: number, y1: number): boolean {
    const [i0, i1] = [Math.floor(x0 / CELL - 0.5), Math.floor((x1 - 1) / CELL - 0.5) + 1];
    const [j0, j1] = [Math.floor(y0 / CELL - 0.5), Math.floor((y1 - 1) / CELL - 0.5) + 1];
    for (let j = Math.max(0, j0); j <= Math.min(GRID - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(GRID - 1, i1); i++)
        if ((this.raised[j * GRID + i] ?? 0) !== 0) return true;
    return false;
  }

  /**
   * Whether the channel of a river where it runs deep (a stretch not shallow at either end) comes
   * within `margin` tiles of the line from `ax`, `ay` to `bx`, `by`, a line no longer than `VALLEY`
   * less the margin: every such stretch is in the list of the square its end is in.
   */
  deepNear(ax: number, ay: number, bx: number, by: number, margin: number): boolean {
    const p = this.points;
    const line: Line = [ax, ay, bx, by];
    for (const k of this.near(Math.floor(bx / CELL), Math.floor(by / CELL)) ?? []) {
      if (p.shallow[k] === 1 && p.shallow[k + 1] === 1) continue;
      const half = Math.max(p.half[k] ?? 0, p.half[k + 1] ?? 0);
      const stretch: Line = [p.x[k] ?? 0, p.y[k] ?? 0, p.x[k + 1] ?? 0, p.y[k + 1] ?? 0];
      if (linesApart(line, stretch) < half + margin) return true;
    }
    return false;
  }

  /** 0 to 1. */
  #along = 0;
  /** `candidates`. */
  #far = new Float64Array(256);

  /** Tiles. */
  #fromLine(k: number, x: number, y: number): number {
    const s = this.#stretch;
    const [ax, ay, vx, vy] = [s.ax[k] ?? 0, s.ay[k] ?? 0, s.vx[k] ?? 0, s.vy[k] ?? 0];
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (s.long2[k] ?? 1)));
    this.#along = t;
    return apart(x - ax - vx * t, y - ay - vy * t);
  }

  /** Tiles (below 0 inside it). */
  edgeFrom(k: number, x: number, y: number): number {
    const d = this.#fromLine(k, x, y);
    const s = this.#stretch;
    return d - ((s.half0[k] ?? 0) + (s.dHalf[k] ?? 0) * this.#along);
  }

  /** Puts in `out` what a place (`x`, `y`) knows of stretch `k`, whose channel's edge it is `u` from, at `t` along it. */
  #tell(k: number, x: number, y: number, u: number, t: number, out: Near): void {
    const p = this.points;
    const s = this.#stretch;
    const step = s.step[k] ?? 1;
    const [vx, vy] = [s.vx[k] ?? 0, s.vy[k] ?? 0];
    out.found = true;
    out.u = u;
    out.half = (s.half0[k] ?? 0) + (s.dHalf[k] ?? 0) * t;
    out.level = (p.level[k] ?? 0) + ((p.level[k + 1] ?? 0) - (p.level[k] ?? 0)) * t;
    out.shallow = (t < 0.5 ? p.shallow[k] : p.shallow[k + 1]) === 1;
    out.dx = vx / step;
    out.dy = vy / step;
    const [ox, oy] = [x - (s.ax[k] ?? 0) - vx * t, y - (s.ay[k] ?? 0) - vy * t];
    const off = apart(ox, oy);
    // On the middle line itself: across the way the water runs.
    [out.nx, out.ny] = off > 0 ? [ox / off, oy / off] : [-out.dy, out.dx];
  }

  /**
   * The river nearest a place (`x`, `y` in tiles) among `stretches`, into `out`: the one whose
   * channel's edge is nearest (the first of them, where two are as near). Gives back whether one is
   * within `VALLEY`.
   */
  nearest(x: number, y: number, stretches: Int32Array | readonly number[], out: Near): boolean {
    let best = VALLEY;
    let which = -1;
    let along = 0;
    for (let n = 0; n < stretches.length; n++) {
      const k = stretches[n] ?? 0;
      const u = this.edgeFrom(k, x, y);
      if (u >= best) continue;
      best = u;
      which = k;
      along = this.#along;
    }
    out.found = false;
    if (which >= 0) this.#tell(which, x, y, best, along, out);
    return out.found;
  }

  /**
   * How far a place is from the edge of the nearest channel among `stretches` that lies on its other
   * side from the channel it lies the way `nx`, `ny` from (a unit step out from that channel's middle
   * line), in tiles (below 0 inside it); `most` where none is nearer. A stretch counts as further by
   * up to 30 tiles the more nearly it lies the same way, so that the answer never jumps from a tile to
   * the next. So where a place is between two waters, as between two rivers that meet or the arms of
   * one at a bend, how far the other is.
   */
  across(
    x: number,
    y: number,
    stretches: Int32Array | readonly number[],
    nx: number,
    ny: number,
    most: number,
  ): number {
    let best = most;
    for (let n = 0; n < stretches.length; n++) {
      const k = stretches[n] ?? 0;
      if (!this.#boxWithin(k, x, y, best)) continue;
      const d = this.#fromLine(k, x, y);
      const u = this.#acrossFrom(k, x, y, d, nx, ny);
      if (u < best) best = u;
    }
    return best;
  }

  /** A stretch further off is never nearer than `most`. */
  #boxWithin(k: number, x: number, y: number, most: number): boolean {
    const s = this.#stretch;
    return (
      x >= (s.x0[k] ?? 0) - most &&
      x <= (s.x1[k] ?? 0) + most &&
      y >= (s.y0[k] ?? 0) - most &&
      y <= (s.y1[k] ?? 0) + most
    );
  }

  /**
   * How far a place is from stretch `k`'s channel's edge as `across` counts it, `d` tiles from its
   * middle line as `#fromLine` just found: further the more nearly the place lies from it the way `nx`,
   * `ny` (on its middle line, the same way).
   */
  #acrossFrom(k: number, x: number, y: number, d: number, nx: number, ny: number): number {
    const s = this.#stretch;
    const t = this.#along;
    const u = d - ((s.half0[k] ?? 0) + (s.dHalf[k] ?? 0) * t);
    const [ox, oy] = [x - (s.ax[k] ?? 0) - (s.vx[k] ?? 0) * t, y - (s.ay[k] ?? 0) - (s.vy[k] ?? 0) * t];
    const same = d > 0 ? (ox * nx + oy * ny) / d : 1;
    return u + Math.max(0, same + 0.5) * 20;
  }

  /** By the squares round it (the one `lake` gives the level of), or -1 for none. */
  lakeAt(x: number, y: number): number {
    const [fx, fy] = [x / CELL - 0.5, y / CELL - 0.5];
    const [i0, j0] = [Math.floor(fx), Math.floor(fy)];
    return this.#lakeRound(i0, j0, fx - i0, fy - j0)[0];
  }

  /** By the squares round it, into `out`: its level NaN where there is none. */
  lake(x: number, y: number, out: LakeNear): LakeNear {
    const fx = x / CELL - 0.5;
    const fy = y / CELL - 0.5;
    const [i0, j0] = [Math.floor(fx), Math.floor(fy)];
    const [u, v] = [fx - i0, fy - j0];
    const [best, weight, mask] = this.#lakeRound(i0, j0, u, v);
    [out.level, out.inside, out.gx, out.gy] = [best >= 0 ? (this.lakes[best] ?? 0) : Number.NaN, weight, 0, 0];
    // How the lake's share of the squares changes a tile east and a tile south, by the squares it is of.
    for (let k = 0; k < 4; k++) {
      if ((mask & (1 << k)) === 0) continue;
      out.gx += (((k & 1) === 1 ? 1 : -1) * (k >> 1 === 1 ? v : 1 - v)) / CELL;
      out.gy += ((k >> 1 === 1 ? 1 : -1) * ((k & 1) === 1 ? u : 1 - u)) / CELL;
    }
    return out;
  }

  /**
   * Of the four squares round a place (`i0`, `j0` and the next each way, the place `u`, `v` between
   * them), the lake with the most of the place (-1 for none), its share, and which of the four are its
   * (a bit each). Two lakes meeting round one place: the one with more of the place's squares.
   */
  #lakeRound(i0: number, j0: number, u: number, v: number): [number, number, number] {
    let [best, weight, mask] = [-1, 0, 0];
    for (let k = 0; k < 4; k++) {
      const n = this.#lakeAt(i0 + (k & 1), j0 + (k >> 1));
      if (n < 0) continue;
      const w = ((k & 1) === 1 ? u : 1 - u) * (k >> 1 === 1 ? v : 1 - v);
      if (best !== n && best >= 0 && w <= weight) continue;
      if (best !== n) [best, weight, mask] = [n, 0, 0];
      weight += w;
      mask |= 1 << k;
    }
    return [best, weight, mask];
  }

  /** -1 for none (or off the grid). */
  #lakeAt(i: number, j: number): number {
    return i < 0 || j < 0 || i >= GRID || j >= GRID ? -1 : (this.lakeOf[j * GRID + i] ?? -1);
  }
}
