/**
 * The lanes round a town: narrower worn tracks that leave its roads, branch, and pass its home
 * parcels' gates. They run along the edges of the cells home parcels are cut from (`cells.ts`), so
 * a lane cuts through no cell but where it first leaves a road; a town's lanes are a tree from each
 * place they leave a road, and a lane is there only because a gate is on it or leads to one.
 *
 * They are grown a cell at a time, the cheapest to reach first (`Lanes.next`). A cell takes its
 * gate on a lane already along one of its edges where one can hold it; only where none can is a
 * lane grown to it (`Lanes.doorsOf`), by the cheapest way: new lane at full cost, the way on to the
 * square by lanes and roads already there at `WAY_COST`. A lane wanders a little either side of its
 * edge and keeps to dry land.
 */
import { type At, type Cell, HOME_STEP, homeCell, isHomeCell } from "./cells.ts";
import { dryAlong, surelyDry, tilesNear } from "./dry.ts";
import { Heap } from "./heap.ts";
import type { Land } from "./land.ts";
import { apart, vnoise } from "./noise.ts";
import type { Outline } from "./outline.ts";
import { lengthOf, type Road } from "./roads.ts";
import type { Town } from "./towns.ts";

/** Tiles; and how far its edges wander beyond that; and so how far either side of its line it covers. */
export const LANE_HALF = 1;
export const LANE_EDGE = 0.4;
export const LANE_COVER = LANE_HALF + LANE_EDGE;
/** At most, in tiles; and the tiles between its points. */
const WANDER = 2.5;
const LANE_POINT = 12;
/** How far from a corner of a cell, at most, a lane joins a road or the square. */
const JOIN_MOST = HOME_STEP;
/** Tiles: room for a gate along it. */
const DOOR_LEAST = 24;
/** The most stretches of lane a town has for each of its home parcels: where its lanes would come to more, the branches with the most stretches for each of their parcels are left wild (`homes.ts`), and the plan's check holds it (`planchecks.ts`). */
export const STRETCHES_MOST = 1.3;
/** Against 1 for a tile of new lane. */
const WAY_COST = 0.15;
/**
 * How much less a tile of new lane costs for each cell beside it that still wants a lane (one that
 * gives a home, is not yet cut and has no lane along it), as a share, and the least a tile costs:
 * such a cell takes its gate on the lane, so lanes are grown where parcels will lie on both sides.
 */
const OPEN_SAVES = 0.6;
const OPEN_LEAST = 0.05;
/** What a tile costs, of how much further a corner is from the square by its lanes than by the cheapest way, when the cell to cut next is chosen: lanes grow on from where they lead straight to town before they grow on from where they have gone round. */
const ROUND_COST = 0.2;
/** Tiles: so that a lane goes by few cell edges, and not round by many short ones. */
const STRETCH_COST = 80;

/** By its number, and how long it is, in tiles. */
export interface WayStretch {
  readonly on: "lane" | "road";
  readonly id: number;
  readonly length: number;
}

/** A lane: its number among its town's, its points from its far end to the end nearer the town, how long it is, and what it joins there (the lane it branches from: `toLane`, or the road `toRoad` at its point `at`, or the square). */
export interface Lane {
  readonly id: number;
  readonly points: readonly At[];
  readonly length: number;
  readonly toLane: number;
  readonly toRoad: number;
  readonly at: number;
}

/**
 * A door of a cell: the lane its parcel's gate may be on, and the lanes that are there only if the
 * door is taken (`Lanes.take`): the door's own where it is new, and those that lead on from it to a
 * lane already there or to a road. The lane runs along the cell's edge from its corner `k` to the
 * next; or, with `k` -1, it is the lane that leaves a road for a corner of the cell, across it.
 */
export interface Door {
  readonly k: number;
  readonly lane: Lane;
  readonly fresh: readonly Lane[];
}

/** Its box and its outline. No lane leaves a road across one. */
interface Held {
  readonly parcel: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly outline: Outline;
}

const ORIGIN: At = { x: 0, y: 0 };

/** By its place rounded to a sixteenth of a tile. */
const cornerKey = (p: At): string => `${Math.round(p.x * 16)},${Math.round(p.y * 16)}`;

/** By their squares, the same from either: the one first by its place first. */
const pairKey = (i: number, j: number, ni: number, nj: number): string =>
  j < nj || (j === nj && i < ni) ? `${i},${j}|${ni},${nj}` : `${ni},${nj}|${i},${j}`;

/** The home cells of a town: the squares of the home grid whose cut points lie between its own ground and the reach of its home parcels, a little inside each. */
export function homeCells(town: Town, seed: number): Cell[] {
  const cells: Cell[] = [];
  const [i0, i1] = [Math.floor((town.x - town.home) / HOME_STEP), Math.floor((town.x + town.home) / HOME_STEP)];
  const [j0, j1] = [Math.floor((town.y - town.home) / HOME_STEP), Math.floor((town.y + town.home) / HOME_STEP)];
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const cell = homeCell(i, j, seed);
      if (isHomeCell(cell, town)) cells.push(cell);
    }
  return cells;
}

/** The points of a lane along a cell edge from `a` to `b`: a point every `LANE_POINT` tiles, each set aside across the edge by a noise of the edge's own (the same whichever end it is drawn from), the ends where they are. */
function wandering(a: At, b: At, seed: number): At[] {
  const long = apart(b.x - a.x, b.y - a.y);
  const parts = Math.max(1, Math.round(long / LANE_POINT));
  const [nx, ny] = [-(b.y - a.y) / (long || 1), (b.x - a.x) / (long || 1)];
  // The noise runs along the edge from whichever end is first by its place, so it is one line from either end.
  const flip = a.x > b.x || (a.x === b.x && a.y > b.y);
  const key = Math.round((a.x + b.x) * 7 + (a.y + b.y) * 13);
  return Array.from({ length: parts + 1 }, (_, k) => {
    const t = k / parts;
    const s = (flip ? 1 - t : t) * long;
    const ease = Math.min(1, t * 4, (1 - t) * 4);
    const off = (vnoise(s / 30, key, seed + 410) - 0.5) * 2 * WANDER * ease * (flip ? -1 : 1);
    return { x: a.x + (b.x - a.x) * t + nx * off, y: a.y + (b.y - a.y) * t + ny * off };
  });
}

/** Every tile it covers dry and no rock face, surely or tile by tile. */
function dryLane(land: Land, points: readonly At[]): boolean {
  for (let k = 0; k + 1 < points.length; k++) {
    const [a, b] = [points[k] ?? { x: 0, y: 0 }, points[k + 1] ?? { x: 0, y: 0 }];
    if (!surelyDry(land, a.x, a.y, b.x, b.y, LANE_COVER) && !dryAlong(land, a.x, a.y, b.x, b.y, LANE_COVER))
      return false;
  }
  return true;
}

/** Tiles. */
const longOf = (points: readonly At[]): number => lengthOf({ id: 0, from: 0, to: 0, points, crossings: [] });

/** Where a corner may join the town's roads: the road (-1 for the square), its point, the points of the lane from the corner to it and their length, and how far it is by road from there to the square. */
interface Join {
  readonly road: number;
  readonly at: number;
  readonly points: readonly At[];
  readonly length: number;
  readonly byRoad: number;
}

/** A search for the cheapest way by new lane from a cell edge to the lanes there: each corner reached, how dear and from which, and the corners still to go on from. */
interface Search {
  readonly ends: readonly [string, string];
  readonly reached: Map<string, { readonly cost: number; readonly from: string | null }>;
  readonly open: Heap<string>;
}

/** Grown as its home cells are cut. */
export class Lanes {
  readonly lanes: Lane[] = [];
  /** By the cheapest way along cell edges from a corner of each. */
  readonly reached: readonly Cell[];
  /** By the edge's cells (`pairKey`). */
  readonly #along = new Map<string, number>();
  /** The corners lanes pass, each with the lane that leads on from it toward the town, and how far it is by that way to the square. */
  readonly #on = new Map<string, { readonly lane: number; readonly way: number }>();
  /** And the corners whose join to a road would cross one. */
  readonly #held: Held[] = [];
  readonly #crossed = new Set<string>();
  /** By the cell's square: the cell's gate may be on one. */
  readonly #joined = new Map<string, Lane[]>();
  /** By square (`i,j`): those that give a home (`expect`), until one is cut or a lane runs along it. */
  readonly #open = new Set<string>();
  /** By square; and by how dear each is to reach, the cheapest first (`next`). */
  readonly #uncut = new Map<string, Cell>();
  readonly #queue = new Heap<string>();
  /** How dear each corner is to reach by new lane from the lanes there so far, or from a road: with `WAY_COST` of the way on to the square. And the corners whose neighbours are still to be told so. */
  readonly #reach = new Map<string, number>();
  readonly #spreading = new Heap<string>();
  readonly #graph: Graph;
  readonly #roads: readonly Road[];
  readonly #town: Town;

  constructor(land: Land, town: Town, roads: readonly Road[], cells: readonly Cell[]) {
    this.#town = town;
    this.#roads = roads.filter((r) => r.from === town.id || r.to === town.id);
    const graph = new Graph(land, cells, this.#roads, town);
    this.#graph = graph;
    this.reached = cells.filter((c) => c.corners.some((p) => Number.isFinite(graph.cost(p))));
  }

  /**
   * Says which cells give a home, before any is cut, and which `too` may give one with a lane along
   * them: all are cut the cheapest to reach first (`next`), and lanes are grown rather where the
   * first lie on both sides. A corner that may join a road is as dear to reach as its join.
   */
  expect(cells: Iterable<Cell>, too: Iterable<Cell>): void {
    for (const c of cells) this.#open.add(`${c.i},${c.j}`);
    for (const c of [...cells, ...too]) this.#uncut.set(`${c.i},${c.j}`, c);
    for (const [key, join] of this.#graph.joins) this.#nearer(key, join.length + STRETCH_COST);
    this.#spread();
  }

  /** If that is news. */
  #nearer(key: string, cost: number): void {
    if (cost >= (this.#reach.get(key) ?? Number.POSITIVE_INFINITY)) return;
    this.#reach.set(key, cost);
    this.#spreading.push(cost, key);
  }

  /** Tells on from every corner newly nearer: the corners along dry cell edges from it, and the cells not yet cut that have it. */
  #spread(): void {
    const g = this.#graph;
    while (this.#spreading.size > 0) {
      const cost = this.#spreading.least ?? 0;
      const key = this.#spreading.pop() ?? "";
      const at = g.places.get(key);
      if (at === undefined || cost > (this.#reach.get(key) ?? 0)) continue;
      for (const id of g.cellsAt(key)) if (this.#uncut.has(id)) this.#queue.push(cost, id);
      for (const q of g.around(key))
        if (g.dry(at, q)) this.#nearer(cornerKey(q), cost + apart(q.x - at.x, q.y - at.y) + STRETCH_COST);
    }
  }

  /**
   * Of those that give a home: the cheapest to reach by new lane from the lanes so far or from a
   * road. Undefined when none is left.
   */
  next(): Cell | undefined {
    while (this.#queue.size > 0) {
      const cell = this.#uncut.get(this.#queue.pop() ?? "");
      if (cell === undefined) continue;
      this.#uncut.delete(`${cell.i},${cell.j}`);
      return cell;
    }
    return undefined;
  }

  /** Its length, less `OPEN_SAVES` of it for each cell beside it that still wants a lane. */
  #cost(a: At, b: At): number {
    const open = (this.#graph.pairOf(a, b)?.split("|") ?? []).filter((cell) => this.#open.has(cell)).length;
    return (apart(b.x - a.x, b.y - a.y) + STRETCH_COST) * Math.max(OPEN_LEAST, 1 - OPEN_SAVES * open);
  }

  /** Undefined where none does. */
  along(cell: Cell, k: number): Lane | undefined {
    const [ni, nj] = cell.across[k] ?? [cell.i, cell.j];
    const id = this.#along.get(pairKey(cell.i, cell.j, ni, nj));
    return id === undefined ? undefined : this.lanes[id];
  }

  /** The lanes along a cell's edges, by the edge: those a door brings (none for null), and of the lanes there already those `may` allows (all, where it is not given). */
  alongBy(cell: Cell, door: Door | null, may?: (lane: Lane) => boolean): (Lane | undefined)[] {
    const fresh = new Map<string, Lane>();
    for (const lane of door?.fresh ?? []) {
      const [far, near] = [lane.points[0], lane.points.at(-1)];
      const pair = far === undefined || near === undefined ? undefined : this.#graph.pairOf(far, near);
      if (pair !== undefined && lane.toRoad < 0) fresh.set(pair, lane);
    }
    return cell.across.map(([ni, nj]) => {
      const pair = pairKey(cell.i, cell.j, ni, nj);
      const there = this.lanes[this.#along.get(pair) ?? -1];
      return fresh.get(pair) ?? (there !== undefined && may?.(there) !== false ? there : undefined);
    });
  }

  /** By lanes and roads. */
  #wayOf(lane: Lane): number {
    return this.#on.get(cornerKey(lane.points[0] ?? ORIGIN))?.way ?? 0;
  }

  /**
   * The doors of a cell that are lanes already there (those `may` allows): along its edges, each
   * edge long enough to hold a gate, and from a road to one of its corners. The nearest the square
   * by its way first.
   */
  there(cell: Cell, may?: (lane: Lane) => boolean): Door[] {
    const along = this.alongBy(cell, null, may);
    const doors: Door[] = along.flatMap((lane, k) => {
      const [a, b] = [cell.corners[k] ?? cell, cell.corners[(k + 1) % cell.corners.length] ?? cell];
      return lane === undefined || apart(b.x - a.x, b.y - a.y) < DOOR_LEAST ? [] : [{ k, lane, fresh: [] }];
    });
    for (const lane of this.#joined.get(`${cell.i},${cell.j}`) ?? [])
      if (may?.(lane) !== false) doors.push({ k: -1, lane, fresh: [] });
    return doors.toSorted((p, q) => this.#wayOf(p.lane) - this.#wayOf(q.lane) || p.k - q.k);
  }

  /** Each with what it costs. */
  #joins(cell: Cell): { readonly cost: number; readonly door: Door }[] {
    return cell.corners.flatMap((p) => {
      const join = this.#on.has(cornerKey(p)) ? null : this.#joinAt(cornerKey(p));
      if (join === null) return [];
      const { points, length } = join;
      const lane: Lane = { id: this.lanes.length, points, length, toLane: -1, toRoad: join.road, at: join.at };
      return [{ cost: length + STRETCH_COST + WAY_COST * join.byRoad, door: { k: -1, lane, fresh: [lane] } }];
    });
  }

  /**
   * The doors a cell may take, the best first: the lanes already there (`there`), the one nearest
   * the square by its way first; then the new ones, the cheapest first: for each other edge long and
   * dry enough, a lane along it and on to the tree by the cheapest way (`#grow`), and a lane from a
   * road to one of its corners (`#joins`). The new ones are worked out only when asked for. The
   * cell is no longer one that wants a lane.
   */
  *doorsOf(cell: Cell): Generator<Door> {
    this.#open.delete(`${cell.i},${cell.j}`);
    yield* this.there(cell);
    const bare = this.alongBy(cell, null).flatMap((lane, k) => {
      const [a, b] = [cell.corners[k] ?? cell, cell.corners[(k + 1) % cell.corners.length] ?? cell];
      return lane !== undefined || apart(b.x - a.x, b.y - a.y) < DOOR_LEAST ? [] : [k];
    });
    const grown = [...bare.flatMap((k) => this.#grow(cell, k) ?? []), ...this.#joins(cell)];
    for (const { door } of grown.toSorted((a, b) => a.cost - b.cost || a.door.k - b.door.k)) yield door;
  }

  /**
   * A lane along a cell's edge from its corner `k` to the next, and on from an end of it to the tree
   * by the cheapest way (`#toTree`). Null where the edge is not dry, or no such way is.
   */
  #grow(cell: Cell, k: number): { readonly cost: number; readonly door: Door } | null {
    const [a, b] = [cell.corners[k] ?? cell, cell.corners[(k + 1) % cell.corners.length] ?? cell];
    const [ka, kb] = [cornerKey(a), cornerKey(b)];
    if (!this.#graph.dry(a, b)) return null;
    const found = this.#toTree([ka, kb], this.#cost(a, b));
    if (found === null) return null;
    const corners = found.corners[0] === ka ? [kb, ...found.corners] : [ka, ...found.corners];
    return { cost: found.cost, door: this.#door(k, corners, found.join) };
  }

  /**
   * The cheapest way by new lane from either end of a cell edge (a lane along it costing `first`) to
   * the tree: along dry cell edges no lane runs on, to a corner a lane passes, or to a corner that
   * may join a road. It sets out from the end whose other end no lane passes yet, so that the lanes
   * stay a tree. Gives what it costs, its corners from the edge's end to where it ends, and the
   * join it ends by, if any; null where no such way is.
   */
  #toTree(
    ends: readonly [string, string],
    first: number,
  ): { readonly cost: number; readonly corners: string[]; readonly join: Join | null } | null {
    const search: Search = { ends, reached: new Map(), open: new Heap<string>() };
    ends.forEach((near, n) => {
      if (this.#on.has(ends[1 - n] ?? "")) return;
      search.reached.set(near, { cost: first, from: null });
      search.open.push(first, near);
    });
    let best: { readonly cost: number; readonly at: string; readonly join: Join | null } | null = null;
    while (search.open.size > 0) {
      const cost = search.open.least ?? 0;
      const key = search.open.pop() ?? "";
      if (best !== null && cost >= best.cost) break;
      if (cost > (search.reached.get(key)?.cost ?? 0)) continue;
      const end = this.#endAt(key, cost);
      if (end !== null && (best === null || end.cost < best.cost)) best = { ...end, at: key };
      // A lane ends at the first corner another passes: none goes on through one.
      if (!this.#on.has(key)) this.#onward(search, key, cost);
    }
    if (best === null) return null;
    const corners: string[] = [];
    for (let key: string | null = best.at; key !== null; key = search.reached.get(key)?.from ?? null)
      corners.unshift(key);
    return { cost: best.cost, corners, join: best.join };
  }

  /** What a way that has cost `cost` to a corner costs in all if it ends there: at a lane that passes the corner, or by the corner's join to a road; null where it cannot end there. */
  #endAt(key: string, cost: number): { readonly cost: number; readonly join: Join | null } | null {
    const on = this.#on.get(key);
    if (on !== undefined) return { cost: cost + WAY_COST * on.way, join: null };
    const join = this.#joinAt(key);
    return join === null ? null : { cost: cost + join.length + STRETCH_COST + WAY_COST * join.byRoad, join };
  }

  /** Goes on with a search from a corner reached at `cost`: along each dry cell edge from it but the edge the search began on, to each corner that is cheaper so. */
  #onward(search: Search, key: string, cost: number): void {
    const g = this.#graph;
    const at = g.places.get(key) ?? ORIGIN;
    for (const q of g.around(key)) {
      const kq = cornerKey(q);
      if (search.ends.includes(key) && search.ends.includes(kq)) continue;
      const to = cost + this.#cost(at, q);
      if (to >= (search.reached.get(kq)?.cost ?? Number.POSITIVE_INFINITY) || !g.dry(at, q)) continue;
      search.reached.set(kq, { cost: to, from: key });
      search.open.push(to, kq);
    }
  }

  /** The door of a cell's edge `k` whose lanes run corner to corner along `corners`, from the door's far end to where the way ends: at a corner a lane passes, or by `join` at a road. Its lanes are numbered as they will be when taken. */
  #door(k: number, corners: readonly string[], join: Join | null): Door {
    const g = this.#graph;
    const first = this.lanes.length;
    const fresh: Lane[] = [];
    for (let n = 0; n + 1 < corners.length; n++) {
      const [p, q] = [g.places.get(corners[n] ?? "") ?? ORIGIN, g.places.get(corners[n + 1] ?? "") ?? ORIGIN];
      const points = g.edgePoints(p, q) ?? [];
      const last = n + 2 === corners.length;
      const toLane = !last
        ? first + n + 1
        : join === null
          ? (this.#on.get(corners[n + 1] ?? "")?.lane ?? -1)
          : first + n + 1;
      fresh.push({ id: first + n, points, length: longOf(points), toLane, toRoad: -1, at: 0 });
    }
    if (join !== null)
      fresh.push({
        id: first + fresh.length,
        points: join.points,
        length: join.length,
        toLane: -1,
        toRoad: join.road,
        at: join.at,
      });
    return { k, lane: fresh[0] ?? { id: first, points: [], length: 0, toLane: -1, toRoad: -1, at: 0 }, fresh };
  }

  /** Unless the lane to it would cross a parcel cut already. */
  #joinAt(key: string): Join | null {
    const join = this.#graph.joins.get(key);
    if (join === undefined || this.#crossed.has(key)) return null;
    const xs = join.points.map((p) => p.x);
    const ys = join.points.map((p) => p.y);
    const reach = LANE_COVER + 2;
    const [x0, y0, x1, y1] = [
      Math.min(...xs) - reach,
      Math.min(...ys) - reach,
      Math.max(...xs) + reach,
      Math.max(...ys) + reach,
    ];
    const by = this.#held.filter(({ parcel: p }) => p.x < x1 && p.y < y1 && p.x + p.w > x0 && p.y + p.h > y0);
    const inOne = (x: number, y: number): boolean => by.some(({ parcel: p, outline }) => outline.has(x - p.x, y - p.y));
    for (let n = 0; by.length > 0 && n + 1 < join.points.length; n++) {
      const [p, q] = [join.points[n] ?? { x: 0, y: 0 }, join.points[n + 1] ?? { x: 0, y: 0 }];
      for (const [x, y] of tilesNear(p.x, p.y, q.x, q.y, reach))
        if (inOne(x, y)) {
          this.#crossed.add(key);
          return null;
        }
    }
    return join;
  }

  /** Takes a door for the parcel cut with its gate on it: its new lanes are laid down among the town's, the nearest the town last, and the parcel is kept off the joins to come. */
  take(door: Door, cut: Held): void {
    this.#held.push(cut);
    this.lanes.push(...door.fresh);
    for (const lane of door.fresh.toReversed()) this.#laid(lane);
    this.#spread();
  }

  /** Keeps a new lane: the cell edge it runs along, or the cells it comes to from a road; and that its far corner is on a lane now, with its way to the square. */
  #laid(lane: Lane): void {
    const g = this.#graph;
    const [far, near] = [lane.points[0] ?? ORIGIN, lane.points.at(-1) ?? ORIGIN];
    const pair = lane.toLane < 0 ? undefined : g.pairOf(far, near);
    if (pair !== undefined) this.#along.set(pair, lane.id);
    for (const cell of pair?.split("|") ?? []) this.#open.delete(cell);
    if (lane.toLane < 0)
      for (const id of g.cellsAt(cornerKey(far))) this.#joined.set(id, [...(this.#joined.get(id) ?? []), lane]);
    const road = this.#roads.find((r) => r.id === lane.toRoad);
    const byRoad = road === undefined ? 0 : byRoadFrom(road, lane.at, this.#town);
    const way = lane.length + (lane.toLane < 0 ? byRoad : (this.#on.get(cornerKey(near))?.way ?? 0));
    this.#on.set(cornerKey(far), { lane: lane.id, way });
    this.#nearer(cornerKey(far), ROUND_COST * Math.max(0, way - g.cost(far)));
  }

  /**
   * The way from a gate on a door's lane, at the lane's point nearest the gate, to the town's square:
   * the part of that lane to its nearer end, each lane it branches from in turn, and the road it
   * joins from the point it joins it at to the square (or the square itself). Each stretch with its
   * length. The door need not be taken yet.
   */
  wayFrom(door: Door, gate: At): WayStretch[] {
    const lane = (id: number): Lane | undefined => this.lanes[id] ?? door.fresh.find((l) => l.id === id);
    const out: WayStretch[] = [{ on: "lane", id: door.lane.id, length: partFrom(door.lane.points, gate) }];
    let at: Lane = door.lane;
    for (let guard = 0; at.toLane >= 0 && guard <= this.lanes.length + door.fresh.length; guard++) {
      const next = lane(at.toLane);
      if (next === undefined) break;
      out.push({ on: "lane", id: next.id, length: next.length });
      at = next;
    }
    const last = at;
    const road = this.#roads.find((r) => r.id === last.toRoad);
    if (road !== undefined) out.push({ on: "road", id: road.id, length: byRoadFrom(road, last.at, this.#town) });
    return out;
  }
}

/** Tiles. */
function partFrom(points: readonly At[], from: At): number {
  let [best, k0] = [Number.POSITIVE_INFINITY, 0];
  points.forEach((p, k) => {
    const d = apart(p.x - from.x, p.y - from.y);
    if (d < best) [best, k0] = [d, k];
  });
  return longOf(points.slice(k0));
}

/** Tiles. */
function byRoadFrom(road: Road, at: number, town: Town): number {
  const p = road.points;
  return longOf(road.from === town.id ? p.slice(0, at + 1) : p.slice(at));
}

/**
 * How far it is at the least from a corner of a town's home cells to its square, along dry cell edges
 * to a corner that may join a road and on by the road: what a gate's way by its lanes is held against
 * (`planchecks.ts`). Infinite for a place that is no corner, or one no such way reaches.
 */
export function cheapestWays(land: Land, town: Town, roads: readonly Road[]): (corner: At) => number {
  const own = roads.filter((r) => r.from === town.id || r.to === town.id);
  const graph = new Graph(land, homeCells(town, land.seed), own, town);
  return (corner) => graph.cost(corner);
}

/** The cell edges round a town as a graph of corners: which are dry, where a corner may join a road, and the cheapest way from each corner to the town's square (by cell edges, then road). */
class Graph {
  /** By key. */
  readonly places = new Map<string, At>();
  readonly joins = new Map<string, Join>();
  /** By square (`i,j`). */
  readonly #cells = new Map<string, string[]>();
  readonly #land: Land;
  readonly #best = new Map<string, number>();
  readonly #edges = new Map<string, At[]>();
  /** By their corners' keys (both ways). */
  readonly #pairs = new Map<string, string>();
  /** By corners' keys, once asked. */
  readonly #dry = new Map<string, boolean>();

  constructor(land: Land, cells: readonly Cell[], roads: readonly Road[], town: Town) {
    this.#land = land;
    for (const cell of cells)
      for (let k = 0; k < cell.corners.length; k++) {
        const [a, b] = [cell.corners[k] ?? cell, cell.corners[(k + 1) % cell.corners.length] ?? cell];
        this.places.set(cornerKey(a), a);
        this.#cells.set(cornerKey(a), [...(this.#cells.get(cornerKey(a)) ?? []), `${cell.i},${cell.j}`]);
        this.#link(a, b);
        this.#link(b, a);
        const [ni, nj] = cell.across[k] ?? [cell.i, cell.j];
        const pair = pairKey(cell.i, cell.j, ni, nj);
        this.#pairs.set(`${cornerKey(a)}|${cornerKey(b)}`, pair);
        this.#pairs.set(`${cornerKey(b)}|${cornerKey(a)}`, pair);
      }
    this.#search(roads, town);
  }

  #link(a: At, b: At): void {
    const list = this.#edges.get(cornerKey(a));
    if (list === undefined) this.#edges.set(cornerKey(a), [b]);
    else if (!list.some((p) => cornerKey(p) === cornerKey(b))) list.push(b);
  }

  /** By square (`i,j`). */
  cellsAt(key: string): readonly string[] {
    return this.#cells.get(key) ?? [];
  }

  around(key: string): readonly At[] {
    return this.#edges.get(key) ?? [];
  }

  /** `pairKey`. */
  pairOf(a: At, b: At): string | undefined {
    return this.#pairs.get(`${cornerKey(a)}|${cornerKey(b)}`);
  }

  /** Or infinite. */
  cost(p: At): number {
    return this.#best.get(cornerKey(p)) ?? Number.POSITIVE_INFINITY;
  }

  /** Worked out once for each edge. */
  dry(a: At, b: At): boolean {
    const [ka, kb] = [cornerKey(a), cornerKey(b)];
    const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    let dry = this.#dry.get(key);
    if (dry === undefined) {
      dry = dryLane(this.#land, wandering(a, b, this.#land.seed));
      this.#dry.set(key, dry);
    }
    return dry;
  }

  /** Else null. */
  edgePoints(a: At, b: At): At[] | null {
    return this.dry(a, b) ? wandering(a, b, this.#land.seed) : null;
  }

  /** Each corner's cheapest way to the square: first its join to the nearest point of the town's roads (or the square) within `JOIN_MOST`, then along dry cell edges, the cheapest first. */
  #search(roads: readonly Road[], town: Town): void {
    const open = new Heap<string>();
    for (const [key, p] of this.places) {
      const join = this.#join(p, roads, town);
      if (join === null) continue;
      this.joins.set(key, join);
      this.#best.set(key, join.length + join.byRoad);
      open.push(join.length + join.byRoad, key);
    }
    while (open.size > 0) {
      const cost = open.least ?? 0;
      const key = open.pop() ?? "";
      const at = this.places.get(key);
      if (at === undefined || cost > (this.#best.get(key) ?? Number.POSITIVE_INFINITY)) continue;
      for (const q of this.around(key)) {
        const kq = cornerKey(q);
        const to = cost + apart(q.x - at.x, q.y - at.y);
        if (to >= (this.#best.get(kq) ?? Number.POSITIVE_INFINITY) || !this.dry(q, at)) continue;
        this.#best.set(kq, to);
        open.push(to, kq);
      }
    }
  }

  /** The nearest point of the town's roads, or its square, within `JOIN_MOST` of a corner, where a lane from the corner to it would be dry: with how far it is by road from there to the square. */
  #join(p: At, roads: readonly Road[], town: Town): Join | null {
    let best: { readonly road: number; readonly at: number; readonly to: At; readonly byRoad: number } | null = null;
    let near = JOIN_MOST;
    const square = apart(town.x - p.x, town.y - p.y);
    if (square < near) [best, near] = [{ road: -1, at: 0, to: { x: town.x, y: town.y }, byRoad: 0 }, square];
    for (const road of roads)
      road.points.forEach((q, k) => {
        const far = apart(q.x - p.x, q.y - p.y);
        if (far >= near || apart(q.x - town.x, q.y - town.y) > town.home + JOIN_MOST) return;
        near = far;
        best = { road: road.id, at: k, to: q, byRoad: byRoadFrom(road, k, town) };
      });
    if (best === null) return null;
    const { road, at, to, byRoad } = best;
    const points = wandering(p, to, this.#land.seed);
    return dryLane(this.#land, points) ? { road, at, points, length: longOf(points), byRoad } : null;
  }
}
