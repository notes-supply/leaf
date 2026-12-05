/**
 * The roads of a region: they join its towns along easy ground, so that every town can be walked to
 * from the metropolis (`joinTowns`). A road between two towns first finds its way over the waters'
 * grid of squares (`coarse`: round lakes and the sea, gently up and down), then is walked out in
 * strides of `STRIDE` tiles that wander with the land (`#walk`): each stride is surely dry by what
 * bounds the land (`surelyDry`), or, near water and rock, dry tile by tile (`dryAlong`).
 * Where a river is in the way it crosses: at a ford where the river is shallow all the way across,
 * else on a bridge straight across it, east-west or north-south, no longer than `BRIDGE_MOST` from
 * its first wet tile to its last, as wide as the road, landing on dry ground at both ends. Every
 * crossing is part of the road as data (`Crossing`), so a page given the road makes the same ground.
 *
 * Where the walk is stuck (a way that ends against water or rock), the road is the cheapest way over
 * points a stride apart instead (`findWay`), which is found wherever one is near the route.
 *
 * Every tile a road covers at its walking width (`ROAD_COVER` either side of its line) is dry ground,
 * a bridge or a ford; `check.ts` holds it tile by tile.
 */
import { type Crossing, crossing, dry, type Pt, ROAD_COVER, STRIDE } from "./crossings.ts";
import { dryAlong, surelyDry } from "./dry.ts";
import { findWay, Ways } from "./findway.ts";
import { Heap } from "./heap.ts";
import type { Land } from "./land.ts";
import { apart, bearing, cosine, rough, sine } from "./noise.ts";
import { broad } from "./relief.ts";
import type { Town } from "./towns.ts";
import { CELL, GRID } from "./waters.ts";

export { BRIDGE_MOST, type Crossing, type Pt, ROAD_COVER, ROAD_EDGE, ROAD_HALF } from "./crossings.ts";

/** The towns it joins by number, its points from the one to the other, and its crossings. */
export interface Road {
  readonly id: number;
  readonly from: number;
  readonly to: number;
  readonly points: readonly Pt[];
  readonly crossings: readonly Crossing[];
}

/** Nearest first, in radians. */
const ASIDES = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5];
/** At most, for a road to be tried between them. */
const JOIN_MOST = 9000;
/** How many roads may fail to be found from a town before no more are tried from it. */
const TRIES_MOST = 3;
/** Roads beyond the fewest that join every town: between towns whose way by road is much longer than straight, at most so many. */
const LOOPS_MOST = 10;

/** By number. */
const square = (x: number, y: number): number =>
  Math.max(0, Math.min(GRID - 1, Math.floor(y / CELL))) * GRID + Math.max(0, Math.min(GRID - 1, Math.floor(x / CELL)));

/**
 * The way from one place to another over the waters' grid, square to square (the eight round each):
 * never through a lake's square or the sea's, dearer up and down steep ground and on high ground;
 * as the squares' middles, from the first's to the last's. Null where none is.
 */
function coarse(land: Land, a: Pt, b: Pt): Pt[] | null {
  const [start, goal] = [square(a.x, a.y), square(b.x, b.y)];
  const s: CoarseSearch = { land, goal, cost: new Map([[start, 0]]), from: new Map(), open: new Heap() };
  s.open.push(squaresApart(start, goal), start);
  while (s.open.size > 0) {
    const at = s.open.pop() ?? -1;
    if (at === goal) break;
    for (let k = 0; k < 9; k++) if (k !== 4) coarseStep(s, at, k);
  }
  if (!s.cost.has(goal)) return null;
  const path: number[] = [goal];
  for (let at = goal; at !== start; at = s.from.get(at) ?? start) path.push(s.from.get(at) ?? start);
  return path.toReversed().map((i) => ({ x: ((i % GRID) + 0.5) * CELL, y: (Math.floor(i / GRID) + 0.5) * CELL }));
}

/** The search of `coarse`: the land, the square sought, what reaching each square cost and where from, and the squares to look from. */
interface CoarseSearch {
  readonly land: Land;
  readonly goal: number;
  readonly cost: Map<number, number>;
  readonly from: Map<number, number>;
  readonly open: Heap;
}

/** In squares. */
const squaresApart = (i: number, j: number): number =>
  apart((i % GRID) - (j % GRID), Math.floor(i / GRID) - Math.floor(j / GRID));

/** One step of `coarse` from a square to the `k`th of the nine round it: never into a lake's or the sea's square (but the one sought), dearer up and down and high up. */
function coarseStep(s: CoarseSearch, at: number, k: number): void {
  const { waters } = s.land;
  const height = (i: number): number => waters.height[i] ?? 0;
  const [x, y] = [at % GRID, Math.floor(at / GRID)];
  const [nx, ny] = [x + (k % 3) - 1, y + Math.floor(k / 3) - 1];
  const next = ny * GRID + nx;
  if (nx < 1 || ny < 1 || nx >= GRID - 1 || ny >= GRID - 1) return;
  if (((waters.lakeOf[next] ?? -1) >= 0 || height(next) < 0.01) && next !== s.goal) return;
  const climb = Math.abs(height(next) - height(at));
  const high = Math.max(0, height(next) - 0.3);
  const to = (s.cost.get(at) ?? 0) + apart(nx - x, ny - y) * (1 + 300 * climb + 40 * high);
  if (to >= (s.cost.get(next) ?? Number.POSITIVE_INFINITY)) return;
  s.cost.set(next, to);
  s.from.set(next, at);
  s.open.push(to + squaresApart(next, s.goal), next);
}

/** Its points and crossings so far. */
interface Walking {
  readonly points: Pt[];
  readonly crossings: Crossing[];
}

/** How many strides a road walks at most without coming nearer its end before it is stuck. */
const STUCK = 10;

/**
 * Walks a road out from town `a` to town `b` along the way `route` found over the grid: stride by
 * stride, heading for the route's point two squares on, wandering by a noise of its own, turning by
 * the least that keeps it dry, crossing a river where one is in the way. Null where it is stuck: no
 * stride goes on, or `STUCK` strides bring it no nearer its end.
 */
function walk(land: Land, a: Town, b: Town, route: readonly Pt[], id: number): Walking | null {
  const done: Walking = { points: [{ x: a.x, y: a.y }], crossings: [] };
  let p: Pt = { x: a.x, y: a.y };
  let ahead = 1;
  let [nearest, since] = [apart(b.x - a.x, b.y - a.y), 0];
  for (let step = 0; since < STUCK; step++) {
    if (apart(b.x - p.x, b.y - p.y) < STRIDE * 1.5 && dry(land, p, b)) {
      done.points.push({ x: b.x, y: b.y });
      return done;
    }
    // The route's point two squares on from the nearest one not yet passed.
    while (ahead + 1 < route.length && apart((route[ahead]?.x ?? 0) - p.x, (route[ahead]?.y ?? 0) - p.y) < CELL * 1.2)
      ahead++;
    const goal = ahead + 1 < route.length ? (route[ahead + 1] ?? b) : b;
    const wander = (rough(step / 9, id * 7.3, land.seed + 61) - 0.5) * 1.2;
    const heading = bearing(goal.y - p.y, goal.x - p.x) + wander * Math.min(1, step / 3);
    const next = strideFrom(land, p, heading, done);
    if (next === null) return null;
    p = next;
    const far = apart(b.x - p.x, b.y - p.y);
    if (far < nearest - STRIDE / 2) [nearest, since] = [far, 0];
    else since++;
  }
  return null;
}

/** The next stride of a road from a place heading a way: the nearest turn that is dry, else a crossing; its points go into `done`. Gives where the road now is, or null. */
function strideFrom(land: Land, p: Pt, heading: number, done: Walking): Pt | null {
  // Each stride's end is rounded to the tile before the stretch to it is looked along, as it will be laid.
  const ends = ASIDES.map((aside) => ({
    x: Math.round(p.x + cosine(heading + aside) * STRIDE),
    y: Math.round(p.y + sine(heading + aside) * STRIDE),
  }));
  for (const q of ends) if (surelyDry(land, p.x, p.y, q.x, q.y, ROAD_COVER)) return keep(done, q);
  for (const q of ends) if (dryAlong(land, p.x, p.y, q.x, q.y, ROAD_COVER)) return keep(done, q);
  const over = crossing(land, p, heading);
  if (over === null) return null;
  // The crossing is from where the road stands to the point beyond the water.
  done.crossings.push({ kind: over.kind, from: done.points.length - 1 });
  return keep(done, over.end);
}

/** Rounded to the tile. */
function keep(done: Walking, q: Pt): Pt {
  const kept = { x: Math.round(q.x), y: Math.round(q.y) };
  done.points.push(kept);
  return kept;
}

/** A road between two towns, or null where none can be walked out; what is learnt of the land on the way kept in `ways`. */
export function roadBetween(ways: Ways, a: Town, b: Town, id: number): Road | null {
  const { land } = ways;
  const route = coarse(land, a, b);
  if (route === null) return null;
  const walked = walk(land, a, b, route, id) ?? findWay(ways, a, b, route);
  return walked === null ? null : { id, from: a.id, to: b.id, ...walked };
}

/** Tiles. */
export const lengthOf = (road: Road): number =>
  road.points
    .slice(1)
    .reduce((sum, q, k) => sum + apart(q.x - (road.points[k]?.x ?? 0), q.y - (road.points[k]?.y ?? 0)), 0);

/** The nearest first. */
function pairs(towns: readonly Town[]): (readonly [number, number])[] {
  const out: (readonly [number, number, number])[] = [];
  for (const a of towns)
    for (const b of towns) {
      const far = apart(a.x - b.x, a.y - b.y);
      if (a.id < b.id && far < JOIN_MOST) out.push([a.id, b.id, far]);
    }
  return out.toSorted((p, q) => p[2] - q[2] || p[0] - q[0] || p[1] - q[1]).map(([a, b]) => [a, b] as const);
}

/**
 * The towns joined by roads: the nearest pairs first, a road wherever it joins two towns not yet
 * joined (and can be walked out; from a town `TRIES_MOST` roads could not be, no more are tried), then up to `LOOPS_MOST` more between near towns whose way by road
 * is over half as long again as straight. A town no road reaches from the metropolis is left out;
 * the rest are numbered again in their order, and the roads with them.
 */
export function joinTowns(
  land: Land,
  placed: readonly Town[],
  ways: Ways = new Ways(land),
): { towns: Town[]; roads: Road[] } {
  const group = placed.map((t) => t.id);
  const top = (i: number): number => (group[i] === i ? i : (group[i] = top(group[i] ?? i)));
  const roads: Road[] = [];
  const near = pairs(placed);
  const failed = placed.map(() => 0);
  for (const [a, b] of near) {
    const [ta, tb] = [placed[a], placed[b]];
    if (
      ta === undefined ||
      tb === undefined ||
      top(a) === top(b) ||
      (failed[a] ?? 0) >= TRIES_MOST ||
      (failed[b] ?? 0) >= TRIES_MOST
    )
      continue;
    const road = roadBetween(ways, ta, tb, roads.length);
    if (road === null) {
      failed[a] = (failed[a] ?? 0) + 1;
      failed[b] = (failed[b] ?? 0) + 1;
      continue;
    }
    roads.push(road);
    group[top(a)] = top(b);
  }
  loops(ways, placed, near, roads);
  const kept = placed.filter((t) => top(t.id) === top(0));
  const number = new Map(kept.map((t, n) => [t.id, n]));
  const towns = kept.map((t, n): Town => ({
    id: n,
    x: t.x,
    y: t.y,
    kind: t.kind,
    ground: t.ground,
    home: t.home,
    square: t.square,
  }));
  const joined = roads.filter((r) => number.has(r.from) && number.has(r.to));
  return {
    towns,
    roads: joined.map((r, n): Road => ({
      id: n,
      from: number.get(r.from) ?? 0,
      to: number.get(r.to) ?? 0,
      points: r.points,
      crossings: r.crossings,
    })),
  };
}

/** Adds roads between near towns whose way by road is over half as long again as straight, at most `LOOPS_MOST`. */
function loops(ways: Ways, towns: readonly Town[], near: readonly (readonly [number, number])[], roads: Road[]): void {
  let added = 0;
  for (const [a, b] of near) {
    if (added >= LOOPS_MOST) break;
    const [ta, tb] = [towns[a], towns[b]];
    if (ta === undefined || tb === undefined) continue;
    const straight = apart(ta.x - tb.x, ta.y - tb.y);
    if (straight > JOIN_MOST * 0.75 || byRoad(roads, towns.length, a, b) < straight * 1.5) continue;
    const road = roadBetween(ways, ta, tb, roads.length);
    if (road === null) continue;
    roads.push(road);
    added++;
  }
}

/** By their lengths; or infinite. */
function byRoad(roads: readonly Road[], count: number, a: number, b: number): number {
  const best = new Float64Array(count).fill(Number.POSITIVE_INFINITY);
  best[a] = 0;
  const open = new Heap();
  open.push(0, a);
  while (open.size > 0) {
    const at = open.pop() ?? -1;
    for (const r of roads) {
      const other = r.from === at ? r.to : r.to === at ? r.from : -1;
      if (other < 0) continue;
      const to = (best[at] ?? 0) + lengthOf(r);
      if (to >= (best[other] ?? 0)) continue;
      best[other] = to;
      open.push(to, other);
    }
  }
  return best[b] ?? Number.POSITIVE_INFINITY;
}

/** For the tests and the check: how high the broad land is at a place (`relief.ts`). */
export const broadAt = (land: Land, x: number, y: number): number => broad(x, y, land.seed);
