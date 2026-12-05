/**
 * How a road gets over the land where it is walked out (`roads.ts`): whether it may run straight
 * from one point to another (`dry`), and where a river is in the way, how it crosses (`crossing`): at
 * a ford where the river is shallow all the way across, else on a bridge straight across it,
 * east-west or north-south, no longer than `BRIDGE_MOST` from its first wet tile to its last, as
 * wide as the road, landing on dry ground at both ends.
 */
import { P } from "./cover.ts";
import { dryAlong, surelyDry, tilesNear } from "./dry.ts";
import type { Land } from "./land.ts";
import { cosine, sine } from "./noise.ts";

/** In tiles. */
export interface Pt {
  readonly x: number;
  readonly y: number;
}

/** Where a road crosses a river: a bridge or a ford, from one of its points (`from`, by its place in the road) to the next. */
export interface Crossing {
  readonly kind: "bridge" | "ford";
  readonly from: number;
}

/** Tiles; how far its edges wander beyond that; and so how far either side of its line it covers. */
export const ROAD_HALF = 1.7;
export const ROAD_EDGE = 0.65;
export const ROAD_COVER = ROAD_HALF + ROAD_EDGE;
/** On land. */
export const STRIDE = 24;
/** From its first wet tile to its last. */
export const BRIDGE_MOST = 72;
/** Whether a road may run straight from one point to another: every tile it covers dry and no rock face, surely or tile by tile. */
export function dry(land: Land, a: Pt, b: Pt): boolean {
  return surelyDry(land, a.x, a.y, b.x, b.y, ROAD_COVER) || dryAlong(land, a.x, a.y, b.x, b.y, ROAD_COVER);
}

/** The tiles across a road's width at a place along a way `dx`, `dy` (a step along a row or a column): what a bridge or a ford covers there. */
function across(x: number, y: number, dx: number, dy: number): Pt[] {
  const out: Pt[] = [];
  for (let k = -Math.ceil(ROAD_COVER); k <= Math.ceil(ROAD_COVER); k++)
    out.push({ x: Math.round(x) + (dy !== 0 ? k : 0), y: Math.round(y) + (dx !== 0 ? k : 0) });
  return out;
}

/**
 * A crossing from a place the way a road would go (`a`, in radians), if a river is in the way: a
 * ford where the road can go straight on over shallows only, else a bridge straight across, along
 * the row or the column nearest the road's way. Gives the points it adds and its kind, or null.
 */
export function crossing(land: Land, p: Pt, a: number): { readonly end: Pt; readonly kind: Crossing["kind"] } | null {
  const ford = fordFrom(land, p, a);
  if (ford !== null) return { end: ford, kind: "ford" };
  const quarter = Math.PI / 2;
  const nearest = Math.round(a / quarter) * quarter;
  for (const way of [nearest, nearest + (a > nearest ? quarter : -quarter)]) {
    const bridge = bridgeFrom(land, p, Math.round(cosine(way)), Math.round(sine(way)));
    if (bridge !== null) return { end: bridge, kind: "bridge" };
  }
  return null;
}

/** A ford from a place straight on the way `a`: over water that is shallows all the way across, to the place within two strides where the road covers dry ground all round again. Gives that end, or null. */
function fordFrom(land: Land, p: Pt, a: number): Pt | null {
  const [dx, dy] = [cosine(a), sine(a)];
  for (let d = 4; d <= STRIDE * 2; d += 2) {
    // The end rounded to the tile first, and the stretch to it looked along as it will be laid.
    const q = { x: Math.round(p.x + dx * d), y: Math.round(p.y + dy * d) };
    if (!dryOrShallows(land, p, q)) return null;
    if (
      !dryAlong(land, p.x, p.y, q.x, q.y, ROAD_COVER) &&
      dryAlong(land, q.x - dx * 2, q.y - dy * 2, q.x, q.y, ROAD_COVER)
    )
      return q;
  }
  return null;
}

/** Whether every tile a road covers from one point to another is dry land, or shallows: no deep water and no rock face. */
function dryOrShallows(land: Land, a: Pt, b: Pt): boolean {
  for (const [x, y] of tilesNear(a.x, a.y, b.x, b.y, ROAD_COVER)) {
    const part = land.part(x, y);
    if (part === P.water || part === P.face) return false;
  }
  return true;
}

/** What a row across a road's width is: dry, wet (water or shallows), or a rock face somewhere in it. */
function rowAt(land: Land, x: number, y: number, dx: number, dy: number): "dry" | "wet" | "face" {
  let wet = false;
  for (const t of across(x, y, dx, dy)) {
    const part = land.part(t.x, t.y);
    if (part === P.face) return "face";
    wet ||= part === P.water || part === P.shallows;
  }
  return wet ? "wet" : "dry";
}

/**
 * A bridge from a place along a row or a column (`dx`, `dy`, one of them 0), the place being dry
 * with the ground round it: straight across, as wide as the road, over water met within a stride,
 * no longer than `BRIDGE_MOST` from its first wet row to its last, on to the place beyond where the
 * road covers dry ground all round again (`ROAD_COVER` and a row past the last wet row). Gives that
 * end, or null.
 */
function bridgeFrom(land: Land, p: Pt, dx: number, dy: number): Pt | null {
  const clear = Math.ceil(ROAD_COVER) + 1;
  let [first, last] = [-1, -1];
  for (let d = 1; d <= STRIDE + BRIDGE_MOST + clear; d++) {
    const row = rowAt(land, p.x + dx * d, p.y + dy * d, dx, dy);
    if (row === "face") return null;
    if (row === "wet") {
      if (first < 0) first = d;
      last = d;
      if (last - first + 1 > BRIDGE_MOST) return null;
    } else if (first >= 0 && d - last >= clear) return { x: p.x + dx * d, y: p.y + dy * d };
    else if (first < 0 && d > STRIDE) return null;
  }
  return null;
}
