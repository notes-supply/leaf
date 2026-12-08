/**
 * The lines of the plan's roads and lanes near a place, for driving (`trap.ts`): which line the trap is
 * on or beside, which way that line goes there, and a point along it a little ahead. The lines are the
 * plan's own (`packages/land`: a road's points from town to town, a lane's from its far end), in the
 * page's pixels; a road is laid `ROAD_HALF` tiles either side of its line, a lane `LANE_HALF`, each
 * with a ragged edge.
 *
 * The region's lines are kept by cells of the country (`regionLines`), found the first time a place in
 * a cell is asked about, and found again once more of the plan has come (a town's part brings its
 * lanes). A test may give lines of its own (`linesOf`).
 */
import { LANE_EDGE, LANE_HALF, type Region, ROAD_COVER, ROAD_EDGE, ROAD_HALF } from "@sequoia-leaf/land";

import { fromCountry, toCountry } from "../origin.ts";

/** Pixels of the art to a tile, and tiles to a cell of the lines' index. */
const PX = 16;
const CELL = 64;

/**
 * A road or a lane: what it is in the plan (`road:<road's id>`, `lane:<town's id>:<its lane>`, the
 * same however often the lines are laid out again), its points in the page's pixels, and how far either
 * side of its line it is laid, with its edge, in pixels.
 */
export interface Line {
  readonly id: string;
  readonly kind: "road" | "lane";
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly half: number;
}

/** A line near a place: which, the stretch of it, how far the place is from it, and the way it goes there (a pixel long). */
export interface Near {
  readonly line: Line;
  readonly k: number;
  readonly far: number;
  readonly ux: number;
  readonly uy: number;
  /** The place's foot on the line. */
  readonly x: number;
  readonly y: number;
}

/** The lines near places. */
export interface Lines {
  /** Every line with a stretch within `r` pixels of a place, by its nearest stretch, nearest first. */
  near(x: number, y: number, r: number): Near[];
}

/** How a road's and a lane's breadth is told: half of it, and its ragged edge, in pixels. */
export const HALVES = { road: (ROAD_HALF + ROAD_EDGE) * PX, lane: (LANE_HALF + LANE_EDGE) * PX } as const;

/** The nearest stretch of a line to a place. */
function nearestOn(line: Line, x: number, y: number): Near | null {
  let best: Near | null = null;
  for (let k = 0; k + 1 < line.points.length; k++) {
    const [a, b] = [line.points[k], line.points[k + 1]];
    if (a === undefined || b === undefined) continue;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = Math.hypot(dx, dy);
    if (long < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (long * long)));
    const [fx, fy] = [a.x + dx * t, a.y + dy * t];
    const far = Math.hypot(x - fx, y - fy);
    if (best === null || far < best.far) best = { line, k, far, ux: dx / long, uy: dy / long, x: fx, y: fy };
  }
  return best;
}

/** Lines of a test's own, in the page's pixels. */
export function linesOf(lines: readonly Line[]): Lines {
  return {
    near: (x, y, r) =>
      lines
        .map((l) => nearestOn(l, x, y))
        .filter((n): n is Near => n !== null && n.far <= r)
        .toSorted((a, b) => a.far - b.far),
  };
}

/** A point `ahead` pixels along a line from a place's foot on it, going the way `sign` says (1 along its points, -1 back). */
export function along(n: Near, ahead: number, sign: 1 | -1): { x: number; y: number } {
  const pts = n.line.points;
  let [at, rest, k] = [{ x: n.x, y: n.y }, ahead, sign > 0 ? n.k + 1 : n.k];
  for (let q = pts[k]; q !== undefined; q = pts[k]) {
    const d = Math.hypot(q.x - at.x, q.y - at.y);
    if (d >= rest) return { x: at.x + ((q.x - at.x) * rest) / d, y: at.y + ((q.y - at.y) * rest) / d };
    [rest, at, k] = [rest - d, q, k + sign];
  }
  // Past its end, on the way its last stretch goes.
  return { x: at.x + n.ux * sign * rest, y: at.y + n.uy * sign * rest };
}

/** How near the line it went out on a line comes back to be coming back along it, in the line's units (tiles): a tile and a half. */
const ALONG = 1.5;
/** A turn sharper than this (radians) at a point of a line turns back: a spike's tip, or a sharp bend. */
const TURNS_BACK = (2 * Math.PI) / 3;

/** Whether a place lies back along a stretch of a line from its end, within `ALONG` of it. */
function backAlong(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  if (long < 1e-9) return false;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / long;
  return t <= 1 && Math.hypot(p.x - (a.x + dx * Math.max(0, t)), p.y - (a.y + dy * Math.max(0, t))) <= ALONG;
}

/** How far a place is from a stretch of a line. */
function fromStretch(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const t = long < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * Whether the straight line across a tip (`a` to `c`, over `b`) lies on the ground laid over the two
 * stretches it cuts off (within `ROAD_COVER` of them, as a road's ground is laid: `laying.ts`), looked at
 * every half tile: the line out and back laid as one patch of road, not two strips with ground between.
 */
function oneRoad(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) * 2));
  for (let k = 0; k <= n; k++) {
    const p = { x: a.x + ((c.x - a.x) * k) / n, y: a.y + ((c.y - a.y) * k) / n };
    if (Math.min(fromStretch(p, a, b), fromStretch(p, b, c)) > ROAD_COVER) return false;
  }
  return true;
}

/**
 * A line as it is driven along: the plan's points without its spikes. A spike is a line that turns back
 * on the line it went out on (a lane followed to its end past where the next one meets it, and back:
 * `byroad.ts`; a road's line laid out and back over one patch of road): its tip is passed over where the
 * line comes back along the stretch it went out on, or turns back over ground laid as one road with it
 * (`oneRoad`). A bend, however sharp, between two ways that part over other ground is kept: it is driven,
 * braked for and turned.
 */
export function unspiked<P extends { readonly x: number; readonly y: number }>(points: readonly P[]): P[] {
  const out: P[] = [];
  const tip = (p: P, a: P, b: P): boolean => {
    const t = Math.atan2(p.y - b.y, p.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    const back = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > TURNS_BACK;
    return backAlong(p, a, b) || (back && oneRoad(a, b, p));
  };
  for (const p of points) {
    for (let a = out.at(-2), b = out.at(-1); a !== undefined && b !== undefined && tip(p, a, b);) {
      out.pop();
      [a, b] = [out.at(-2), out.at(-1)];
    }
    out.push(p);
  }
  return out;
}

/** The region's roads and lanes, kept by the cells of the country their stretches cross, in the page's pixels: laid out again when more of the plan has come, or the page's places move. */
export function regionLines(region: Region): Lines {
  const kept: { towns: number; at: { x: number; y: number }; cells: Map<number, Line[]> } = {
    towns: -1,
    at: { x: Number.NaN, y: 0 },
    cells: new Map(),
  };
  const cells = (): Map<number, Line[]> => {
    const at = toCountry(0, 0);
    const towns = region.layout.townParts;
    if (towns.length === kept.towns && at.x === kept.at.x && at.y === kept.at.y) return kept.cells;
    Object.assign(kept, { towns: towns.length, at, cells: laidOut(region) });
    return kept.cells;
  };
  return {
    near(x, y, r) {
      const c = toCountry(x, y);
      const [cx, cy] = [Math.floor(c.x / (CELL * PX)), Math.floor(c.y / (CELL * PX))];
      const seen = new Set<Line>();
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) for (const l of cells().get(keyOf(cx + dx, cy + dy)) ?? []) seen.add(l);
      return linesOf([...seen]).near(x, y, r);
    },
  };
}

const keyOf = (cx: number, cy: number): number => cy * 4096 + cx;

/** Every road and lane known, by the cells their stretches cross. */
function laidOut(region: Region): Map<number, Line[]> {
  const out = new Map<number, Line[]>();
  const lay = (id: string, kind: Line["kind"], pts: readonly { x: number; y: number }[], half: number): void => {
    const line: Line = {
      id,
      kind,
      points: unspiked(pts).map((p) => fromCountry(p.x * PX + PX / 2, p.y * PX + PX / 2)),
      half,
    };
    const keys = new Set<number>();
    for (let k = 0; k + 1 < pts.length; k++) {
      const [a, b] = [pts[k], pts[k + 1]];
      if (a === undefined || b === undefined) continue;
      for (let cy = Math.floor(Math.min(a.y, b.y) / CELL); cy <= Math.floor(Math.max(a.y, b.y) / CELL); cy++)
        for (let cx = Math.floor(Math.min(a.x, b.x) / CELL); cx <= Math.floor(Math.max(a.x, b.x) / CELL); cx++)
          keys.add(keyOf(cx, cy));
    }
    for (const key of keys) {
      const list = out.get(key);
      if (list === undefined) out.set(key, [line]);
      else list.push(line);
    }
  };
  for (const road of region.layout.roads) lay(`road:${road.id}`, "road", road.points, HALVES.road);
  for (const town of region.layout.townParts)
    town.lanes.forEach((lane, k) => lay(`lane:${town.town}:${k}`, "lane", lane.points, HALVES.lane));
  return out;
}
