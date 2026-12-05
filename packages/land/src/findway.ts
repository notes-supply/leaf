/**
 * The way a road takes where it cannot be walked out stride by stride (`roads.ts`): the cheapest way
 * between two places over points a stride apart, each stride to one of the sixteen points round it
 * (so a way can turn by small angles, not only the eight of a grid), every stride dry (`dry`) or a
 * crossing of a river (`crossing`), kept to the squares the way over the waters' grid passed and
 * those beside them. Dearer up and down steep ground, and a little dearer or cheaper by a broad
 * noise, so the way bends with the land; a crossing dearer than land. Null where none is.
 */
import { BRIDGE_MOST, type Crossing, crossing, dry, type Pt, STRIDE } from "./crossings.ts";
import { Heap } from "./heap.ts";
import type { Land } from "./land.ts";
import { apart, bearing, cosine, vnoise } from "./noise.ts";
import { CELL, GRID } from "./waters.ts";

/** The eight round it and the eight a knight's move away. */
const DIRS = [
  [1, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 1],
  [-1, 2],
  [-1, 1],
  [-2, 1],
  [-1, 0],
  [-2, -1],
  [-1, -1],
  [-1, -2],
  [0, -1],
  [1, -2],
  [1, -1],
  [2, -1],
] as const;
/** How many points a search looks from before it gives up, in turn: from either end, a few first, then more. */
const LOOKS = [1500, 6000, 30_000] as const;
/** And a crossing than land, for each tile. */
const CLIMB = 4000;
const CROSS = 1.5;
/** And by how much at most either way. */
const BEND_SCALE = 170;
const BEND = 0.35;
/** How many squares of the waters' grid either side of the way over it the search may go. */
const ASIDE_SQUARES = 1;
/** How much more the search makes of how far a point is from the end than of what reaching it cost: it looks first toward the end, and finds a way a little dearer than the cheapest, much sooner. */
const TOWARD = 2.5;

/** Each crossing from a point to the next. */
export interface Found {
  readonly points: Pt[];
  readonly crossings: Crossing[];
}

/** The search's state: what each point it has reached cost, where it came from, and whether it came over a crossing. */
interface Search {
  readonly cost: Map<number, number>;
  readonly from: Map<number, number>;
  readonly crossed: Map<number, Crossing["kind"]>;
  readonly open: Heap;
}

const keyOf = (x: number, y: number): number => y * 65536 + x;
const xOf = (k: number): number => k % 65536;
const yOf = (k: number): number => Math.floor(k / 65536);

/** And those within `ASIDE_SQUARES` of them. */
function corridor(route: readonly Pt[]): Set<number> {
  const out = new Set<number>();
  for (const p of route) {
    const [i, j] = [Math.floor(p.x / CELL), Math.floor(p.y / CELL)];
    for (let dj = -ASIDE_SQUARES; dj <= ASIDE_SQUARES; dj++)
      for (let di = -ASIDE_SQUARES; di <= ASIDE_SQUARES; di++) out.add((j + dj) * GRID + i + di);
  }
  return out;
}

/** How dear a stride from one point to another is, their smooth heights given: its length, more or less by the noise at its middle, and its climb. */
function strideCost(seed: number, a: Pt, b: Pt, ha: number, hb: number): number {
  const long = apart(b.x - a.x, b.y - a.y);
  const bend = 1 + BEND * (vnoise((a.x + b.x) / 2 / BEND_SCALE, (a.y + b.y) / 2 / BEND_SCALE, seed + 440) * 2 - 1);
  return long * bend + CLIMB * Math.abs(hb - ha);
}

/**
 * What the searches for a region's roads have learnt of its land, kept across them: whether each
 * stride between two points is dry, each point's smooth height, and the crossing from each point each
 * of eight ways. Every search's points are on the one lattice (or beyond a crossing), so they share it.
 */
export class Ways {
  readonly land: Land;
  readonly #dry = new Map<string, boolean>();
  readonly #heights = new Map<number, number>();
  readonly #crossings = new Map<number, ReturnType<typeof crossing>>();

  constructor(land: Land) {
    this.land = land;
  }

  /** Either way round. */
  dry(p: Pt, q: Pt): boolean {
    const [kp, kq] = [keyOf(p.x, p.y), keyOf(q.x, q.y)];
    const key = kp < kq ? `${kp},${kq}` : `${kq},${kp}`;
    let is = this.#dry.get(key);
    if (is === undefined) this.#dry.set(key, (is = dry(this.land, p, q)));
    return is;
  }

  /** `strideCost`. */
  cost(p: Pt, q: Pt): number {
    return strideCost(this.land.seed, p, q, this.#height(p), this.#height(q));
  }

  /** Or null. */
  crossing(p: Pt, way: number): ReturnType<typeof crossing> {
    const key = keyOf(p.x, p.y) * 8 + way;
    if (!this.#crossings.has(key)) this.#crossings.set(key, crossing(this.land, p, (way * Math.PI) / 4));
    return this.#crossings.get(key) ?? null;
  }

  #height(p: Pt): number {
    const k = keyOf(p.x, p.y);
    let h = this.#heights.get(k);
    if (h === undefined) this.#heights.set(k, (h = this.land.smooth(p.x, p.y)));
    return h;
  }
}

/** At the nearest point of the region's lattice of strides. */
const snap = (v: number): number => Math.round(v / STRIDE) * STRIDE;

/** By number (0 east, then a quarter of a right angle more each). */
const eighth = (heading: number): number => (Math.round(heading / (Math.PI / 4)) + 8) % 8;

/**
 * A way from `a` to `b` over points a stride apart (the region's lattice of them), within the squares the
 * way over the waters' grid passed and beside them (`corridor`): each point to the sixteen round it
 * (from a point off the lattice, beyond a crossing, the sixteen round its nearest), every stride dry,
 * and where one is not, a crossing the way it would go (one of eight) on toward `b`; to `b` itself by
 * a last dry stride. Looked for from the point dearest by what it cost and how far it is on
 * (`TOWARD`), so it is found soon and a little dearer than the cheapest. "none" where every point
 * that can be reached has been looked from; "more" where `most` have and the way is not yet found.
 */
function search(ways: Ways, a: Pt, b: Pt, room: ReadonlySet<number>, most: number): Found | "none" | "more" {
  const s: Search = { cost: new Map([[keyOf(a.x, a.y), 0]]), from: new Map(), crossed: new Map(), open: new Heap() };
  const cost = (p: Pt, q: Pt): number => ways.cost(p, q);
  const reach = (from: number, p: Pt, add: number, kind?: Crossing["kind"]): void => {
    const k = keyOf(p.x, p.y);
    const to = (s.cost.get(from) ?? 0) + add;
    if (to >= (s.cost.get(k) ?? Number.POSITIVE_INFINITY)) return;
    s.cost.set(k, to);
    s.from.set(k, from);
    if (kind === undefined) s.crossed.delete(k);
    else s.crossed.set(k, kind);
    s.open.push(to + TOWARD * apart(b.x - p.x, b.y - p.y), k);
  };
  s.open.push(TOWARD * apart(b.x - a.x, b.y - a.y), keyOf(a.x, a.y));
  const done = new Set<number>();
  for (let looked = 0; s.open.size > 0; looked++) {
    if (looked >= most) return "more";
    const k = s.open.pop() ?? -1;
    if (done.has(k)) continue;
    done.add(k);
    const p = { x: xOf(k), y: yOf(k) };
    if (apart(b.x - p.x, b.y - p.y) < STRIDE * 1.5 && ways.dry(p, b)) {
      reach(k, b, cost(p, b));
      return wayTo(s, keyOf(b.x, b.y));
    }
    const [bx, by] = [snap(p.x), snap(p.y)];
    const blocked = new Set<number>();
    for (const [dx, dy] of DIRS) {
      const q = { x: bx + dx * STRIDE, y: by + dy * STRIDE };
      if (done.has(keyOf(q.x, q.y)) || !room.has(Math.floor(q.y / CELL) * GRID + Math.floor(q.x / CELL))) continue;
      if (ways.dry(p, q)) reach(k, q, cost(p, q));
      else blocked.add(eighth(bearing(q.y - p.y, q.x - p.x)));
    }
    const toward = bearing(b.y - p.y, b.x - p.x);
    for (const way of blocked) {
      // Over a river only on the way on: no further than a right angle from the end's way.
      if (cosine((way * Math.PI) / 4 - toward) < 0) continue;
      const over = ways.crossing(p, way);
      if (over === null || done.has(keyOf(over.end.x, over.end.y))) continue;
      const long = apart(over.end.x - p.x, over.end.y - p.y);
      if (long <= BRIDGE_MOST + STRIDE * 2)
        reach(k, { x: Math.round(over.end.x), y: Math.round(over.end.y) }, long * CROSS, over.kind);
    }
  }
  return "none";
}

/** Each point from the first, and each crossing on it. */
function wayTo(s: Search, end: number): Found {
  const keys = [end];
  for (let k = end; s.from.has(k); k = s.from.get(k) ?? k) keys.push(s.from.get(k) ?? k);
  keys.reverse();
  const points = keys.map((k) => ({ x: xOf(k), y: yOf(k) }));
  const crossings: Crossing[] = [];
  keys.forEach((k, n) => {
    const kind = s.crossed.get(k);
    if (kind !== undefined && n > 0) crossings.push({ kind, from: n - 1 });
  });
  return { points, crossings };
}

/** Its points from the last, each crossing from the point it now starts at. */
function reversed(found: Found): Found {
  const n = found.points.length;
  return {
    points: found.points.toReversed(),
    crossings: found.crossings.map((c) => ({ kind: c.kind, from: n - 2 - c.from })).toReversed(),
  };
}

/**
 * The way a road takes from `a` to `b` where it cannot be walked out (`search`): looked for from
 * either end in turn, a few points first and more each time (`LOOKS`), so a way is found as soon as
 * from either end, and where one end is in a pocket the land closes, that is known as soon as the
 * pocket is looked through. Null where there is none near the route.
 */
export function findWay(ways: Ways, a: Pt, b: Pt, route: readonly Pt[]): Found | null {
  const room = corridor(route);
  for (const most of LOOKS)
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const found = search(ways, from, to, room, most);
      if (found === "none") return null;
      if (found !== "more") return from === a ? found : reversed(found);
    }
  return null;
}
