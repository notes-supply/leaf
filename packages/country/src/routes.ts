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
import { gateWay, networkWay, type Parcel, type Plan } from "@sequoia-leaf/land";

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

/**
 * A route's walk between two sites (`meeting`'s ways), as legs in the order walked: back along the
 * first site's way from its door, the roads between their towns, and out along the second's to its
 * door; within one town, back along the first as far as the two part and out along the second from
 * there. And its length, measured leg by leg, each as it lies in the plan. A leg ends where the next
 * begins: ways start at their town's square and the plan's roads end at theirs.
 */
function walkOf(plan: Plan, from: number, to: number): { readonly legs: At[][]; readonly length: number } | null {
  const [a, b] = [meeting(plan, from), meeting(plan, to)];
  if (a === null || b === null || from === to) return null;
  if (a.town === b.town) {
    const at = parting(a.way, b.way);
    const [out, on] = [a.way.slice(at), b.way.slice(at)];
    return { legs: [out.toReversed(), on], length: along(out) + along(on) };
  }
  const roads = byRoads(plan, a.town, b.town);
  if (roads === null) return null;
  return { legs: [a.way.toReversed(), ...roads.roads, [...b.way]], length: along(a.way) + roads.length + along(b.way) };
}

/** A route's length between two sites of a plan whose towns' parts are added (`townOfSite`), in tiles: its walk's (`routeWay`); none where it cannot be worked out. */
export function routeLength(plan: Plan, from: number, to: number): number | null {
  const walk = walkOf(plan, from, to);
  return walk === null ? null : Math.ceil(walk.length);
}

/**
 * A route's way between two sites, as the points its carts pass in turn, from the first site's door
 * to the second's: the walk its length is measured along (`routeLength`), each point once. Where a
 * cart is on it, `pointAlong`. None where its length is none.
 */
export function routeWay(plan: Plan, from: number, to: number): readonly At[] | null {
  const walk = walkOf(plan, from, to);
  if (walk === null) return null;
  const way: At[] = [];
  for (const p of walk.legs.flat()) {
    const last = way.at(-1);
    if (last === undefined || last.x !== p.x || last.y !== p.y) way.push(p);
  }
  return way;
}

/** The point `t` of the way along a way of points (0 its first, 1 its last), in tiles. */
export function pointAlong(way: readonly At[], t: number): At {
  const first = way[0] ?? { x: 0, y: 0 };
  let left = Math.min(1, Math.max(0, t)) * along(way);
  for (let k = 1; k < way.length; k++) {
    const [p, q] = [way[k - 1] ?? first, way[k] ?? first];
    const step = Math.hypot(q.x - p.x, q.y - p.y);
    if (left <= step && step > 0) return { x: p.x + ((q.x - p.x) * left) / step, y: p.y + ((q.y - p.y) * left) / step };
    left -= step;
  }
  return way.at(-1) ?? first;
}
