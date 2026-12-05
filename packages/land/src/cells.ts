/**
 * The cells parcels are cut from (`parcels.ts`): round each town (or in each stretch of country) a
 * point every so many tiles, each set aside in its square by the seed (its cut point), and the cell
 * of each point the tiles nearer it than any other's. A cell's outline is a polygon, worked out
 * from its neighbours' points alone, so a cell is the same whatever else has been worked out; its
 * edges are where lanes run (`lanes.ts`), and between cells wild land remains.
 */
import type { TownAt } from "./country.ts";
import { apart, hash } from "./noise.ts";

/** In tiles. */
export interface At {
  readonly x: number;
  readonly y: number;
}

/** A cell: its cut point, the square of the grid it was set in, and its polygon's corners (round it), each with the neighbour across the edge that runs from it to the next. */
export interface Cell {
  readonly i: number;
  readonly j: number;
  readonly x: number;
  readonly y: number;
  readonly corners: readonly At[];
  /** For each corner, the neighbour (by its square) across the edge from it to the next corner. */
  readonly across: readonly (readonly [number, number])[];
}

/** At most, as a share of the square. */
const ASIDE = 0.34;

/** The cut point of a square of a grid `step` tiles a side (seeded by `seed`): its middle, set aside by the seed. */
export function cutPoint(i: number, j: number, step: number, seed: number): At {
  return {
    x: Math.round((i + 0.5 + (hash(i, j, seed) - 0.5) * 2 * ASIDE) * step),
    y: Math.round((j + 0.5 + (hash(i, j, seed + 1) - 0.5) * 2 * ASIDE) * step),
  };
}

/** The part of a polygon on the near side of the line half way between two points (`a`'s side): the polygon cut by their bisector. */
function clip(poly: readonly At[], a: At, b: At): At[] {
  const [nx, ny] = [b.x - a.x, b.y - a.y];
  const mid = ((a.x + b.x) / 2) * nx + ((a.y + b.y) / 2) * ny;
  const side = (p: At): number => mid - (p.x * nx + p.y * ny);
  const out: At[] = [];
  for (let k = 0; k < poly.length; k++) {
    const [p, q] = [poly[k] ?? a, poly[(k + 1) % poly.length] ?? a];
    const [sp, sq] = [side(p), side(q)];
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return out;
}

/**
 * The cell of a square of a grid `step` tiles a side: the tiles nearer its cut point than any other
 * square's within two squares (the only ones a cut point set aside by under `ASIDE` can share an edge
 * with), as a polygon, each edge with the neighbour across it.
 */
export function cellOf(i: number, j: number, step: number, seed: number): Cell {
  const me = cutPoint(i, j, step, seed);
  const r = step * 3;
  let poly: At[] = [
    { x: me.x - r, y: me.y - r },
    { x: me.x + r, y: me.y - r },
    { x: me.x + r, y: me.y + r },
    { x: me.x - r, y: me.y + r },
  ];
  for (let dj = -2; dj <= 2; dj++)
    for (let di = -2; di <= 2; di++)
      if (di !== 0 || dj !== 0) poly = clip(poly, me, cutPoint(i + di, j + dj, step, seed));
  return {
    i,
    j,
    x: me.x,
    y: me.y,
    corners: poly,
    across: poly.map((p, k) => neighbourAcross(p, poly[(k + 1) % poly.length] ?? p, i, j, step, seed)),
  };
}

/** The square whose cut point is as near the middle of an edge from `p` to `q` as a cell's own (`i`, `j`): the neighbour across it. */
function neighbourAcross(p: At, q: At, i: number, j: number, step: number, seed: number): readonly [number, number] {
  const [mx, my] = [(p.x + q.x) / 2, (p.y + q.y) / 2];
  const me = cutPoint(i, j, step, seed);
  const mine = apart(mx - me.x, my - me.y);
  let [best, bi, bj] = [Number.POSITIVE_INFINITY, i, j];
  for (let dj = -2; dj <= 2; dj++)
    for (let di = -2; di <= 2; di++) {
      if (di === 0 && dj === 0) continue;
      const o = cutPoint(i + di, j + dj, step, seed);
      const off = Math.abs(apart(mx - o.x, my - o.y) - mine);
      if (off < best) [best, bi, bj] = [off, i + di, j + dj];
    }
  return [bi, bj];
}

/**
 * How far a place is inside a cell from the line half way between its cut point and a neighbour's,
 * in tiles (below 0 beyond it): by how much nearer the one it is than the other.
 */
export function inside(x: number, y: number, me: At, other: At): number {
  const [nx, ny] = [other.x - me.x, other.y - me.y];
  const long = apart(nx, ny) || 1;
  return (((me.x + other.x) / 2 - x) * nx + ((me.y + other.y) / 2 - y) * ny) / long;
}

/** The side of a square of the home grid. */
export const HOME_STEP = 155;
/** What the home grid's seed is beyond the region's. */
const HOME_SEED = 400;

/** The cut point of a square of the home grid, in a region of `seed`. */
export const homeCut = (i: number, j: number, seed: number): At => cutPoint(i, j, HOME_STEP, seed + HOME_SEED);

/** The cell of a square of the home grid, in a region of `seed`. */
export const homeCell = (i: number, j: number, seed: number): Cell => cellOf(i, j, HOME_STEP, seed + HOME_SEED);

/** Whether a cell whose cut point is `at` is one of a town's home cells: between the town's own ground and the reach of its home parcels, a little inside each. */
export function isHomeCell(at: At, town: TownAt): boolean {
  const far = apart(at.x - town.x, at.y - town.y);
  return far > town.ground + HOME_STEP * 0.5 && far < town.home - HOME_STEP * 0.35;
}
