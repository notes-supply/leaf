/**
 * A cart route's way and length (`docs/COUNTRY.md` 10): the plan's road distance between where two sites meet
 * the lanes and roads, worked out once, when the route is made or its home moves, and kept in the
 * player's state, so the Works' rules never read the plan. Where a site meets them (`meeting`): a home
 * site at its gate, by the way its town's lanes lead to it; any other site a home may stand on (the
 * capital's second-kind sites, which have no gate) at its middle, where its claim and mark stand, by
 * the nearest point of the nearest town's lanes and roads. Within one town, from one to the other along
 * those ways where they part; between towns, the way to the first town's square, the shortest chain
 * of the base's roads to the other town, and the way out to the second site. In tiles, rounded up;
 * none where a site, its town's ways or a road between the towns is not known.
 */
import { gateWay, networkWay, type Parcel, type Plan, ROAD_REACH, SECOND_REACH, WIDE } from "@sequoia-leaf/land";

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

/**
 * How far from the square of the town it meets (`townOfSite`) a site's way into the lanes and roads
 * (`meeting`) may lie, in tiles, for every site a home or an outpost may stand on: no point of a
 * route's end leg lies further. A home site lies within its town's `home` reach (2,500 tiles at most);
 * every tile of a second-kind site within `SECOND_REACH` of a town (its kind's zone, `zoneAt`), the
 * nearest of which is the one it meets, and its middle, its door, within a cell of its kind's grid
 * (`WIDE.second.step`) of that. On the baked country (41 towns; every home site, and every
 * second-kind site of the capital's) the furthest point of any such way is 5,098 tiles from its
 * town's square; a test holds each kind of site to it (`apps/works` `carts/kept.test.ts`).
 */
export const SITE_REACH = SECOND_REACH + WIDE.second.step;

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

/** A route's walk in its three legs (`routeLegs`), each as points, with each leg's length in tiles as it lies in the plan, and the towns whose roads it runs between. */
interface Walk {
  readonly out: At[];
  readonly roads: At[][];
  readonly in: At[];
  readonly lengths: readonly [number, number, number];
  readonly towns: readonly [number, number];
}

/**
 * A route's walk between two sites (`meeting`'s ways), in legs: back along the first site's way from
 * its door to its town's square, the roads between their towns, and out along the second's from its
 * town's square to its door; within one town, back along the first as far as the two part, no roads,
 * and out along the second from there. Each leg is measured as it lies in the plan. A leg ends where
 * the next begins: ways start at their town's square and the plan's roads end at theirs.
 */
function walkOf(plan: Plan, from: number, to: number): Walk | null {
  const [a, b] = [meeting(plan, from), meeting(plan, to)];
  if (a === null || b === null || from === to) return null;
  const towns = [a.town, b.town] as const;
  if (a.town === b.town) {
    const at = parting(a.way, b.way);
    const [out, on] = [a.way.slice(at), b.way.slice(at)];
    return { out: out.toReversed(), roads: [], in: on, lengths: [along(out), 0, along(on)], towns };
  }
  const roads = byRoads(plan, a.town, b.town);
  if (roads === null) return null;
  const lengths = [along(a.way), roads.length, along(b.way)] as const;
  return { out: a.way.toReversed(), roads: roads.roads, in: [...b.way], lengths, towns };
}

/** A walk's length in tiles, rounded up as a state keeps it: its legs' added in the order walked. */
const lengthOf = ({ lengths: [out, roads, into] }: Walk): number => Math.ceil(out + roads + into);

/** Points in turn, each once: legs joined end to end. */
function joined(legs: readonly (readonly At[])[]): At[] {
  const way: At[] = [];
  for (const p of legs.flat()) {
    const last = way.at(-1);
    if (last === undefined || last.x !== p.x || last.y !== p.y) way.push(p);
  }
  return way;
}

/** A route's length between two sites of a plan whose towns' parts are added (`townOfSite`), in tiles: its walk's (`routeWay`); none where it cannot be worked out. */
export function routeLength(plan: Plan, from: number, to: number): number | null {
  const walk = walkOf(plan, from, to);
  return walk === null ? null : lengthOf(walk);
}

/**
 * A route's way between two sites, as the points its carts pass in turn, from the first site's door
 * to the second's: the walk its length is measured along (`routeLength`), each point once. Where a
 * cart is on it, `pointAlong`. None where its length is none.
 */
export function routeWay(plan: Plan, from: number, to: number): readonly At[] | null {
  const walk = walkOf(plan, from, to);
  return walk === null ? null : joined([walk.out, ...walk.roads, walk.in]);
}

/**
 * A route's way in its three legs, each as points and each beginning where the one before it ends:
 * out of the first site to where it meets the roads between the towns (its town's square; in one
 * town, where the two sites' ways part), the roads between the towns (the square alone in one town),
 * and from there into the second site. Joined, they are `routeWay`. Between towns, each can be had
 * from what it needs alone: an end leg from its town's part (`endWay`), the roads from the plan's
 * base (`roadsWay`, by the towns `routeLegs`' lengths name). None where the length is none.
 */
export function routeLegs(
  plan: Plan,
  from: number,
  to: number,
): { readonly out: readonly At[]; readonly roads: readonly At[]; readonly in: readonly At[] } | null {
  const walk = walkOf(plan, from, to);
  if (walk === null) return null;
  const meet = walk.out.at(-1) ?? { x: 0, y: 0 };
  return { out: walk.out, roads: walk.roads.length === 0 ? [meet] : joined(walk.roads), in: walk.in };
}

/**
 * A route's three legs' lengths in whole tiles (out, the roads, in), adding up to its length
 * (`routeLength`): each end leg's length rounded down, the roads leg the rest (in one town, the up to
 * two tiles rounding leaves, at the point the two ways part). And the towns at either end, whose
 * roads it runs between (`townOfSite`). What a site's mark sends with a route, so that a page holding
 * neither town's part still has a cart on the roads where it is: `roadsWay` between those towns,
 * from the out leg's length on. None where the length is none.
 */
export function legsOf(
  plan: Plan,
  from: number,
  to: number,
): { readonly legs: readonly [number, number, number]; readonly towns: readonly [number, number] } | null {
  const walk = walkOf(plan, from, to);
  if (walk === null) return null;
  const [out, into] = [Math.floor(walk.lengths[0]), Math.floor(walk.lengths[2])];
  return { legs: [out, lengthOf(walk) - out - into, into], towns: walk.towns };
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

/** The roads' length between two towns' squares, the shortest chain (`byRoads`, as a route goes); none where no chain joins them. */
export const roadsBetween = (plan: Plan, from: number, to: number): number | null =>
  byRoads(plan, from, to)?.length ?? null;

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

/** The way out of a site to its town's square, from its door, by its town's lanes (`meeting`): a route's end leg between towns, from that town's part alone; read backwards, the way in. None where it is not known. */
export function endWay(plan: Plan, site: number): readonly At[] | null {
  return meeting(plan, site)?.way.toReversed() ?? null;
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
 * A way of points measured once, for many points on it (`pointOn`): how far along it each point is, in
 * tiles, each step added in turn as `along` adds them (the first 0, the last its length). A page
 * keeps one for each route it draws carts on, where finding a point is then a search, not a walk.
 */
export interface Measured {
  readonly way: readonly At[];
  readonly at: Float64Array;
  readonly length: number;
}

/** Measures a way (`Measured`). */
export function measure(way: readonly At[]): Measured {
  const at = new Float64Array(Math.max(1, way.length));
  for (let k = 1; k < way.length; k++) {
    const [p, q] = [way[k - 1], way[k]];
    at[k] = (at[k - 1] ?? 0) + (p && q ? Math.hypot(q.x - p.x, q.y - p.y) : 0);
  }
  return { way, at, length: at[way.length - 1] ?? 0 };
}

/**
 * The point `t` of a measured way (0 its first, 1 its last), in tiles, and `k`, the point that ends
 * the step it is on (so the way goes from point `k - 1` to point `k` there). At the end of a step,
 * that step's end point itself.
 */
export function pointOn(m: Measured, t: number): At & { readonly k: number } {
  const { way, at } = m;
  const first = way[0] ?? { x: 0, y: 0 };
  const far = Math.min(1, Math.max(0, t)) * m.length;
  // The first step that ends as far along as the point or further.
  let [lo, hi] = [1, way.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((at[mid] ?? 0) < far) lo = mid + 1;
    else hi = mid;
  }
  for (let k = lo; k < way.length; k++) {
    const [p, q] = [way[k - 1] ?? first, way[k] ?? first];
    const [left, step] = [far - (at[k - 1] ?? 0), (at[k] ?? 0) - (at[k - 1] ?? 0)];
    if (left === step) return { x: q.x, y: q.y, k };
    if (left < step && step > 0)
      return { x: p.x + ((q.x - p.x) * left) / step, y: p.y + ((q.y - p.y) * left) / step, k };
  }
  const last = way.at(-1) ?? first;
  return { x: last.x, y: last.y, k: Math.max(1, way.length - 1) };
}

/** The point `t` of the way along a way of points (0 its first, 1 its last), in tiles: `pointOn` the way measured. */
export function pointAlong(way: readonly At[], t: number): At {
  const { x, y } = pointOn(measure(way), t);
  return { x, y };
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
