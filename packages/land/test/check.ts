import { CLEAR } from "../src/clearance.ts";
/**
 * How sound the land is: the faults it promises never to have, looked for and counted, for the tests.
 * Nothing here is used while the game
 * runs.
 */
import type { Land } from "../src/land.ts";
import { MORE } from "../src/land.ts";
import { crosses, type Line, linesApart } from "../src/lines.ts";
import { apart } from "../src/noise.ts";
import { noRiver } from "../src/waters.ts";

/** So stretches near another are found. */
const SIDE = 64;

/** Each said as where it is; and how many tiles of river were walked. */
export interface RiverFaults {
  walked: number;
  /** Two stretches crossing, each strictly between the other's ends. */
  readonly crossings: string[];
  /** Two channels touching, where their reaches do not join or are far apart along one reach (two that join may touch as they come to it). */
  readonly touching: string[];
  /** A place further down a river whose water is higher than the place before it, or a tile whose bed, under the river's own channel, is higher than before. */
  readonly rises: string[];
  readonly dry: string[];
  /** A reach that ends neither where another goes on nor in a lake's or the sea's own water, or that leaves a lake (starts in a lake's square) from outside its water. */
  readonly mouths: string[];
}

/** A region's river stretches, each with its reach, how far along its reach it starts, and the squares near it. */
class Stretches {
  readonly reachOf: Int32Array;
  readonly along: Float64Array;
  readonly #land: Land;
  readonly #cells = new Map<number, number[]>();

  constructor(land: Land) {
    this.#land = land;
    const { points: p, reaches } = land.waters;
    this.reachOf = new Int32Array(p.x.length);
    this.along = new Float64Array(p.x.length);
    reaches.forEach((r, n) => {
      for (let k = r.first; k < r.end; k++) {
        this.reachOf[k] = n;
        if (k > r.first)
          this.along[k] =
            (this.along[k - 1] ?? 0) + apart((p.x[k] ?? 0) - (p.x[k - 1] ?? 0), (p.y[k] ?? 0) - (p.y[k - 1] ?? 0));
      }
      for (let k = r.first; k + 1 < r.end; k++)
        for (const cell of this.cells(this.line(k), 0)) {
          const list = this.#cells.get(cell);
          if (list === undefined) this.#cells.set(cell, [k]);
          else list.push(k);
        }
    });
  }

  line(k: number): Line {
    const p = this.#land.waters.points;
    return [p.x[k] ?? 0, p.y[k] ?? 0, p.x[k + 1] ?? 0, p.y[k + 1] ?? 0];
  }

  half(k: number): number {
    const p = this.#land.waters.points;
    return Math.max(p.half[k] ?? 0, p.half[k + 1] ?? 0);
  }

  cells(line: Line, reach: number): number[] {
    const [i0, i1] = [
      Math.floor((Math.min(line[0], line[2]) - reach) / SIDE),
      Math.floor((Math.max(line[0], line[2]) + reach) / SIDE),
    ];
    const [j0, j1] = [
      Math.floor((Math.min(line[1], line[3]) - reach) / SIDE),
      Math.floor((Math.max(line[1], line[3]) + reach) / SIDE),
    ];
    const out: number[] = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push(j * 4096 + i);
    return out;
  }

  /** The stretches after `k` that pass within `reach` tiles of its squares. */
  near(k: number, reach: number): Set<number> {
    const found = new Set<number>();
    for (const cell of this.cells(this.line(k), reach))
      for (const j of this.#cells.get(cell) ?? []) if (j > k) found.add(j);
    return found;
  }

  /** How far along its reach a place is, where it is nearest the `k`th stretch's middle line. */
  alongAt(k: number, x: number, y: number): number {
    const [ax, ay, bx, by] = this.line(k);
    const [vx, vy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
    return (this.along[k] ?? 0) + t * apart(vx, vy);
  }

  /** Where the reaches two stretches are of meet, an end of the one being an end of the other; null where they do not. */
  meeting(k: number, j: number): readonly [number, number] | null {
    const { points: p, reaches } = this.#land.waters;
    const [a, b] = [reaches[this.reachOf[k] ?? 0], reaches[this.reachOf[j] ?? 0]];
    if (a === undefined || b === undefined) return null;
    for (const m of [a.first, a.end - 1])
      for (const n of [b.first, b.end - 1])
        if (p.x[m] === p.x[n] && p.y[m] === p.y[n]) return [p.x[m] ?? 0, p.y[m] ?? 0];
    return null;
  }
}

/** Two stretches' fault, if they have one: crossing, or channels touching where their reaches do not join (or, of one reach, far apart along it). */
function pairFault(s: Stretches, k: number, j: number): "crossing" | "touching" | null {
  const [a, b] = [s.line(k), s.line(j)];
  const same = s.reachOf[k] === s.reachOf[j];
  if (same && j <= k + 1) return null;
  if (crosses(a, b)) return "crossing";
  const room = s.half(k) + s.half(j);
  // Of one reach, only where the two are far apart along it: a bend's two sides are near each other.
  if (same)
    return linesApart(a, b) < room && (s.along[j] ?? 0) - (s.along[k + 1] ?? 0) > 2 * (room + CLEAR) + 8
      ? "touching"
      : null;
  return s.meeting(k, j) === null && linesApart(a, b) < room ? "touching" : null;
}

/** A place on a river's middle line, and the tile it is on. */
type OnLine = readonly [x: number, y: number, tx: number, ty: number];

/** `first` up to but not `end`, in tiles. */
function lengthOf(p: Land["waters"]["points"], first: number, end: number): number {
  let total = 0;
  for (let k = first; k + 1 < end; k++)
    total += apart((p.x[k + 1] ?? 0) - (p.x[k] ?? 0), (p.y[k + 1] ?? 0) - (p.y[k] ?? 0));
  return total;
}

/**
 * The places along a reach half a tile apart, each with its tile, the first on each tile only (a
 * middle line running along a tile's edge goes back and forth between two, but a tile has one place
 * along its river): all of it, or with `ends` only so many tiles from either end.
 */
function course(land: Land, first: number, end: number, ends: number | undefined): OnLine[] {
  const p = land.waters.points;
  const out: OnLine[] = [];
  const seen = new Set<number>();
  const total = lengthOf(p, first, end);
  const keep = (s: number): boolean => ends === undefined || s <= ends || s >= total - ends;
  let along = 0;
  for (let k = first; k + 1 < end; k++) {
    const [ax, ay, bx, by] = [p.x[k] ?? 0, p.y[k] ?? 0, p.x[k + 1] ?? 0, p.y[k + 1] ?? 0];
    const long = apart(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(long * 2));
    for (let n = 0; n < steps; n++) {
      if (!keep(along + (long * n) / steps)) continue;
      const [x, y] = [ax + ((bx - ax) * n) / steps, ay + ((by - ay) * n) / steps];
      const [tx, ty] = [Math.round(x), Math.round(y)];
      if (seen.has(ty * 65536 + tx)) continue;
      seen.add(ty * 65536 + tx);
      out.push([x, y, tx, ty]);
    }
    along += long;
  }
  return out;
}

/** As the land finds it (the first, where two are as near). */
function nearestAt(waters: Land["waters"], x: number, y: number): number {
  let [best, which] = [Number.POSITIVE_INFINITY, -1];
  for (const k of waters.near(Math.floor(x / 256), Math.floor(y / 256)) ?? []) {
    const u = waters.edgeFrom(k, x, y);
    if (u < best) [best, which] = [u, k];
  }
  return which;
}

/** Whether a lake's or the sea's own water is within `reach` tiles of a tile, by way of water. */
function stillNear(land: Land, x0: number, y0: number, reach: number): boolean {
  const side = reach * 2 + 1;
  const seen = new Uint8Array(side * side);
  const todo = [reach * side + reach];
  seen[reach * side + reach] = 1;
  const one = { ground: 0, more: new Uint8Array(MORE.bytes) };
  for (let n = 0; n < todo.length; n++) {
    const at = todo[n] ?? 0;
    const [lx, ly] = [at % side, Math.floor(at / side)];
    land.read(x0 + lx - reach, y0 + ly - reach, one);
    if (one.ground !== land.parts.water && one.ground !== land.parts.shallows) continue;
    if (((one.more[MORE.kind] ?? 0) & MORE.water.river) === 0) return true;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const [nx, ny] = [lx + dx, ly + dy];
      if (nx < 0 || ny < 0 || nx >= side || ny >= side || seen[ny * side + nx] === 1) continue;
      seen[ny * side + nx] = 1;
      todo.push(ny * side + nx);
    }
  }
  return false;
}

/**
 * Walks down the `n`th reach tile by tile (all of it, or with `ends` the tiles that far from either
 * end), putting in `found` each tile on its middle line that is not water, and each place where its
 * water stands higher than before (read on the middle line) or, under its own channel, its bed lies
 * higher than before (the tile's height as drawn). A tile's bed is its river's at the tile's own place
 * along it, where the tile is nearest the channel: going down by those places it never rises (at a
 * tight bend the middle line can reach a tile nearer the stretch above after one nearer the stretch
 * below).
 */
function walkDown(land: Land, s: Stretches, n: number, ends: number | undefined, found: RiverFaults): void {
  const { waters } = land;
  const reach = waters.reaches[n];
  if (reach === undefined) return;
  const one = { ground: 0, more: new Uint8Array(MORE.bytes) };
  const near = noRiver();
  const beds: (readonly [along: number, height: number, at: string])[] = [];
  let level = Number.POSITIVE_INFINITY;
  for (const [x, y, tx, ty] of course(land, reach.first, reach.end, ends)) {
    land.read(tx, ty, one);
    const wet = one.ground === land.parts.water || one.ground === land.parts.shallows;
    found.walked++;
    if (!wet) found.dry.push(`${tx},${ty}`);
    if (!wet || ((one.more[MORE.kind] ?? 0) & MORE.water.river) === 0) continue;
    waters.nearest(x, y, waters.near(Math.floor(x / 256), Math.floor(y / 256)) ?? [], near);
    if (near.level > level) found.rises.push(`${tx},${ty}`);
    level = Math.min(level, near.level);
    // The bed is this river's where its own channel is nearest; where it meets another, the other's.
    const k = nearestAt(waters, tx, ty);
    if (s.reachOf[k] !== n) continue;
    const height = ((one.more[MORE.height] ?? 0) << 8) | (one.more[MORE.height + 1] ?? 0);
    beds.push([s.alongAt(k, tx, ty), height, `${tx},${ty}`]);
  }
  let bed = Number.POSITIVE_INFINITY;
  for (const [, height, at] of beds.toSorted((a, b) => a[0] - b[0])) {
    if (height > bed) found.rises.push(at);
    bed = Math.min(bed, height);
  }
}

/**
 * The faults of a land's rivers, read as drawn: its lines (crossing, touching) and its tiles,
 * walked down each reach (all of each, or with `ends` the tiles that far from either end: where
 * reaches join and end). The water's level is read on the river's middle line, its bed as the
 * tile's height is drawn; a mouth must have a lake's or the sea's own water within reach of it by way
 * of water. Read the land without what is laid over it (a `Land` with nothing laid).
 */
export function checkRivers(land: Land, options: { readonly ends?: number } = {}): RiverFaults {
  const found: RiverFaults = { walked: 0, crossings: [], touching: [], rises: [], dry: [], mouths: [] };
  const { waters } = land;
  const p = waters.points;
  const s = new Stretches(land);
  const at = (k: number): string => `${Math.round(p.x[k] ?? 0)},${Math.round(p.y[k] ?? 0)}`;
  for (let k = 0; k + 1 < p.x.length; k++) {
    if (p.on[k] !== 1) continue;
    for (const j of s.near(k, s.half(k) + 25)) {
      if (p.on[j] !== 1) continue;
      const fault = pairFault(s, k, j);
      if (fault === "crossing") found.crossings.push(at(k));
      else if (fault === "touching") found.touching.push(at(k));
    }
  }
  const starts = new Set(waters.reaches.map((r) => `${p.x[r.first]},${p.y[r.first]}`));
  waters.reaches.forEach((reach, n) => {
    walkDown(land, s, n, options.ends, found);
    const end = reach.end - 1;
    const [ex, ey] = [Math.round(p.x[end] ?? 0), Math.round(p.y[end] ?? 0)];
    if (!starts.has(`${p.x[end]},${p.y[end]}`) && !stillNear(land, ex, ey, Math.ceil(p.half[end] ?? 0) + 6))
      found.mouths.push(`${ex},${ey}`);
    const [sx, sy] = [Math.round(p.x[reach.first] ?? 0), Math.round(p.y[reach.first] ?? 0)];
    const square = Math.floor(sy / 256) * 256 + Math.floor(sx / 256);
    if ((waters.lakeOf[square] ?? -1) >= 0 && !stillNear(land, sx, sy, Math.ceil(p.half[reach.first] ?? 0) + 6))
      found.mouths.push(`${sx},${sy}`);
  });
  return found;
}

/** Tiles. */
export const BROOK_LEAST = 40;

/**
 * The tiles along the first `BROOK_LEAST` tiles of each river from its source (each reach that
 * begins at one, `Reach.source`), as far as it runs on land, that are not shallows, or that are not
 * joined to the tile before them across or down by water: where a river does not begin as a brook,
 * or a brook is broken. A source that lies in a lake's or the sea's own water is counted from where
 * the river comes out of it, and a brook ends where it comes to still water. Read the land without
 * what is laid over it.
 */
export function brookFaults(land: Land): string[] {
  const found: string[] = [];
  for (const reach of land.waters.reaches) {
    if (!reach.source) continue;
    const all = course(land, reach.first, reach.end, undefined);
    const still = all.map(([, , tx, ty]) => land.waters.still(tx, ty));
    const out = still.indexOf(false);
    if (out < 0) continue;
    let along = 0;
    for (let k = out; k < all.length && !still[k] && along <= BROOK_LEAST; k++) {
      const [x, y, tx, ty] = all[k] ?? [0, 0, 0, 0];
      const before = k > out ? all[k - 1] : undefined;
      if (before !== undefined) along += Math.hypot(x - before[0], y - before[1]);
      if (along <= BROOK_LEAST && !brookTile(land, tx, ty, before)) found.push(`${tx},${ty}`);
    }
  }
  return found;
}

/** Whether a tile on a brook's middle line is shallows joined to the tile `before` it (if any) across or down by water: not only at a corner. */
function brookTile(land: Land, tx: number, ty: number, before: OnLine | undefined): boolean {
  const wet = (x: number, y: number): boolean => {
    const g = land.at(x, y);
    return g === land.parts.water || g === land.parts.shallows;
  };
  if (land.at(tx, ty) !== land.parts.shallows) return false;
  if (before === undefined || before[2] === tx || before[3] === ty) return true;
  return wet(tx, before[3]) || wet(before[2], ty);
}

/**
 * The reaches that leave a lake and come back into the same lake, each said as where it starts: a
 * reach that starts in a lake's own water and ends in the same lake's.
 */
export function selfLakes(land: Land): string[] {
  const { waters } = land;
  const p = waters.points;
  /** Or -1. */
  const lakeIn = (k: number): number => {
    const [x, y] = [Math.round(p.x[k] ?? 0), Math.round(p.y[k] ?? 0)];
    return waters.still(x, y) ? waters.lakeAt(x, y) : -1;
  };
  return waters.reaches.flatMap((r) => {
    const lake = lakeIn(r.first);
    return lake >= 0 && lakeIn(r.end - 1) === lake
      ? [`${Math.round(p.x[r.first] ?? 0)},${Math.round(p.y[r.first] ?? 0)}`]
      : [];
  });
}

/** Which way a shore between two tiles faces (each 0 for land, 1 for a lake's or a river's water, 2 for the sea's): 1 or -1, or 0 where it is none (or the sea's coast). */
const edge = (a: number, b: number): number => (a === 2 || b === 2 || a === b ? 0 : a - b);

/**
 * The longest straight run of shore in a box of tiles (`x0`, `y0`, `side` a side): the most tiles in
 * a row, or a column, along which a lake's or a river's water (deep or shallow) meets land on the
 * same side, edge after edge on one line. Read the land without what is laid over it.
 */
export function longestStraight(land: Land, x0: number, y0: number, side: number): number {
  const p = land.parts;
  // Water of a lake or a river is 1, land 0, and the sea's own water 2: its coast is the seas', not a shore's.
  const wet = new Uint8Array((side + 1) * (side + 1));
  for (let y = 0; y <= side; y++)
    for (let x = 0; x <= side; x++) {
      const [tx, ty] = [x0 + x, y0 + y];
      const g = land.at(tx, ty);
      const kind = land.more(tx >> 5, ty >> 5)[((ty & 31) * 32 + (tx & 31)) * MORE.bytes + MORE.kind] ?? 0;
      const sea = (kind & MORE.water.sea) !== 0;
      wet[y * (side + 1) + x] = g !== p.water && g !== p.shallows ? 0 : sea ? 2 : 1;
    }
  const at = (x: number, y: number): number => wet[y * (side + 1) + x] ?? 0;
  let most = 0;
  for (let y = 0; y < side; y++) {
    // Along a row: the edge below each tile; down a column: the edge right of each tile.
    let [row, rowWay, col, colWay] = [0, 0, 0, 0];
    for (let x = 0; x < side; x++) {
      const across = edge(at(x, y), at(x, y + 1));
      row = across !== 0 && across === rowWay ? row + 1 : across !== 0 ? 1 : 0;
      rowWay = across;
      const down = edge(at(y, x), at(y + 1, x));
      col = down !== 0 && down === colWay ? col + 1 : down !== 0 ? 1 : 0;
      colWay = down;
      most = Math.max(most, row, col);
    }
  }
  return most;
}

/** The tiles of a box (`side` a side) joined to one (`start`), across, down or diagonally, of its own class in `wet`: which, whether any is at the box's edge, and each marked in `seen`. */
function patchFrom(wet: Uint8Array, seen: Uint8Array, side: number, start: number): [number[], boolean] {
  const kind = wet[start];
  const todo = [start];
  seen[start] = 1;
  let atEdge = false;
  for (let n = 0; n < todo.length; n++) {
    const at = todo[n] ?? 0;
    const [x, y] = [at % side, Math.floor(at / side)];
    atEdge ||= x === 0 || y === 0 || x === side - 1 || y === side - 1;
    for (let k = 0; k < 9; k++) {
      const [nx, ny] = [x + (k % 3) - 1, y + Math.floor(k / 3) - 1];
      if (nx < 0 || ny < 0 || nx >= side || ny >= side) continue;
      const next = ny * side + nx;
      if (seen[next] === 1 || wet[next] !== kind) continue;
      seen[next] = 1;
      todo.push(next);
    }
  }
  return [todo, atEdge];
}

/**
 * The pools and islets of a box of tiles (`x0`, `y0`, `side` a side): water (deep or shallow) and
 * land, each joined across, down or diagonally (a tile that touches its kind at a corner is drawn
 * joined to it), of fewer than `SMALL` tiles and wholly inside the box, that lie
 * within `NEAR_EDGE` tiles of the other kind's larger stretch: a pool cut off beside a bank or a
 * shore, or an islet a tile or two across in the water. Each is said as one of its tiles. Read the
 * land without what is laid over it.
 */
export function smallBits(land: Land, x0: number, y0: number, side: number): string[] {
  const SMALL = 6;
  const NEAR_EDGE = 8;
  const p = land.parts;
  const wet = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const g = land.at(x0 + x, y0 + y);
      wet[y * side + x] = g === p.water || g === p.shallows ? 1 : 0;
    }
  // Which tiles are of a larger stretch (or one that reaches the box's edge), by kind.
  const seen = new Uint8Array(side * side);
  const large = new Uint8Array(side * side);
  const small: number[][] = [];
  for (let start = 0; start < side * side; start++) {
    if (seen[start] === 1) continue;
    const [tiles, atEdge] = patchFrom(wet, seen, side, start);
    if (atEdge || tiles.length >= SMALL) for (const t of tiles) large[t] = 1;
    else small.push(tiles);
  }
  const found: string[] = [];
  for (const tiles of small) {
    const [first] = tiles;
    if (first === undefined) continue;
    const kind = wet[first];
    const near = tiles.some((t) => {
      const [x, y] = [t % side, Math.floor(t / side)];
      for (let dy = -NEAR_EDGE; dy <= NEAR_EDGE; dy++)
        for (let dx = -NEAR_EDGE; dx <= NEAR_EDGE; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= side || ny >= side) continue;
          const n = ny * side + nx;
          if (wet[n] !== kind && large[n] === 1) return true;
        }
      return false;
    });
    if (near) found.push(`${x0 + (first % side)},${y0 + Math.floor(first / side)}`);
  }
  return found;
}

/** The places to look for straight shore in a region: where lakes' squares meet the land beside them, and along its rivers, `count` of each at most. */
export function shoreBoxes(land: Land, count: number): (readonly [number, number])[] {
  return [...lakeShoreBoxes(land, count), ...riverBankBoxes(land, count)];
}

/** Where a region's lakes' squares meet the land beside them, `count` of those places at most, spread over all of them. */
export function lakeShoreBoxes(land: Land, count: number): (readonly [number, number])[] {
  const { waters } = land;
  const lakes: (readonly [number, number])[] = [];
  for (let i = 0; i < 256 * 256; i++) {
    const lake = waters.lakeOf[i] ?? -1;
    if (lake < 0) continue;
    const [sx, sy] = [i % 256, Math.floor(i / 256)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      if ((waters.lakeOf[(sy + dy) * 256 + sx + dx] ?? -1) !== lake)
        lakes.push([(sx + 0.5 + dx / 2) * 256, (sy + 0.5 + dy / 2) * 256]);
  }
  const most = Math.min(count, lakes.length);
  return Array.from({ length: most }, (_, n) => lakes[Math.floor((n * lakes.length) / most)] ?? [0, 0]);
}

/** Places along a region's rivers, `count` of them spread over all its rivers' points. */
export function riverBankBoxes(land: Land, count: number): (readonly [number, number])[] {
  const p = land.waters.points;
  if (p.x.length === 0) return [];
  return Array.from({ length: count }, (_, n) => {
    const k = Math.floor((n * p.x.length) / count);
    return [p.x[k] ?? 0, p.y[k] ?? 0] as const;
  });
}

/**
 * The fewest tiles in a run of rock face wholly inside a box of tiles (`x0`, `y0`, `side` a side): a
 * run being face tiles joined to each other across, down or diagonally; the most a number can be
 * where the box holds none.
 */
export function shortestFace(land: Land, x0: number, y0: number, side: number): number {
  const face = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) face[y * side + x] = land.at(x0 + x, y0 + y) === land.parts.face ? 1 : 0;
  let fewest = Number.POSITIVE_INFINITY;
  for (let start = 0; start < side * side; start++) {
    if (face[start] !== 1) continue;
    const [count, atEdge] = runFrom(face, side, start);
    // A run that reaches the box's edge may go on beyond it.
    if (!atEdge) fewest = Math.min(fewest, count);
  }
  return fewest;
}

/** The face tiles joined to one (`start`, 1 in `face`, a box `side` a side), marked 2: how many, and whether any is at the box's edge. */
function runFrom(face: Uint8Array, side: number, start: number): [number, boolean] {
  face[start] = 2;
  const todo = [start];
  let atEdge = false;
  for (let n = 0; n < todo.length; n++) {
    const [x, y] = [(todo[n] ?? 0) % side, Math.floor((todo[n] ?? 0) / side)];
    atEdge ||= x === 0 || y === 0 || x === side - 1 || y === side - 1;
    for (let k = 0; k < 9; k++) {
      const [nx, ny] = [x + (k % 3) - 1, y + Math.floor(k / 3) - 1];
      if (nx < 0 || ny < 0 || nx >= side || ny >= side || face[ny * side + nx] !== 1) continue;
      face[ny * side + nx] = 2;
      todo.push(ny * side + nx);
    }
  }
  return [todo.length, atEdge];
}

/** Boxes of high ground to look for rock faces in: round the highest squares of the waters' grid, `count` of them. */
export function faceBoxes(land: Land, count: number): (readonly [number, number])[] {
  const { height } = land.waters;
  return Array.from({ length: height.length }, (_, i) => i)
    .toSorted((a, b) => (height[b] ?? 0) - (height[a] ?? 0))
    .slice(0, count)
    .map((i) => [(i % 256) * 256 + 80, Math.floor(i / 256) * 256 + 80] as const);
}
