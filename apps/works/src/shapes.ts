/**
 * Each plot of a land as the page draws it. A plot is any set of tiles in one piece (`land.ts` in the
 * rules), so whatever is drawn over a plot's ground or along its edge goes by its tiles. Its box
 * (`Plotted.x`, `y`, `w`, `h`) is kept for what a box is for: framing the camera, culling, a first guess.
 *
 * Worked out once for a land, the first time it is asked, and kept with it: a land never changes. For
 * each plot, in tiles: its tiles, reading across and down; the same tiles as rectangles that do not
 * overlap (`rects`, the first holding its first tile); its outline as straight runs and the corners
 * between them; and, asked for apart since it costs more, the point furthest in from its edge
 * (`innerPoints`), where a word or a price about it goes.
 * On a land of rectangles each plot is one rectangle, four runs and four corners, and its inner point
 * is its box's middle, so the guild land is drawn exactly as when the page took plots for boxes.
 */
import type { Land } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { atOnce } from "./steps.ts";

/** A box of whole tiles: its north-west tile and its size. */
export interface TileBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * A straight stretch of edge between tiles: from the point between tiles (`x`, `y`), `len` tile edges
 * east (`across`) or south. `inside` is the side its plot is on: 1 for south of a stretch across or east
 * of one down, -1 for the other.
 */
export interface Stretch {
  readonly x: number;
  readonly y: number;
  readonly len: number;
  readonly across: boolean;
  readonly inside: 1 | -1;
}

/**
 * A run of a plot's outline, from corner to corner. `in0` and `in1` say whether its first and last end is
 * an inner corner, where the outline turns into the plot (three of the four tiles round it are the plot's).
 */
export interface Run extends Stretch {
  readonly in0: boolean;
  readonly in1: boolean;
}

/**
 * A corner of a plot's outline, at the point between tiles (`x`, `y`): the quarter round it (`dx`, `dy`,
 * 1 for east and south) of the plot's one tile there, or for an inner corner (`inner`) of the one tile
 * that is not the plot's.
 */
export interface Corner {
  readonly x: number;
  readonly y: number;
  readonly dx: 1 | -1;
  readonly dy: 1 | -1;
  readonly inner: boolean;
}

export interface Shape {
  /** Its tiles (`y * w + x`), reading across and down. */
  readonly tiles: readonly number[];
  /** Its tiles as rectangles that do not overlap, in the order their first rows come: the first holds its first tile. */
  readonly rects: readonly TileBox[];
  /** Its outline: the runs across, north to south, then the runs down, west to east. */
  readonly runs: readonly Run[];
  /** Its corners, reading across and down. */
  readonly corners: readonly Corner[];
}

/** The shape of no plot, for a number a land has no plot of. */
export const NO_SHAPE: Shape = { tiles: [], rects: [], runs: [], corners: [] };

/** What is worked out of a land, made the first time it is asked and kept with the land. */
function once<T>(make: (land: Land) => T): (land: Land) => T {
  const kept = new WeakMap<Land, { readonly made: T }>();
  return (land) => {
    const had = kept.get(land);
    if (had) return had.made;
    const made = make(land);
    kept.set(land, { made });
    return made;
  };
}

const outlines = once<Shape[]>(() => []);

/** One plot at a time as a neighbour comes into view. A caller that needs them all now can
 * finish the same list. A suspended caller resumes at the first plot still missing. */
export function* shapeSteps(land: Land): Generator<void, readonly Shape[]> {
  const ready = outlines(land);
  while (ready.length < land.plots.length) {
    ready.push(shapeOf(land, ready.length));
    yield;
  }
  return ready;
}

/** The shape of every plot of a land, by its place in the land's list. */
export function shapes(land: Land): readonly Shape[] {
  const ready = outlines(land);
  return ready.length === land.plots.length ? ready : atOnce(shapeSteps(land));
}

/**
 * The point of each plot of a land furthest in from its edge, in tiles: where a word or a price about it
 * goes. A tile's middle, or the middle of the plot's tiles furthest in where that lies on one of them.
 */
export const innerPoints: (land: Land) => readonly Pt[] = once((land) => {
  const depth = depthOf(land);
  return shapes(land).map((s) => innerOf(s.tiles, land.w, depth));
});

/** For each plot of a land, the plots that share an edge or only a corner of a tile with it, in their order on the land. */
export const meets: (land: Land) => readonly (readonly number[])[] = once(meetsOf);

/** Whether a tile of a land is on the plot numbered `n`. */
const onPlot =
  (land: Land, n: number) =>
  (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < land.w && y < land.h && land.plot[y * land.w + x] === n;

function shapeOf(land: Land, n: number): Shape {
  const box = land.plots[n] ?? { x: 0, y: 0, w: 0, h: 0 };
  const on = onPlot(land, n);
  const tiles: number[] = [];
  for (let y = box.y; y < box.y + box.h; y++)
    for (let x = box.x; x < box.x + box.w; x++) if (on(x, y)) tiles.push(y * land.w + x);
  return {
    tiles,
    rects: rectsOf(tiles, land.w),
    runs: runsOf(box, on),
    corners: cornersOf(box, on),
  };
}

/** Tiles read across and down as rectangles: each row's runs of tiles, a run under one just like it making that one a row deeper. */
function rectsOf(tiles: readonly number[], w: number): TileBox[] {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let k = 0; k < tiles.length;) {
    const first = tiles[k] ?? 0;
    const y = Math.floor(first / w);
    const x = first - y * w;
    let n = 1;
    while (tiles[k + n] === first + n && Math.floor((first + n) / w) === y) n++;
    const above = out.find((r) => r.x === x && r.w === n && r.y + r.h === y);
    if (above) above.h++;
    else out.push({ x, y, w: n, h: 1 });
    k += n;
  }
  return out;
}

/** Which side of an edge the plot is on, from whether the tile before it (north or west) and after it are the plot's: 0 for no edge of it. */
const sideOf = (before: boolean, after: boolean): 0 | 1 | -1 => (before === after ? 0 : after ? 1 : -1);

/** The four tiles round a point between tiles, a bit each: north-west 1, north-east 2, south-west 4, south-east 8. */
const quarters = (on: (x: number, y: number) => boolean, x: number, y: number): number =>
  (on(x - 1, y - 1) ? 1 : 0) | (on(x, y - 1) ? 2 : 0) | (on(x - 1, y) ? 4 : 0) | (on(x, y) ? 8 : 0);
/** Of the four tiles round a point, how many are set. */
const count = (q: number): number => (q & 1) + ((q >> 1) & 1) + ((q >> 2) & 1) + ((q >> 3) & 1);

/** A plot's outline as runs: across, along each line between rows of tiles in its box, then down, along each between columns. */
function runsOf(box: TileBox, on: (x: number, y: number) => boolean): Run[] {
  const out: Run[] = [];
  const inner = (x: number, y: number): boolean => count(quarters(on, x, y)) === 3;
  const line = (across: boolean, a: number, b0: number, b1: number): void => {
    let [from, side] = [b0, 0];
    for (let b = b0; b <= b1; b++) {
      const [x, y] = across ? [b, a] : [a, b];
      const s = b === b1 ? 0 : across ? sideOf(on(x, y - 1), on(x, y)) : sideOf(on(x - 1, y), on(x, y));
      if (s === side) continue;
      if (side !== 0) {
        const [x0, y0] = across ? [from, a] : [a, from];
        out.push({
          x: x0,
          y: y0,
          len: b - from,
          across,
          inside: side === 1 ? 1 : -1,
          in0: inner(x0, y0),
          in1: inner(x, y),
        });
      }
      [from, side] = [b, s];
    }
  };
  for (let y = box.y; y <= box.y + box.h; y++) line(true, y, box.x, box.x + box.w);
  for (let x = box.x; x <= box.x + box.w; x++) line(false, x, box.y, box.y + box.h);
  return out;
}

/** The quarters, by bit (`quarters`), as ways east and south. */
const QUARTER: readonly (readonly [1 | -1, 1 | -1])[] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** A plot's corners: where one of the four tiles round a point is the plot's, or two that meet only there, an outer corner of each; where three are, an inner one. */
function cornersOf(box: TileBox, on: (x: number, y: number) => boolean): Corner[] {
  const out: Corner[] = [];
  for (let y = box.y; y <= box.y + box.h; y++)
    for (let x = box.x; x <= box.x + box.w; x++) {
      const q = quarters(on, x, y);
      const n = count(q);
      if (n === 2 && q !== 9 && q !== 6) continue;
      if (n === 0 || n === 4) continue;
      QUARTER.forEach(([dx, dy], b) => {
        const set = ((q >> b) & 1) === 1;
        if (n === 3 ? !set : set) out.push({ x, y, dx, dy, inner: n === 3 });
      });
    }
  return out;
}

/** Steps to the eight tiles round one, and what each costs: 3 to a side, 4 to a corner, near enough to the length of each. */
const AROUND: readonly (readonly [number, number, number])[] = [
  [-1, -1, 4],
  [0, -1, 3],
  [1, -1, 4],
  [-1, 0, 3],
  [1, 0, 3],
  [-1, 1, 4],
  [0, 1, 3],
  [1, 1, 4],
];

/**
 * How far in each tile of a land is from the edge of its plot, in thirds of a tile: the shortest way
 * over its plot's own tiles to a tile not on it (or off the land). Swept down and back up until nothing changes.
 */
function depthOf(land: Land): Int32Array {
  const { w, h, plot } = land;
  const d = new Int32Array(w * h).fill(1e9);
  // Each step as how far along the arrays it is, and whether it leaves the land from a tile at (`x`, `y`).
  const steps = AROUND.map(([dx, dy, c]) => ({ dx, dy, c, by: dy * w + dx }));
  const off = (x: number, y: number, s: { dx: number; dy: number }): boolean =>
    x + s.dx < 0 || y + s.dy < 0 || x + s.dx >= w || y + s.dy >= h;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      for (const s of steps) if (s.c < (d[i] ?? 0) && (off(x, y, s) || plot[i + s.by] !== plot[i])) d[i] = s.c;
  // Each sweep takes from the steps already swept past (the first four going down, the last four going up).
  const sweep = (down: boolean): boolean => {
    let changed = false;
    const [from, to] = down ? [0, 4] : [4, 8];
    for (let k = 0; k < w * h; k++) {
      const i = down ? k : w * h - 1 - k;
      const x = i % w;
      const y = (i - x) / w;
      for (let n = from; n < to; n++) {
        const s = steps[n];
        if (!s || off(x, y, s) || plot[i + s.by] !== plot[i]) continue;
        const via = (d[i + s.by] ?? 0) + s.c;
        if (via < (d[i] ?? 0)) {
          d[i] = via;
          changed = true;
        }
      }
    }
    return changed;
  };
  // Down, then up; again while the way up changed anything (a plot that bends back on itself may want more).
  do sweep(true);
  while (sweep(false));
  return d;
}

/**
 * The point of a plot furthest in from its edge: the middle of its tiles furthest in, where that lies
 * on one of them; else the middle of the one of them nearest it (the first of those as near).
 */
function innerOf(tiles: readonly number[], w: number, depth: Int32Array): Pt {
  const most = Math.max(...tiles.map((i) => depth[i] ?? 0));
  const deepest = tiles.filter((i) => depth[i] === most);
  const middle = (i: number): Pt => ({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 });
  // Summed first and then divided, so that the middle of a rectangle's tiles is exact.
  const sum = deepest.map(middle).reduce((a, p) => ({ x: a.x + p.x, y: a.y + p.y }), { x: 0, y: 0 });
  const mid = { x: sum.x / deepest.length, y: sum.y / deepest.length };
  if (deepest.includes(Math.floor(mid.y) * w + Math.floor(mid.x))) return mid;
  const far = (i: number): number => (middle(i).x - mid.x) ** 2 + (middle(i).y - mid.y) ** 2;
  return middle(deepest.reduce((a, i) => (far(i) < far(a) ? i : a)));
}

/** For each plot, the plots that share an edge or a corner of a tile with it. */
function meetsOf(land: Land): number[][] {
  const { w, h, plot } = land;
  const out: Set<number>[] = land.plots.map(() => new Set());
  const meet = (a: number, x: number, y: number): void => {
    const b = x >= 0 && x < w && y < h ? (plot[y * w + x] ?? a) : a;
    if (a === b || !land.plots[a] || !land.plots[b]) return;
    out[a]?.add(b);
    out[b]?.add(a);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = plot[y * w + x] ?? 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ] as const)
        meet(a, x + dx, y + dy);
    }
  return out.map((s) => [...s].toSorted((a, b) => a - b));
}

/**
 * The border plot `a` shares with plot `b`, as straight stretches (`inside` is the side `a` is on): the
 * stretches across, north to south and west to east, then those down, west to east and north to south.
 */
export function sharedEdges(land: Land, a: number, b: number): Stretch[] {
  const { w } = land;
  const on = onPlot(land, b);
  const across = new Map<string, number[]>();
  const down = new Map<string, number[]>();
  for (const i of shapes(land)[a]?.tiles ?? []) {
    const [x, y] = [i % w, Math.floor(i / w)];
    if (on(x, y - 1)) addEdge(across, y, 1, x);
    if (on(x, y + 1)) addEdge(across, y + 1, -1, x);
    if (on(x - 1, y)) addEdge(down, x, 1, y);
    if (on(x + 1, y)) addEdge(down, x + 1, -1, y);
  }
  const out: Stretch[] = [];
  for (const [isAcross, m] of [
    [true, across],
    [false, down],
  ] as const)
    for (const [line, inside, at] of linesOf(m))
      for (let k = 0; k < at.length;) {
        const from = at[k] ?? 0;
        let len = 1;
        while (at[k + len] === from + len) len++;
        const [x, y] = isAcross ? [from, line] : [line, from];
        out.push({ x, y, len, across: isAcross, inside: inside === 1 ? 1 : -1 });
        k += len;
      }
  return out;
}

/** Notes an edge between tiles at `at` along the line `line`, its plot on side `inside`. */
function addEdge(m: Map<string, number[]>, line: number, inside: number, at: number): void {
  const key = `${line},${inside}`;
  const had = m.get(key);
  if (had) had.push(at);
  else m.set(key, [at]);
}

/** The edges noted by line and side, each line's in order along it, the lines in order and then by where they begin. */
function linesOf(m: Map<string, number[]>): [number, number, number[]][] {
  const lines = [...m].map(([k, at]): [number, number, number[]] => {
    const [line = 0, inside = 0] = k.split(",").map(Number);
    return [line, inside, at.toSorted((p, q) => p - q)];
  });
  return lines.toSorted((p, q) => p[0] - q[0] || (p[2][0] ?? 0) - (q[2][0] ?? 0));
}

/**
 * Whether a plot's box reaches into a picture `W` by `H`, at `px` pixels to a tile with the land's
 * corner at (`dx`, `dy`): what is drawn over a plot or along its edge is culled by its box.
 */
export function boxSeen(b: TileBox, px: number, dx: number, dy: number, W: number, H: number): boolean {
  const [x, y] = [dx + b.x * px, dy + b.y * px];
  return !(x > W || y > H || x + b.w * px < 0 || y + b.h * px < 0);
}

/**
 * The strip along a stretch of edge just inside its plot, `thick` pixels deep, on a picture laid at
 * (`dx`, `dy`) with `px` pixels to a tile: its ends pushed out by `end0` and `end1` pixels (in where negative).
 */
export function stripOf(
  s: Stretch,
  px: number,
  dx: number,
  dy: number,
  thick: number,
  end0: number,
  end1: number,
): { x: number; y: number; w: number; h: number } {
  const [x, y] = [dx + s.x * px, dy + s.y * px];
  const len = s.len * px + end0 + end1;
  const side = s.inside > 0 ? 0 : -thick;
  return s.across ? { x: x - end0, y: y + side, w: len, h: thick } : { x: x + side, y: y - end0, w: thick, h: len };
}
