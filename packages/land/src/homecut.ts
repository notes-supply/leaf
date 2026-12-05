/**
 * Cutting a home parcel from its cell (`cells.ts`, `lanes.ts`, `parcels.ts`). A home parcel is a
 * cell round a town less a margin along its edges: along an edge a lane runs on, only the lane
 * itself, so that parcels lie along a lane on both sides and a gate is on it; along an edge with no
 * lane, a soft wandering strip of wild land 6 to 20 tiles wide, which its boundary stones mark.
 * Within that, the land's own lines cut it: water and rock faces, roads and lanes, and a wood's edge
 * (it takes in a wood only so far from its open ground, `WOOD_DEEP`). What is left, the largest
 * piece of it, is the parcel, if the land gives it what a home needs (`Needs`), every tile of it
 * counted: open ground to build on, a clear rectangle, and enough of each resource every plot is
 * given. A cell takes the first door its parcel's gate can be on (`Lanes.doorsOf`), and its lanes
 * are there from then on.
 *
 * A wood's depths leave holes in a parcel: on the plan small closed loops inside a plot, on the
 * ground a patch of one's own plot one may not build on. When a town's parcels and lanes are
 * settled, each parcel is given the holes wholly inside it that are land it may hold (`holedHome`,
 * `giveHoles`): after every choice between parcels is made, so the same parcels are there, and
 * each is what it was and its holes.
 */
import { type At, type Cell, homeCut } from "./cells.ts";
import type { Land } from "./land.ts";
import { type Door, type Lane, LANE_COVER, type Lanes } from "./lanes.ts";
import { laneLaid } from "./laying.ts";
import { fromLine } from "./lines.ts";
import { apart, hash, vnoise } from "./noise.ts";
import {
  beside,
  cellBox,
  type Cut,
  giveHoles,
  groundsOf,
  holdsNeeds,
  HOME_LEAST,
  HOME_MOST,
  largest,
  mayHold,
  type Needs,
  tight,
} from "./parcels.ts";
import type { Town } from "./towns.ts";

/** How far into a wood a parcel reaches from its open ground, in tiles: from 6 to 20 by the parcel, and as far as `WOOD_MOST` where it would else be too small (`trimWoods`). */
const WOOD_DEEP = [6, 20] as const;
const WOOD_MOST = 60;
/** How far inside its own cell a parcel keeps from a soft edge: from 6 to 20 tiles, by a noise along the edge, so that wild land 12 to 40 tiles wide lies between two parcels there. */
const SOFT = [6, 14] as const;
/** How far either side of an edge its lane's line may be, in tiles: it wanders up to 2.5 tiles either side. Within this the lane's line parts two cells, beyond it the edge does. */
const BY_LANE = 3.5;
/** How far from its door lane's line a gate's tile is, at most: the lane's half width and its ragged edge, and a tile. */
const GATE_REACH = 3;
/** How much wider than its own a soft margin is drawn, in turn, where the piece a cell leaves is larger than a home parcel may be. */
const WIDEN = [1, 1.8, 2.6] as const;
/** How near a box of tiles a lane's point lies, at most, for the lane to be laid over the box: the tiles between its points, and what it covers. */
const LAID_NEAR = 16 + LANE_COVER;

const NO_EDGE: Edge = { mx: 0, my: 0, ux: 0, uy: 0, points: [], sign: 0 };

/** By the edge (from its corner `k` to the next): undefined where none runs. */
export type Along = readonly (Lane | undefined)[];

/** How far a place may be inside a soft edge and still be wild land: from `SOFT[0]` to the sum, by a noise of the place (the same from both cells). */
const softAt = (x: number, y: number, seed: number): number => SOFT[0] + SOFT[1] * vnoise(x / 41, y / 41, seed + 420);

/**
 * Which side of a lane's line a place is, by the stretch of it nearest the place (the first, where two
 * are as near): above 0 on the side `sign` says, below on the other, 0 on it. Two cells either side
 * read the same stretch with opposite signs, so no tile is on both one's side and the other's.
 */
function sideOf(points: readonly At[], x: number, y: number, sign: number): number {
  let [best, cross] = [Number.POSITIVE_INFINITY, 0];
  for (let k = 0; k + 1 < points.length; k++) {
    const [a, b] = [points[k] ?? { x, y }, points[k + 1] ?? { x, y }];
    const far = fromLine(x, y, a.x, a.y, b.x, b.y);
    if (far < best) [best, cross] = [far, (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)];
  }
  return cross * sign;
}

/** An edge of a cell as its parcel keeps from it: the middle of the line half way to the neighbour's cut point, and the way across it toward the neighbour, one tile long; and where a lane runs along it, the lane's points and the sign of the cell's side of that lane's line. */
interface Edge {
  readonly mx: number;
  readonly my: number;
  readonly ux: number;
  readonly uy: number;
  readonly points: readonly At[];
  readonly sign: number;
}

/** A cell's edges as its parcel keeps from them: the soft ones, and those lanes run along. */
function edgesOf(cell: Cell, along: Along, seed: number): { soft: Edge[]; lanes: Edge[] } {
  const me = { x: cell.x, y: cell.y };
  const soft: Edge[] = [];
  const lanes: Edge[] = [];
  cell.across.forEach(([ni, nj], k) => {
    const other = homeCut(ni, nj, seed);
    const long = apart(other.x - me.x, other.y - me.y) || 1;
    const [mx, my, ux, uy] = [
      (me.x + other.x) / 2,
      (me.y + other.y) / 2,
      (other.x - me.x) / long,
      (other.y - me.y) / long,
    ];
    const points = along[k]?.points;
    if (points === undefined) {
      soft.push({ mx, my, ux, uy, points: [], sign: 0 });
      return;
    }
    const [a, b] = [points[0] ?? me, points.at(-1) ?? me];
    const sign = Math.sign((b.x - a.x) * (me.y - a.y) - (b.y - a.y) * (me.x - a.x));
    lanes.push({ mx, my, ux, uy, points, sign });
  });
  return { soft, lanes };
}

/** Whether a place is beyond an edge a lane runs along, for the cell's parcel: on the far side of the lane's line within `BY_LANE` of the edge, or of the edge beyond that. */
function beyond(e: Edge, x: number, y: number): boolean {
  const d = (e.mx - x) * e.ux + (e.my - y) * e.uy;
  return d <= -BY_LANE || (d <= BY_LANE && sideOf(e.points, x, y, e.sign) <= 0);
}

/** Its size and place, and the number of road ground. */
interface Box {
  readonly w: number;
  readonly h: number;
  readonly x0: number;
  readonly y0: number;
  readonly road: number;
}

/** `cellBox`, with the number of road ground. */
function boxOf(land: Land, cell: Cell): Box {
  return { ...cellBox(cell), road: land.parts.road };
}

/**
 * The tiles of a box, row by row, as a cell's parcel may hold them: inside its cell by its margins,
 * within its town's home and outside its own ground. From a soft edge it keeps by the soft margin
 * there (`softAt`, `widen` times its own: none at all with 0); from an edge a lane runs along, to its
 * side of the lane's line within `BY_LANE` of the edge, and to its side of the edge beyond.
 */
function shape(cell: Cell, along: Along, town: Town, box: Box, seed: number, widen: number): Uint8Array {
  const { w, h, x0, y0 } = box;
  const { soft, lanes } = edgesOf(cell, along, seed);
  // The noise of the soft margin is asked only where it decides: between the least and the most a margin may be.
  const [least, most] = [SOFT[0] * widen, (SOFT[0] + SOFT[1]) * widen];
  const out = new Uint8Array(w * h);
  for (let ly = 0; ly < h; ly++)
    for (let lx = 0; lx < w; lx++) {
      const [x, y] = [x0 + lx, y0 + ly];
      let near = Number.POSITIVE_INFINITY;
      for (const e of soft) near = Math.min(near, (e.mx - x) * e.ux + (e.my - y) * e.uy);
      if (near <= least) continue;
      const far = apart(x - town.x, y - town.y);
      near = Math.min(near, far - town.ground, town.home - far);
      if (near <= least || (near <= most && near <= softAt(x, y, seed) * widen)) continue;
      let within = true;
      for (let n = 0; n < lanes.length && within; n++) within = !beyond(lanes[n] ?? NO_EDGE, x, y);
      if (within) out[ly * w + lx] = 1;
    }
  return out;
}

/**
 * Leaves out of a shape the tiles of wood further than so many tiles, across and down, from its open
 * ground: `deep` at least, and further, up to `WOOD_MOST`, while the shape holds fewer than
 * `HOME_LEAST` tiles and the wood taken in is no more than its open ground (so a cell in a wood is
 * a clearing and the wood round it, a parcel still half open).
 */
function trimWoods(keep: Uint8Array, grounds: Uint8Array, w: number, h: number, wood: number, deep: number): void {
  const { depth, open, byDepth } = woodDepths(keep, grounds, w, h, wood);
  let [reach, within] = [0, open];
  for (; reach < WOOD_MOST; reach++) {
    const more = within + (byDepth[reach + 1] ?? 0);
    if (reach >= deep && (within >= HOME_LEAST || more > open * 2)) break;
    within = more;
  }
  for (let i = 0; i < w * h; i++) if (keep[i] === 1 && (depth[i] === -1 || (depth[i] ?? 0) > reach)) keep[i] = 0;
}

/** How far each tile of wood in a shape is from its open ground, across and down (-1 further than `WOOD_MOST`); how many tiles are open ground; and how many of wood are at each depth. */
function woodDepths(
  keep: Uint8Array,
  grounds: Uint8Array,
  w: number,
  h: number,
  wood: number,
): { depth: Int32Array; open: number; byDepth: Int32Array } {
  const depth = new Int32Array(w * h).fill(-1);
  const todo = new Int32Array(w * h);
  let end = 0;
  for (let i = 0; i < w * h; i++)
    if (keep[i] === 1 && grounds[i] !== wood) {
      depth[i] = 0;
      todo[end++] = i;
    }
  const open = end;
  const byDepth = new Int32Array(WOOD_MOST + 1);
  for (let n = 0; n < end; n++) {
    const i = todo[n] ?? 0;
    const d = depth[i] ?? 0;
    if (d >= WOOD_MOST) continue;
    for (let side = 0; side < 4; side++) {
      const k = beside(i, side, w, h);
      if (k < 0 || keep[k] !== 1 || depth[k] !== -1) continue;
      depth[k] = d + 1;
      byDepth[d + 1] = (byDepth[d + 1] ?? 0) + 1;
      todo[end++] = k;
    }
  }
  return { depth, open, byDepth };
}

/** Tiles. */
function farFrom(line: readonly At[], x: number, y: number): number {
  let near = Number.POSITIVE_INFINITY;
  for (let k = 0; k + 1 < line.length; k++) {
    const [a, b] = [line[k] ?? { x, y }, line[k + 1] ?? { x, y }];
    near = Math.min(near, fromLine(x, y, a.x, a.y, b.x, b.y));
  }
  return near;
}

/**
 * The tile of a shape's outline beside a tile of road ground (a road or a lane) nearest a lane's
 * line, within `GATE_REACH` of it: a gate on that lane. A tile that is not wood, with none beside it
 * across, before any other, so that no trunk stands in a gate or against its posts. Null where none
 * is.
 */
function gateOf(keep: Uint8Array, grounds: Uint8Array, box: Box, line: readonly At[], wood: number): At | null {
  const { w, h, x0, y0, road } = box;
  const at = (i: number, side: number): number | undefined => grounds[beside(i, side, w, h)];
  const byRoad = (i: number): boolean =>
    at(i, 0) === road || at(i, 1) === road || at(i, 2) === road || at(i, 3) === road;
  let best: At | null = null;
  let [near, clear] = [GATE_REACH, false];
  for (let i = 0; i < w * h; i++) {
    if (keep[i] !== 1 || !byRoad(i)) continue;
    const open = grounds[i] !== wood && at(i, 0) !== wood && at(i, 1) !== wood;
    if (clear && !open) continue;
    const [x, y] = [x0 + (i % w), y0 + Math.floor(i / w)];
    const far = farFrom(line, x, y);
    if (far < near || (open && !clear && far < GATE_REACH)) [best, near, clear] = [{ x, y }, far, open];
  }
  return best;
}

/** Lanes laid over the grounds of a box of tiles, as the land has them once they are laid on it (`laneLaid`), those of them near the box: into `grounds`, which is given back. */
function laidOver(land: Land, grounds: Uint8Array, box: Box, lanes: readonly Lane[]): Uint8Array {
  const [x1, y1, reach] = [box.x0 + box.w, box.y0 + box.h, LAID_NEAR];
  const near = (p: At): boolean => p.x > box.x0 - reach && p.y > box.y0 - reach && p.x < x1 + reach && p.y < y1 + reach;
  for (const lane of lanes) {
    if (!lane.points.some(near)) continue;
    for (const one of laneLaid(land, lane)) {
      const [ax, ay] = [Math.max(box.x0, one.x0), Math.max(box.y0, one.y0)];
      const [bx, by] = [Math.min(x1, one.x1), Math.min(y1, one.y1)];
      for (let y = ay; y < by; y++)
        for (let x = ax; x < bx; x++) {
          const i = (y - box.y0) * box.w + x - box.x0;
          grounds[i] = one.over(x, y, grounds[i] ?? 0);
        }
    }
  }
  return grounds;
}

/** A cell's shape (`shape`) with its soft margins `widen` times their own, cut by the land's own lines read tile by tile from `grounds` (water, rock faces, roads and lanes, and a wood's depths): the largest piece of what is left, and how many tiles it holds. */
function pieceOf(
  land: Land,
  cell: Cell,
  along: Along,
  about: { readonly town: Town; readonly needs: Needs; readonly grounds: Uint8Array; readonly box: Box },
  widen: number,
): { readonly keep: Uint8Array; readonly area: number } {
  const { town, needs, grounds, box } = about;
  const p = land.parts;
  const deep = WOOD_DEEP[0] + Math.floor(hash(cell.i, cell.j, land.seed + 430) * (WOOD_DEEP[1] - WOOD_DEEP[0] + 1));
  const keep = shape(cell, along, town, box, land.seed, widen);
  for (let i = 0; i < box.w * box.h; i++) if (!mayHold(p, grounds[i])) keep[i] = 0;
  trimWoods(keep, grounds, box.w, box.h, needs.wood, deep);
  return { keep, area: largest(keep, box.w, box.h) };
}

/**
 * A cell's home as the land gives it with lanes along some of its edges: its piece (`pieceOf`), its
 * soft margins drawn wider in turn (`WIDEN`) while it is over `HOME_MOST` tiles. Null where the land
 * gives no home there: under `HOME_LEAST` tiles, or without what a home needs.
 */
function cutBy(
  land: Land,
  cell: Cell,
  along: Along,
  about: { readonly town: Town; readonly needs: Needs; readonly grounds: Uint8Array; readonly box: Box },
): { readonly keep: Uint8Array; readonly area: number } | null {
  const { w, h } = about.box;
  for (const widen of WIDEN) {
    const { keep, area } = pieceOf(land, cell, along, about, widen);
    if (area > HOME_MOST) continue;
    const holds = area >= HOME_LEAST && holdsNeeds(keep, about.grounds, w, h, area, about.needs);
    return holds ? { keep, area } : null;
  }
  return null;
}

/**
 * What the land gives a cell for a home before any lane is there, from the cell's ground (`read`,
 * the box of `cellBox`): how many tiles its home holds with every edge of it soft (0 where it gives
 * none so), and whether it may give one with lanes along its edges: whether its piece with no margin
 * at all holds what a home needs. A cell that may not gives none whatever lanes come.
 */
export function homeArea(
  land: Land,
  cell: Cell,
  town: Town,
  needs: Needs,
  read: Uint8Array,
): { readonly area: number; readonly may: boolean } {
  const box = boxOf(land, cell);
  const about = { town, needs, grounds: read, box };
  const soft = cutBy(land, cell, [], about);
  if (soft !== null) return { area: soft.area, may: true };
  const { keep, area } = pieceOf(land, cell, [], about, 0);
  const may = area > HOME_MOST || (area >= HOME_LEAST && holdsNeeds(keep, read, box.w, box.h, area, needs));
  return { area: 0, may };
}

/** What a home is cut by, beyond its cell: the town's lanes and which of them are laid and run along the cell's edges, the town, what a home needs, and the cell's ground before any lane. */
export interface Cutting {
  readonly lanes: Lanes;
  readonly laid: readonly Lane[];
  readonly along: Along;
  readonly town: Town;
  readonly needs: Needs;
  readonly read: Uint8Array;
}

/**
 * A cell's home parcel with its gate on a door's lane: cut from the cell's ground with the lanes
 * laid over it (`Cutting`), its way from its gate by the town's lanes. Null where the land gives no
 * home there by these lanes; "gateless" where it gives one that no gate on this door's lane
 * reaches, or whose box is over three times its area.
 */
function cutOn(land: Land, cell: Cell, door: Door, by: Cutting): Cut | "gateless" | null {
  const box = boxOf(land, cell);
  const grounds = laidOver(land, by.read.slice(), box, by.laid);
  const made = cutBy(land, cell, by.along, { town: by.town, needs: by.needs, grounds, box });
  if (made === null) return null;
  const gate = gateOf(made.keep, grounds, box, door.lane.points, by.needs.wood);
  if (gate === null) return "gateless";
  const about = {
    kind: "home",
    town: by.town.id,
    cut: { x: cell.x, y: cell.y },
    gate,
    way: by.lanes.wayFrom(door, gate),
  } as const;
  return tight(made.keep, box.x0, box.y0, box.w, box.h, made.area, about) ?? "gateless";
}

/**
 * The home parcel of a cell round a town, if the land gives one there, and its lanes with it: the
 * cell is cut by each door it may take in turn (`Lanes.doorsOf`, `cutOn`), a lane already along one
 * of its edges before one grown to it, until its parcel has a gate on one; that door is taken
 * (`Lanes.take`), and the parcel's way is from its gate by that door's lanes. Null where the land
 * gives no home there, or none whose gate a lane can reach. `read` is the cell's ground as the land
 * has it before any of this town's lanes is laid (the box of `cellBox`, read now where it is not
 * given).
 */
export function cutHome(land: Land, cell: Cell, lanes: Lanes, town: Town, needs: Needs, read?: Uint8Array): Cut | null {
  const { x0, y0, w, h } = cellBox(cell);
  const ground = read ?? groundsOf(land, x0, y0, w, h);
  for (const door of lanes.doorsOf(cell)) {
    const by = { lanes, laid: [...lanes.lanes, ...door.fresh], along: lanes.alongBy(cell, door), town, needs };
    const cut = cutOn(land, cell, door, { ...by, read: ground });
    if (cut === null || cut === "gateless") continue;
    lanes.take(door, cut);
    return cut;
  }
  return null;
}

/**
 * A home parcel with the holes wholly inside it given to it (`giveHoles`): those that are land a
 * parcel may hold, while it is no larger than a home may be and still half open ground. Read on the
 * cell's ground (`read`, before any lane) with the lanes the town keeps laid over it, as the land
 * will have them. Its gate, its way and its box are as they were; where it has no hole to be given,
 * it is the parcel it was.
 */
export function holedHome(
  land: Land,
  cell: Cell,
  cut: Cut,
  lanes: readonly Lane[],
  needs: Needs,
  read: Uint8Array,
): Cut {
  const box = boxOf(land, cell);
  const { parcel: p, outline } = cut;
  const grounds = laidOver(land, read.slice(), box, lanes);
  const keep = outline.paint(new Uint8Array(box.w * box.h), box.w, p.x - box.x0, p.y - box.y0);
  const { area, given } = giveHoles(keep, grounds, box.w, box.h, p.area, {
    most: HOME_MOST,
    parts: land.parts,
    needs,
  });
  if (given === 0) return cut;
  const about = { kind: p.kind, town: p.town, cut: p.cut, gate: p.gate, way: p.way };
  return tight(keep, box.x0, box.y0, box.w, box.h, area, about) ?? cut;
}

/**
 * A cell's home parcel cut with its gate on a door that is a lane already along one of its edges,
 * by the lanes given (`Cutting`: those laid, and those along its edges, the door's among them).
 * Null where the land gives no home there so, or none with a gate on that lane.
 */
export function recutHome(land: Land, cell: Cell, door: Door, by: Cutting): Cut | null {
  const cut = cutOn(land, cell, door, by);
  return cut === "gateless" ? null : cut;
}
