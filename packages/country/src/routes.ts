/**
 * Ways on the old country's plan, for the old country's page: where a site meets the lanes and roads
 * (`meeting`), the roads between two towns (`roadsWay`), a drive's ends (`endOf`, `driveOf`) and a
 * way between two places (`placeWay`). A cart route is measured on the world's road graph instead
 * (`packages/world` `townWays`).
 */
import { gateWay, networkWay, type Parcel, type Plan, ROAD_REACH } from "@sequoia-leaf/land";

import { OUTPOST_SHARE, shareAt } from "./rule.ts";

/** A point, in tiles. */
type At = { readonly x: number; readonly y: number };

/** Tiles along a way of points (`routeWay`'s, say). */
export const along = (way: readonly At[]): number =>
  way.reduce(
    (sum, p, k) => (k === 0 ? 0 : sum + Math.hypot(p.x - (way[k - 1]?.x ?? p.x), p.y - (way[k - 1]?.y ?? p.y))),
    0,
  );

/** The town not yet settled nearest by road (`far`), or -1 for none. */
function nearest(far: ReadonlyMap<number, number>, done: ReadonlySet<number>): number {
  let at = -1;
  for (const [town, d] of far) if (!done.has(town) && (at < 0 || d < (far.get(at) ?? Infinity))) at = town;
  return at;
}

/** A road of the plan. */
type Road = Plan["roads"][number];

/**
 * The shortest chain of roads between two towns: its length in tiles, and each road's points in the
 * order walked from the first town; none where no chain of roads joins them.
 */
function byRoads(plan: Plan, from: number, to: number): { readonly length: number; readonly roads: At[][] } | null {
  const far = new Map<number, number>([[from, 0]]);
  // The road each town was last reached by, and from which town; each road's length, measured once.
  const via = new Map<number, { readonly road: Road; readonly from: number }>();
  const lengths = plan.roads.map((road) => along(road.points));
  const done = new Set<number>();
  for (let at = from; at >= 0 && at !== to; at = nearest(far, done)) {
    done.add(at);
    for (const [k, road] of plan.roads.entries()) {
      const next = road.from === at ? road.to : road.to === at ? road.from : -1;
      const d = (far.get(at) ?? 0) + (lengths[k] ?? 0);
      if (next < 0 || done.has(next) || d >= (far.get(next) ?? Infinity)) continue;
      far.set(next, d);
      via.set(next, { road, from: at });
    }
  }
  const length = far.get(to);
  return length === undefined ? null : { length, roads: chainOf(via, from, to) };
}

/** The roads from town `from` to town `to` as each was last reached by (`via`), each road's points in the order walked. */
function chainOf(
  via: ReadonlyMap<number, { readonly road: Road; readonly from: number }>,
  from: number,
  to: number,
): At[][] {
  const roads: At[][] = [];
  for (let at = to, step = via.get(to); at !== from && step !== undefined; at = step.from, step = via.get(at))
    roads.push(step.road.from === step.from ? [...step.road.points] : step.road.points.toReversed());
  return roads.toReversed();
}

/** Where a site's claim stands: a home site's gate, any other's middle (as a claim keeps it). */
const doorOf = (p: Parcel): At => p.gate ?? { x: p.x + Math.floor(p.w / 2), y: p.y + Math.floor(p.h / 2) };

/** The town whose lanes and roads a site meets: a home site's own, any other the town nearest its door; -1 for a site the plan does not know. */
export function townOfSite(plan: Plan, n: number): number {
  const p = plan.siteKnown(n);
  if (p === undefined) return -1;
  if (p.kind === "home") return p.town;
  const door = doorOf(p);
  let best = -1;
  for (const t of plan.towns)
    if (
      best < 0 ||
      Math.hypot(t.x - door.x, t.y - door.y) <
        Math.hypot((plan.towns[best]?.x ?? 0) - door.x, (plan.towns[best]?.y ?? 0) - door.y)
    )
      best = t.id;
  return best;
}

/** Where a site meets the lanes and roads (`townOfSite`'s town), as the way from that town's square to its door; none where it is not known. */
export function meeting(plan: Plan, n: number): { readonly town: number; readonly way: readonly At[] } | null {
  const p = plan.siteKnown(n);
  const town = plan.towns[townOfSite(plan, n)];
  if (p === undefined || town === undefined) return null;
  if (p.kind === "home" && p.gate === null) return null;
  const way = p.kind === "home" ? gateWay(plan, p) : networkWay(plan, town, doorOf(p), Infinity);
  if (way === null) return null;
  // Every way starts at its town's square, whatever lanes the plan has laid toward the site.
  const square = { x: town.x, y: town.y };
  const from = way[0]?.x === square.x && way[0]?.y === square.y ? way : [square, ...way];
  return { town: town.id, way: p.kind === "home" ? from : [...from, doorOf(p)] };
}

/** Where two ways from one square part: the place of their last shared point (0 where they share none). */
function parting(a: readonly At[], b: readonly At[]): number {
  let same = 0;
  while (same < a.length && same < b.length && a[same]?.x === b[same]?.x && a[same]?.y === b[same]?.y) same++;
  return Math.max(0, same - 1);
}

/** Points in turn, each once: legs joined end to end. */
function joined(legs: readonly (readonly At[])[]): At[] {
  const way: At[] = [];
  for (const p of legs.flat()) {
    const last = way.at(-1);
    if (last === undefined || last.x !== p.x || last.y !== p.y) way.push(p);
  }
  return way;
}

/** A drive's end at a site (`endOf`): the town whose lanes and roads it meets, and its way's length to that town's square, in tiles. */
export interface End {
  readonly town: number;
  readonly length: number;
}

/** Where a site meets its town's lanes and roads (`meeting`), as a drive's end (`End`); none where it is not known. */
export function endOf(plan: Plan, n: number): End | null {
  const m = meeting(plan, n);
  return m === null ? null : { town: m.town, length: along(m.way) };
}

/**
 * A drive between two sites of different towns, from their ends (`endOf`) and the roads between their
 * towns (`roadsBetween`): its lanes (the end legs, each rounded down) and its roads (the rest of the
 * route's length, rounded up as `routeLength` rounds it), exactly as `legsOf` says it, worked out from
 * a site and a pair of towns alone, so it can be kept for every site once and said at once.
 */
export function driveOf(from: End, to: End, roads: number): { readonly lanes: number; readonly roads: number } {
  const total = Math.ceil(from.length + roads + to.length);
  const [out, into] = [Math.floor(from.length), Math.floor(to.length)];
  return { lanes: out + into, roads: total - out - into };
}

/** The roads between two towns, from the first's square to the second's, from the plan's base alone: the shortest chain (`routeLength`'s); the square alone for one town; none where no chain of roads joins them. */
export function roadsWay(plan: Plan, fromTown: number, toTown: number): readonly At[] | null {
  const town = plan.towns[fromTown];
  if (town === undefined || plan.towns[toTown] === undefined) return null;
  if (fromTown === toTown) return [{ x: town.x, y: town.y }];
  const roads = byRoads(plan, fromTown, toTown);
  return roads === null ? null : joined(roads.roads);
}

/**
 * Where a place (tiles) meets the lanes and roads: the town whose lanes, or roads from it, come nearest
 * it within `reach` tiles (its square, where that is nearer: `networkWay`), and the way from that town's
 * square to that point. None where no town whose part is known has any within reach.
 */
export function placeMeeting(
  plan: Plan,
  at: At,
  reach: number = ROAD_REACH,
): { town: number; way: readonly At[] } | null {
  let best: { town: number; way: readonly At[]; far: number; square: number } | null = null;
  for (const t of plan.towns) {
    // A point as near from two towns (a road's end, which is the other's square): the town nearer it is the one met.
    const way = networkWay(plan, t, at, (best?.far ?? reach) + 1e-6);
    const end = way?.at(-1);
    if (way === null || end === undefined) continue;
    const [far, square] = [Math.hypot(end.x - at.x, end.y - at.y), Math.hypot(t.x - at.x, t.y - at.y)];
    if (best === null || far < best.far || (far === best.far && square < best.square))
      best = { town: t.id, way: joined([way]), far, square };
  }
  return best === null ? null : { town: best.town, way: best.way };
}

/** Where a place one is going to (tiles) meets its own town's lanes and roads, however far (the town whose square is nearest it, `squareNearest`): none where that town's part has not come. */
function meetingAt(plan: Plan, at: At): { town: number; way: readonly At[] } | null {
  const town = plan.towns[squareNearest(plan, at)];
  const way = town === undefined ? null : networkWay(plan, town, at, Number.POSITIVE_INFINITY);
  return town === undefined || way === null ? null : { town: town.id, way: joined([way]) };
}

/** The town whose square is nearest a place (tiles): the one it will meet once its part comes; -1 for none. */
function squareNearest(plan: Plan, at: At): number {
  let best = -1;
  for (const t of plan.towns) {
    const was = plan.towns[best];
    if (was === undefined || Math.hypot(t.x - at.x, t.y - at.y) < Math.hypot(was.x - at.x, was.y - at.y)) best = t.id;
  }
  return best;
}

/**
 * The way by lanes and roads between two places, in three legs as a route's are (`routeLegs`), each
 * beginning where the one before it ends: from the point of the lanes and roads nearest the first
 * (`placeMeeting`) to where it joins the roads between the towns, those roads (the shortest chain,
 * `routeLength`'s), and from where they leave them to the point nearest the second. A site at the
 * end (`to` its number) is met as a cart meets it (`meeting`): its door, by its town's lanes. Where a
 * leg would go to a town's square and back along the same road, it goes on along it instead; within
 * one town, the two ways go back only as far as they part, as a route's do. The last leg is none
 * where the far town's part has not come: the way ends at its square, to be looked on from there.
 * None where the first place meets no lanes or roads within `reach` tiles, or no chain of roads
 * joins the towns. Driven by the pony trap (`figure/route.ts`), and counted on the cards that offer a drive.
 */
export function placeWay(plan: Plan, from: At, to: At | number, reach: number = ROAD_REACH): PlaceWay | null {
  const site = typeof to === "number";
  const b = site ? once(meeting(plan, to)) : meetingAt(plan, to);
  const town = b?.town ?? (site ? townOfSite(plan, to) : squareNearest(plan, to));
  // Of the towns whose lanes or roads come about as near the first place as the nearest do (`MEET_SLACK`):
  // the shortest way in all, the way to where it meets them counted too (a site at a town's edge may lie
  // nearest the next town's road, and going by that town's square would be the long way round). Never a
  // town met further off: the way there is not by lanes, and may be over water.
  let [best, long] = [null as PlaceWay | null, Number.POSITIVE_INFINITY];
  // At a site's gate, met as Leaf measures a drive from the site (`meeting`): its own way in, not the lane nearest.
  const gate = gateSiteAt(plan, from);
  const own = gate === null ? null : once(meeting(plan, gate));
  const met = [...(own === null ? [] : [{ ...own, far: 0 }]), ...placeMeetings(plan, from, reach)];
  const least = Math.min(...met.map((m) => m.far));
  for (const a of met.filter((m) => m.far <= least + MEET_SLACK)) {
    const way = wayFrom(plan, a, b, town);
    const all =
      way === null ? Number.POSITIVE_INFINITY : a.far + along(way.out) + along(way.roads) + along(way.in ?? []);
    if (all < long) [best, long] = [way, all];
  }
  return best;
}

/**
 * A site's meeting way with no point twice running (a square the way starts at, and the network's way
 * from it, both): as the road chain has them (`joined`), so where the two part is where they really
 * part (`parting`), and the way does not go on to the square and back to the junction before it.
 */
function once<T extends { readonly way: readonly At[] }>(m: T | null): T | null {
  return m === null ? null : { ...m, way: joined([m.way]) };
}

/** How much further than the nearest a town's lanes or roads may be met for `placeWay` to weigh them, in tiles. */
const MEET_SLACK = 32;
/** How near a site's gate a place is at it, in tiles (`gateSiteAt`): the trap standing at the gate. */
const AT_GATE = 3;

/** The site whose gate a place (tiles) is at, within `AT_GATE`; none where it is at none. */
function gateSiteAt(plan: Plan, at: At): number | null {
  for (const s of plan.sitesIn(at.x - AT_GATE, at.y - AT_GATE, at.x + AT_GATE + 1, at.y + AT_GATE + 1))
    if (s.gate !== null && Math.hypot(s.gate.x - at.x, s.gate.y - at.y) <= AT_GATE) return s.n;
  return null;
}

/** Where a place (tiles) meets each town's lanes and roads within `reach` tiles (`networkWay`): the town, the way from its square to that point, and how far the place is from it. */
function placeMeetings(plan: Plan, at: At, reach: number): { town: number; way: readonly At[]; far: number }[] {
  const out: { town: number; way: readonly At[]; far: number }[] = [];
  for (const t of plan.towns) {
    const way = networkWay(plan, t, at, reach);
    const end = way?.at(-1);
    if (way !== null && end !== undefined)
      out.push({ town: t.id, way: joined([way]), far: Math.hypot(end.x - at.x, end.y - at.y) });
  }
  return out;
}

/** The way from where a place meets one town's lanes and roads (`a`) to where the second meets its own (`b`, of `town`): `placeWay`'s legs. */
function wayFrom(
  plan: Plan,
  a: { town: number; way: readonly At[] },
  b: { town: number; way: readonly At[] } | null,
  town: number,
): PlaceWay | null {
  if (b !== null && a.town === b.town) {
    const at = parting(a.way, b.way);
    const meet = a.way[at] ?? { x: 0, y: 0 };
    return { out: a.way.slice(at).toReversed(), roads: [meet], in: b.way.slice(at), towns: [a.town, b.town] };
  }
  const roads = town < 0 ? null : byRoads(plan, a.town, town);
  if (roads === null) return null;
  const chain = joined(roads.roads);
  const out = parting(a.way, chain);
  const into = b === null ? 0 : parting(b.way, chain.toReversed());
  // Both on one road, the second behind the first: back along it from one to the other.
  const [on, off] = [out, chain.length - 1 - into];
  return {
    out: a.way.slice(out).toReversed(),
    roads: on <= off ? chain.slice(on, off + 1) : chain.slice(off, on + 1).toReversed(),
    in: b === null ? null : b.way.slice(into),
    towns: [a.town, town],
  };
}

/** A way by lanes and roads between two places (`placeWay`): its legs, and the towns at either end; the last leg none until the far town's part comes. */
export interface PlaceWay {
  readonly out: readonly At[];
  readonly roads: readonly At[];
  readonly in: readonly At[] | null;
  readonly towns: readonly [number, number];
}

/**
 * The share of an outpost in a town (`OUTPOST_SHARES`), by the length of the roads between the
 * capital's square and the town's (`roadsWay`, the plan's base alone): the nearest band's where no road
 * joins them.
 */
export function outpostShare(plan: Plan, town: number): number {
  const way = roadsWay(plan, 0, town);
  return way === null ? OUTPOST_SHARE : shareAt(along(way));
}
