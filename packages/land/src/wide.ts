/**
 * The parcels of the country beyond the towns' home parcels (`parcels.ts`): second-base parcels
 * between the reach of a town's home parcels and `SECOND_REACH` tiles from it, and frontier parcels
 * further than that from every town, toward the region's edge. They are cut by the same means as a
 * home parcel at their own sizes: a cell of a grid of its kind's step (`cells.ts`) less a soft
 * wandering margin along each edge (with no lanes to run on), kept to its kind's zone, cut by the
 * land's lines tile by tile (water, rock faces, roads and lanes); the largest piece of what is left,
 * if its size is near its kind's, with the holes wholly inside it that are land it may hold
 * (`giveHoles`). A wood stays in them whole: they have nothing to build yet. They cannot be claimed
 * yet. The unit of work is one cell, the same whatever else is worked out.
 *
 * A cell's box is some millions of tiles, so a cut asks of each only what it must. Of the land it
 * asks only which tiles a parcel may hold, through a reading of it kept between cells (`held.ts`).
 * Along a row, how far inside an edge a tile lies only ever rises or only ever falls, so where the
 * row passes an edge's least and its most margin is found by halving, and only the few tiles
 * between the two have their own margin read; and a chunk every tile of which is surely in the
 * cell's zone, or surely out of it, whatever its margin, is told so once by how far its middle is
 * from the towns (`zoneOf`). What is cut is the same, tile for tile, as if every tile were asked
 * everything (`test/wide.test.ts`).
 */
import { type At, type Cell, cellOf, cutPoint, inside } from "./cells.ts";
import { HELD, Held } from "./held.ts";
import { type Land, LAND_CHUNK } from "./land.ts";
import { apart, vnoise } from "./noise.ts";
import { type Cut, giveHoles, holesOf, largest, type ParcelKind, tight } from "./parcels.ts";
import type { Town } from "./towns.ts";

/** Tiles; frontier parcels lie further from every town. */
export const SECOND_REACH = 6000;

export type WideKind = Exclude<ParcelKind, "home">;

/** For each kind of the country's parcels: its grid's step and seed, the least and most tiles a parcel holds, and its soft margin's least and how much more. */
export const WIDE: Readonly<
  Record<
    WideKind,
    {
      readonly step: number;
      readonly seed: number;
      readonly least: number;
      readonly most: number;
      readonly soft: readonly [number, number];
    }
  >
> = {
  second: { step: 400, seed: 450, least: 70_000, most: 190_000, soft: [8, 22] },
  frontier: { step: 1150, seed: 460, least: 550_000, most: 1_700_000, soft: [12, 36] },
};

/** Which kind of the country's parcel may lie at a place, `margin` tiles inside its zone: none on a town's own ground or among its home parcels. */
export function zoneAt(x: number, y: number, towns: readonly Town[], margin: number): WideKind | null {
  let near = false;
  for (const t of towns) {
    const far = apart(x - t.x, y - t.y);
    if (far < t.home + margin) return null;
    near ||= far <= SECOND_REACH - margin;
  }
  if (near) return "second";
  return towns.every((t) => apart(x - t.x, y - t.y) >= SECOND_REACH + margin) ? "frontier" : null;
}

/** The cells of a kind whose cut points lie in a box of tiles (`x0`, `y0` up to but not `x1`, `y1`) and in their kind's zone. */
export function wideCells(
  kind: WideKind,
  towns: readonly Town[],
  seed: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Cell[] {
  const { step, seed: own } = WIDE[kind];
  const out: Cell[] = [];
  for (let j = Math.floor(y0 / step) - 1; j <= Math.ceil(y1 / step); j++)
    for (let i = Math.floor(x0 / step) - 1; i <= Math.ceil(x1 / step); i++) {
      const p = cutPoint(i, j, step, seed + own);
      if (p.x >= x0 && p.y >= y0 && p.x < x1 && p.y < y1 && zoneAt(p.x, p.y, towns, 0) === kind)
        out.push(cellOf(i, j, step, seed + own));
    }
  return out;
}

/** The towns whose home parcels or second-base reach may matter in a box of tiles: within `SECOND_REACH` and a margin of it. */
function townsNear(towns: readonly Town[], x0: number, y0: number, x1: number, y1: number): Town[] {
  return towns.filter((t) => {
    const [dx, dy] = [Math.max(x0 - t.x, 0, t.x - x1), Math.max(y0 - t.y, 0, t.y - y1)];
    return apart(dx, dy) < SECOND_REACH + 200;
  });
}

/** What is told of a chunk's tiles and a kind's zone, whatever each tile's margin: every tile is in it, none is, or some may be. */
const ZONE = { some: 1, all: 2, none: 3 } as const;
/** How far a tile of a chunk is from the chunk's middle, at most, in tiles, and a little over: how far from a town it is differs from the middle's by no more. */
const CHUNK_REACH = 22;

/**
 * What can be told of a kind's zone over a whole chunk from its middle alone (`ZONE`), the soft
 * margin of each of its tiles lying between `least` and `most`: by how far the middle is from each
 * town (`towns`: those `zoneAt` is asked of), which no tile's distance differs from by more than
 * `CHUNK_REACH`. It says every tile, or none, only where `zoneAt` would of each tile under every
 * margin; else that some may be, and each tile is asked.
 */
function zoneOf(kind: WideKind, towns: readonly Town[], cx: number, cy: number, least: number, most: number): number {
  const [mx, my] = [(cx + 0.5) * LAND_CHUNK - 0.5, (cy + 0.5) * LAND_CHUNK - 0.5];
  // How far the middle is from the nearest town, and whether surely no tile is among any town's home parcels.
  let [nearest, clear] = [Number.POSITIVE_INFINITY, true];
  for (const t of towns) {
    const from = apart(mx - t.x, my - t.y);
    // Among a town's home parcels, every tile under every margin: no zone.
    if (from + CHUNK_REACH < t.home + least) return ZONE.none;
    if (from - CHUNK_REACH < t.home + most) clear = false;
    nearest = Math.min(nearest, from);
  }
  // No tile is nearer a town than `lo`, nor any further from the nearest than `hi`.
  const [lo, hi] = [nearest - CHUNK_REACH, nearest + CHUNK_REACH];
  // Whether every tile is surely near a town (within the second bases' reach, under every margin), and whether any may be.
  const [near, nearMay] = [hi <= SECOND_REACH - most, lo <= SECOND_REACH - least];
  if (kind === "second") return !nearMay ? ZONE.none : clear && near ? ZONE.all : ZONE.some;
  // The frontier: no tile of a chunk surely near a town, or surely nearer one than the frontier begins.
  if (near || hi < SECOND_REACH + least) return ZONE.none;
  return clear && !nearMay && lo >= SECOND_REACH + most ? ZONE.all : ZONE.some;
}

/** Whether a tile lies more than `margin` inside every edge of a cell (`me` its cut point, `others` its neighbours'). */
function edges(others: readonly At[], me: At, x: number, y: number, margin: number): boolean {
  for (const o of others) if (!(inside(x, y, me, o) > margin)) return false;
  return true;
}

/**
 * The tiles of a row (`y`, from `x0`, `w` of them) that lie more than `margin` inside every edge of
 * a cell (`me` its cut point, `others` its neighbours'): from the first of them up to but not the
 * last's next, counted from `x0`; none where the two are the same. Along a row, how far inside one
 * edge a tile lies only ever rises or only ever falls (`inside` is a sum of products of the tile's
 * place, each step of which keeps its order), so the tiles inside it are a run from one end of the
 * row, and where the run ends is found by halving, with the same sum every tile would be asked.
 */
function insideRow(
  others: readonly At[],
  me: At,
  x0: number,
  y: number,
  w: number,
  margin: number,
): readonly [number, number] {
  let [from, to] = [0, w];
  for (const o of others) {
    if (from >= to) return [0, 0];
    const first = inside(x0 + from, y, me, o) > margin;
    const last = inside(x0 + to - 1, y, me, o) > margin;
    if (first && last) continue;
    if (!first && !last) return [0, 0];
    // One end is inside and the other is not: `lo` is as the first is, `hi` as the last, and they close on where it changes.
    let [lo, hi] = [from, to - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (inside(x0 + mid, y, me, o) > margin === first) lo = mid;
      else hi = mid;
    }
    if (first) to = hi;
    else from = hi;
  }
  return [from, to];
}

/**
 * The grounds of a shape's holes as they are judged (`giveHoles`, which with no home's needs asks
 * of a hole's grounds only whether each is land a parcel may hold), over the shape's box (`x0`,
 * `y0`, `w` wide): for each tile of a hole, open ground where a parcel may hold it and water where
 * it may not. Of no other tile is anything said, and nothing else of the land is read for them.
 */
function holeGrounds(
  land: Land,
  held: Held,
  holes: readonly Int32Array[],
  x0: number,
  y0: number,
  w: number,
  size: number,
): Uint8Array {
  const out = new Uint8Array(size);
  const { open, water } = land.parts;
  for (const hole of holes) for (const i of hole) out[i] = held.at(x0 + (i % w), y0 + Math.floor(i / w)) ? open : water;
  return out;
}

/** A cut as its rows are kept: the land and how it is read, the kind and its soft margin's least and most, the towns its zone is asked of, the cell's cut point and its neighbours', the cell's box and the tiles kept in it so far, and what is told of the zone over each chunk the box lies in, as it is first asked. */
interface Cutting {
  readonly land: Land;
  readonly held: Held;
  readonly kind: WideKind;
  readonly soft: readonly [number, number];
  readonly near: readonly Town[];
  readonly me: At;
  readonly others: readonly At[];
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly keep: Uint8Array;
  readonly zones: Uint8Array;
  readonly across: number;
}

/**
 * Keeps the tiles of a run of a row that lies in one chunk (`from` up to but not `to`, counted
 * from the box's corner): those a parcel may hold (`bits`, where only some of the chunk's may),
 * more than their own margin inside every edge and in the zone under it. A tile surely inside
 * every edge (`sure`: the run of the row that is, under the most a margin can be) in a chunk
 * surely in the zone (`zone`) is kept unasked; any other is asked what is not yet answered for it.
 */
function keepRun(
  c: Cutting,
  ly: number,
  [from, to]: readonly [number, number],
  sure: readonly [number, number],
  zone: number,
  bits: Uint8Array | null,
): void {
  const { x0, w, soft, others, me, near, kind, keep } = c;
  const y = c.y0 + ly;
  for (let lx = from; lx < to; lx++) {
    const x = x0 + lx;
    const i = (y % LAND_CHUNK) * LAND_CHUNK + (x % LAND_CHUNK);
    if (bits !== null && (((bits[i >> 3] ?? 0) >> (i & 7)) & 1) === 0) continue;
    const within = lx >= sure[0] && lx < sure[1];
    if (zone === ZONE.all && within) {
      keep[ly * w + lx] = 1;
      continue;
    }
    const margin = soft[0] + soft[1] * vnoise(x / 61, y / 61, c.land.seed + 470);
    if (!within && !edges(others, me, x, y, margin)) continue;
    if (zone === ZONE.all || zoneAt(x, y, near, margin) === kind) keep[ly * w + lx] = 1;
  }
}

/** Keeps the tiles of one row of a cut's box, a chunk's run at a time: a chunk out of the zone is not read, nor one no parcel may hold a tile of asked any more. */
function keepRow(c: Cutting, ly: number): void {
  const y = c.y0 + ly;
  const cy = Math.floor(y / LAND_CHUNK);
  const [least, most] = [c.soft[0], c.soft[0] + c.soft[1]];
  // A margin is never less than its least nor more than its most: outside the first run no tile is kept, inside the second every tile is inside every edge.
  const [from, to] = insideRow(c.others, c.me, c.x0, y, c.w, least);
  const sure = insideRow(c.others, c.me, c.x0, y, c.w, most);
  for (let lx = from; lx < to;) {
    const cx = Math.floor((c.x0 + lx) / LAND_CHUNK);
    const end = Math.min(to, (cx + 1) * LAND_CHUNK - c.x0);
    const z = (cy - Math.floor(c.y0 / LAND_CHUNK)) * c.across + (cx - Math.floor(c.x0 / LAND_CHUNK));
    const zone = c.zones[z] || zoneOf(c.kind, c.near, cx, cy, least, most);
    c.zones[z] = zone;
    const known = zone === ZONE.none ? HELD.none : c.held.chunk(cx, cy);
    if (known !== HELD.none) keepRun(c, ly, [lx, end], sure, zone, known === HELD.some ? c.held.bits(cx, cy) : null);
    lx = end;
  }
}

/**
 * The parcel of the country a cell of `kind` gives, if the land gives one there: the cell less its
 * soft margin, kept inside its kind's zone by the same margin, without water, rock faces, roads and
 * lanes, read tile by tile; the largest piece of what is left, if it holds between its kind's least
 * and most tiles, its box within three times its area; and with it the holes wholly inside it that
 * are land it may hold, while it is no larger than its kind's most. Null where not.
 *
 * The land is read through `held` (one of the land as it is laid now: where none is given, one of
 * the cut's own). A cell whose box is open sea is not read: it gives no parcel.
 */
export function cutWide(
  land: Land,
  cell: Cell,
  kind: WideKind,
  towns: readonly Town[],
  held: Held = new Held(land),
): Cut | null {
  const { step, seed: own, least, most, soft } = WIDE[kind];
  const xs = cell.corners.map((p) => p.x);
  const ys = cell.corners.map((p) => p.y);
  const [x0, y0] = [
    Math.max(0, Math.floor(Math.min(...xs) / 16) * 16),
    Math.max(0, Math.floor(Math.min(...ys) / 16) * 16),
  ];
  const [w, h] = [Math.ceil((Math.max(...xs) + 1 - x0) / 16) * 16, Math.ceil((Math.max(...ys) + 1 - y0) / 16) * 16];
  // Too little land in the whole box for a parcel, told without reading it: the open sea.
  if (held.atMost(x0, y0, w, h) < least) return null;
  const me = { x: cell.x, y: cell.y };
  const across = Math.floor((x0 + w - 1) / LAND_CHUNK) - Math.floor(x0 / LAND_CHUNK) + 1;
  const down = Math.floor((y0 + h - 1) / LAND_CHUNK) - Math.floor(y0 / LAND_CHUNK) + 1;
  const keep = new Uint8Array(w * h);
  const cutting: Cutting = {
    land,
    held,
    kind,
    soft,
    near: townsNear(towns, x0, y0, x0 + w, y0 + h),
    me,
    others: cell.across.map(([i, j]) => cutPoint(i, j, step, land.seed + own)),
    x0,
    y0,
    w,
    keep,
    zones: new Uint8Array(across * down),
    across,
  };
  for (let ly = 0; ly < h; ly++) keepRow(cutting, ly);
  const area = largest(keep, w, h);
  if (area < least || area > most) return null;
  const holes = holesOf(keep, w, h);
  const grounds = holeGrounds(land, held, holes, x0, y0, w, w * h);
  const holed = giveHoles(keep, grounds, w, h, area, { most, parts: land.parts, needs: null }, holes);
  return tight(keep, x0, y0, w, h, holed.area, { kind, town: -1, cut: me, gate: null, way: [] });
}
