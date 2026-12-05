/**
 * The way by road. A town's lanes are a tree from its roads and its square, so the way from the
 * square to any home parcel's gate is known (`gateWay`: the parcel's own way, read backwards), and
 * so is the way from the square to the point of the lanes and roads nearest any place
 * (`networkWay`). The way from a place to a stop (`wayByRoad`) goes back along the one to where the
 * two part, and out along the other. A stop is a place the plan itself names: a home parcel's
 * gate, or a town's square.
 *
 * A page sends a character along it: it is the dotted way on the map, and what a character on foot
 * or on a vehicle follows by itself until its player steers. The plan keeps lanes to dry land and
 * roads to bridges, so a way of many hundreds of tiles never ends at a river.
 */
import type { Lane } from "./lanes.ts";
import type { Parcel } from "./parcels.ts";
import type { Plan } from "./plan.ts";
import type { Town } from "./towns.ts";

/** How far from a town's lanes and roads a place may be, in tiles, for the way by road to be joined from it: further, and the way there is straight across country. */
export const ROAD_REACH = 400;

/** A home parcel's gate (the parcel's id), or a town's square (the town's number). */
export interface Stop {
  readonly at: "gate" | "square";
  readonly n: number;
}

interface At {
  readonly x: number;
  readonly y: number;
}

/** And how far it is. */
function nearest(points: readonly At[], to: At): { readonly k: number; readonly far: number } {
  let [far, k] = [Number.POSITIVE_INFINITY, 0];
  points.forEach((p, i) => {
    const d = Math.hypot(p.x - to.x, p.y - to.y);
    if (d < far) [far, k] = [d, i];
  });
  return { k, far };
}

/** A town's own roads' points from one of them (`from`) to the end at the town's square. */
function byRoad(layout: Plan, town: Town, road: number, from: number): At[] {
  const found = layout.roads.find((r) => r.id === road);
  if (found === undefined) return [];
  const k = Math.min(found.points.length - 1, Math.max(0, from));
  return found.from === town.id ? found.points.slice(0, k + 1).toReversed() : found.points.slice(k);
}

/**
 * The way from a point of a lane (`lanes`, the town's; the lane, and its point `k`) to the town's
 * square, as tiles in the order they are walked from the lane: the lane to its nearer end, each lane
 * it branches from in turn from where it is joined, the road from where the last lane joins it, and
 * the square.
 */
function fromLane(layout: Plan, town: Town, lanes: readonly Lane[], lane: Lane, k: number): At[] {
  const out: At[] = lane.points.slice(k);
  let at = lane;
  for (let guard = 0; at.toLane >= 0 && guard <= lanes.length; guard++) {
    const next = lanes.find((l) => l.id === at.toLane);
    if (next === undefined) break;
    out.push(...next.points.slice(nearest(next.points, out.at(-1) ?? next.points[0] ?? town).k));
    at = next;
  }
  if (at.toRoad >= 0) out.push(...byRoad(layout, town, at.toRoad, at.at));
  out.push({ x: town.x, y: town.y });
  return out;
}

/**
 * The way to a home parcel's gate from its town's square, as tiles in the order they are walked: the
 * square, the road as far as the lane leaves it, each lane in turn from where it is joined, and the
 * gate. It is the parcel's own way (`Parcel.way`) read backwards. Only the gate for a parcel whose
 * town's part is not known, and nothing for one with no gate.
 */
export function gateWay(layout: Plan, site: Parcel): At[] {
  if (site.gate === null) return [];
  const town = layout.towns[site.town];
  const lanes = layout.townPartKnown(site.town)?.lanes ?? [];
  const first = site.way[0];
  const lane = first?.on === "lane" ? lanes.find((l) => l.id === first.id) : undefined;
  if (town === undefined || lane === undefined) return [site.gate];
  return [site.gate, ...fromLane(layout, town, lanes, lane, nearest(lane.points, site.gate).k)].toReversed();
}

/**
 * The way from a town's square to the point of its lanes and roads nearest a place, in the order it
 * is walked from the square; null where the town's part is not known, or nothing of them is within
 * `reach` tiles of the place.
 */
export function networkWay(layout: Plan, town: Town, from: At, reach: number = ROAD_REACH): At[] | null {
  const lanes = layout.townPartKnown(town.id)?.lanes;
  if (lanes === undefined) return null;
  let best: { readonly far: number; readonly way: () => At[] } = { far: reach, way: () => [] };
  for (const lane of lanes) {
    const { k, far } = nearest(lane.points, from);
    if (far < best.far) best = { far, way: () => fromLane(layout, town, lanes, lane, k) };
  }
  for (const road of layout.roads) {
    if (road.from !== town.id && road.to !== town.id) continue;
    const { k, far } = nearest(road.points, from);
    if (far < best.far) best = { far, way: () => [...byRoad(layout, town, road.id, k), { x: town.x, y: town.y }] };
  }
  const square = Math.hypot(town.x - from.x, town.y - from.y);
  if (square < best.far) return [{ x: town.x, y: town.y }];
  const way = best.way();
  return way.length === 0 ? null : way.toReversed();
}

/** Null for a stop the plan does not know. */
function toStop(layout: Plan, stop: Stop): { readonly town: Town; readonly way: At[] } | null {
  if (stop.at === "square") {
    const town = layout.towns[stop.n];
    return town === undefined ? null : { town, way: [{ x: town.x, y: town.y }] };
  }
  const site = layout.siteKnown(stop.n);
  const town = site === undefined ? undefined : layout.towns[site.town];
  if (site === undefined || town === undefined || site.kind !== "home" || site.gate === null) return null;
  return { town, way: gateWay(layout, site) };
}

/** A parcel's gate, or the middle of a town's square; null for a stop the plan does not know. */
export function stopTile(layout: Plan, stop: Stop): At | null {
  return toStop(layout, stop)?.way.at(-1) ?? null;
}

/**
 * The way by road from a place (in tiles) to a stop, as the tiles it passes in turn, the place
 * first: from the place to the lanes (the gate of the home parcel it is on, or else the point of
 * the lanes and roads nearest it), back along that way toward the square as far as the way to the
 * stop leaves it, and out along that to the stop. Null where there is no such way: the stop is not
 * known, the place is on the stop's own parcel, or it is further than `ROAD_REACH` from the lanes.
 */
export function wayByRoad(layout: Plan, from: At, stop: Stop): At[] | null {
  const to = toStop(layout, stop);
  if (to === null) return null;
  const on = layout.siteAt(Math.floor(from.x), Math.floor(from.y));
  if (on !== undefined && stop.at === "gate" && on.n === stop.n) return null;
  const home = on?.kind === "home" && on.gate !== null && on.town === to.town.id ? gateWay(layout, on) : null;
  const back = home ?? networkWay(layout, to.town, from);
  if (back === null) return null;
  let same = 0;
  while (
    same < back.length &&
    same < to.way.length &&
    back[same]?.x === to.way[same]?.x &&
    back[same]?.y === to.way[same]?.y
  )
    same++;
  // Back as far as the last tile the two ways share, then out.
  const out = same === 0 ? to.way : to.way.slice(same - 1);
  return [from, ...back.slice(same).toReversed(), ...out];
}
