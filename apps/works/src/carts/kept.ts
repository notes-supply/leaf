/**
 * The ways of the cart routes the page draws (`docs/COUNTRY.md` 10), in a route's three legs (out of
 * its first site to its town's square, the roads between the towns, and from the far town's square
 * into its second site), each from what it needs alone: an end leg from its town's part (`endWay`),
 * the roads from the plan's base (`roadsWay`); all three at once where both towns' parts are held
 * (`routeLegs`, which in one town meet where the two sites' ways part). Joined they are the route's
 * walk (`routeWay`), so a cart placed leg by leg is where the rules have it whatever the page holds,
 * and does not move as more of it comes. A leg the page cannot have yet is none, and worked out again
 * once more parts have come (`parts`, a count of them). At most so many ways are worked out a frame
 * (`budget`): a page that comes into hearing of many routes at once works them out over a few frames.
 *
 * Each is measured once for finding carts on it (`measure`), and kept while something holds it: taken
 * and given back, counted, as land records are (`lands.ts`), so a route drawn by two holders stays
 * until its last goes.
 */
import { endWay, measure, type Measured, roadsWay, routeLegs, SITE_REACH } from "@sequoia-leaf/country";
import { type Plan, readParcelId, type Region } from "@sequoia-leaf/land";

/** A box of the country, in tiles, from `x0`, `y0` up to `x1`, `y1`. */
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** A point of a way, in tiles. */
type At = { readonly x: number; readonly y: number };

/** A route's legs (out, the roads, in), each measured in the way the route goes, or none where the page cannot have it yet. */
export type Legs = readonly [Measured | null, Measured | null, Measured | null];

/** A route's way as it is kept: its legs, and the box of every point of those it has (its ends' own places among them: each end leg runs to its site's door). */
export interface CartWay {
  readonly legs: Legs;
  readonly box: Box;
}

/** A route's way kept: as of how many parts (`parts`), and how many hold it. */
interface Kept {
  way: CartWay | null;
  parts: number;
  held: number;
}

const KEPT = new Map<string, Kept>();

/** A route's key, by its two sites: the same two sites are the same way. */
export const routeKey = (from: number, to: number): string => `${from}>${to}`;

/** The box of the points of some ways, in tiles. */
function boxOf(ways: readonly (readonly At[])[]): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const way of ways)
    for (const p of way)
      [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/** A route's legs as the plan the page holds gives them, between towns `towns` (as its mark says): each none it cannot give. */
type Ways = readonly [readonly At[] | null, readonly At[] | null, readonly At[] | null];
function legsIn(region: Region, from: number, to: number, towns: readonly [number, number]): Ways {
  const plan = region.layout;
  const whole = routeLegs(plan, from, to);
  if (whole !== null) return [whole.out, whole.roads, whole.in];
  // In one town, out and in part where the two sites' ways do, which needs that town's part: nothing without it.
  if (towns[0] === towns[1]) return [null, null, null];
  return [endWay(plan, from), roadsWay(plan, towns[0], towns[1]), endWay(plan, to)?.toReversed() ?? null];
}

/** A leg measured; none where the page cannot have it. */
const leg = (w: readonly At[] | null): Measured | null => (w === null || w.length === 0 ? null : measure(w));

/** Holds a route's way from now until it is given back (`giveWay`). */
export function takeWay(from: number, to: number): void {
  const key = routeKey(from, to);
  const had = KEPT.get(key);
  if (had === undefined) KEPT.set(key, { way: null, parts: -1, held: 1 });
  else had.held++;
}

/** Gives back a way taken: let go once nothing holds it. */
export function giveWay(from: number, to: number): void {
  const key = routeKey(from, to);
  const had = KEPT.get(key);
  if (had === undefined) return;
  if (--had.held <= 0) KEPT.delete(key);
}

/**
 * A route's way, held (`takeWay`), between the towns its mark names: worked out the first time it is
 * asked, and again while a leg is none, once more parts (`parts`) have come; each working out spends
 * one of the frame's `budget`, and none is worked out once it is spent (it is, a frame later). None
 * while it has no leg.
 */
export function wayOf(
  region: Region,
  from: number,
  to: number,
  towns: readonly [number, number],
  parts: number,
  budget: { left: number } = { left: 1 },
): CartWay | null {
  const kept = KEPT.get(routeKey(from, to));
  if (kept === undefined) return null;
  const whole = kept.way !== null && kept.way.legs.every((l) => l !== null);
  if (whole || kept.parts === parts || budget.left <= 0) return kept.way;
  budget.left--;
  kept.parts = parts;
  const [out, roads, into] = legsIn(region, from, to, towns);
  const known = [out, roads, into].filter((w): w is readonly At[] => w !== null && w.length > 0);
  kept.way = known.length === 0 ? null : { legs: [leg(out), leg(roads), leg(into)], box: boxOf(known) };
  return kept.way;
}

/** A route's way as it is kept now, without working anything out: none before it is first worked out (`wayOf`). */
export const heldWay = (from: number, to: number): CartWay | null => KEPT.get(routeKey(from, to))?.way ?? null;

/** Whether a way has all three legs: its box is then the whole way's. */
export const wholeWay = (w: CartWay | null): w is CartWay => w !== null && w.legs.every((l) => l !== null);

/**
 * Where a route's way may lie before the page has it whole, in tiles: only ever more than the way,
 * never less (a test holds every kind of site a home or an outpost stands on to it). Its two ends' own
 * places (from their ids, known without their towns' parts) and the squares of the towns at its ends
 * (`towns`), each grown by the furthest any site's way lies from its town (`SITE_REACH`, the
 * country's), and every point of the roads between those towns as the way goes (`roadsWay`), however
 * far round they go.
 */
export function wayMayLie(plan: Plan, from: number, to: number, towns: readonly [number, number]): Box {
  const places = [readParcelId(from), readParcelId(to), plan.towns[towns[0]], plan.towns[towns[1]]];
  const near = boxOf([places.flatMap((p) => (p === undefined ? [] : [{ x: p.x, y: p.y }]))]);
  const roads = boxOf([roadsWay(plan, towns[0], towns[1]) ?? []]);
  return {
    x0: Math.min(near.x0 - SITE_REACH, roads.x0),
    y0: Math.min(near.y0 - SITE_REACH, roads.y0),
    x1: Math.max(near.x1 + SITE_REACH, roads.x1),
    y1: Math.max(near.y1 + SITE_REACH, roads.y1),
  };
}

/** How many routes' ways are held, and how many of them have a leg worked out. */
export const waysHeld = (): { readonly held: number; readonly ways: number } => ({
  held: KEPT.size,
  ways: [...KEPT.values()].filter((k) => k.way !== null).length,
});

/** Lets every way go (a test's own page). */
export const forgetWays = (): void => KEPT.clear();
