/**
 * A cart route's length (`docs/COUNTRY.md` 10): the plan's road distance between where two sites meet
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

/** Tiles along a way of points. */
const along = (way: readonly At[]): number =>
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

/** The shortest chain of roads between two towns, in tiles; none where no chain of roads joins them. */
function byRoads(plan: Plan, from: number, to: number): number | null {
  const far = new Map<number, number>([[from, 0]]);
  const done = new Set<number>();
  for (let at = from; at >= 0 && at !== to; at = nearest(far, done)) {
    done.add(at);
    for (const road of plan.roads) {
      const next = road.from === at ? road.to : road.to === at ? road.from : -1;
      const d = (far.get(at) ?? 0) + along(road.points);
      if (next >= 0 && !done.has(next) && d < (far.get(next) ?? Infinity)) far.set(next, d);
    }
  }
  return far.get(to) ?? null;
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

/** Two ways from one square, measured from where they part: along each from their last shared point. */
function apart(a: readonly At[], b: readonly At[]): number {
  let same = 0;
  while (same < a.length && same < b.length && a[same]?.x === b[same]?.x && a[same]?.y === b[same]?.y) same++;
  const from = Math.max(0, same - 1);
  return along(a.slice(from)) + along(b.slice(from));
}

/** A route's length between two sites of a plan whose towns' parts are added (`townOfSite`), in tiles; none where it cannot be worked out. */
export function routeLength(plan: Plan, from: number, to: number): number | null {
  const [a, b] = [meeting(plan, from), meeting(plan, to)];
  if (a === null || b === null || from === to) return null;
  if (a.town === b.town) return Math.ceil(apart(a.way, b.way));
  const roads = byRoads(plan, a.town, b.town);
  return roads === null ? null : Math.ceil(along(a.way) + roads + along(b.way));
}
