/**
 * The deposits every home parcel is given (`Deposits`): for each resource ground the content says a
 * home parcel holds at least (not wood), one small bank or outcrop on each home cell (`cells.ts`),
 * a thing a player finds on their plot and builds beside.
 *
 * A deposit lies within `REACH` of its cell's cut point, `MARGIN` inside the cell's edges and town
 * rings and `ROAD_CLEAR` off any road, on the largest piece of that room, so whatever is trimmed
 * from the cell the parcel keeps it. It starts where the ground's small rise and fall puts it
 * (lowest for a resource that lies by water, highest for high ground, `LIE`), on open dry ground,
 * and spreads over the next lowest (or highest) tiles, a fine noise making its edge ragged, to
 * about two and a half times the least the content asks, trimmed of arms a tile wide: so it takes
 * the shape of its dip or knoll, never a square or a disc. Its edge is dry, it holds the content's
 * blocks, and it is `APART` from the cell's other deposits; a cell with no place for one has none,
 * and is no home parcel.
 *
 * A cell's deposits are worked out once from the seed, the towns, the roads and the natural land
 * alone: the same on the world and on every page, whatever was read first.
 */
import { type At, type Cell, HOME_STEP, homeCell, homeCut, inside, isHomeCell } from "./cells.ts";
import type { TownAt } from "./country.ts";
import { P } from "./cover.ts";
import { apart, hash, vnoise } from "./noise.ts";
import { detail } from "./relief.ts";
import type { LandData, LandPlace } from "./starter.ts";

/** Tiles. */
export const REACH = 50;
/** How far inside its cell's edges, and inside its town's own ground and reach, a deposit's tiles lie at least, in tiles: more than a parcel's margin there, but where it is drawn wider. */
const MARGIN = 18;
/** How far from a road's middle line a deposit's tiles keep, in tiles: a road cuts a parcel in two, and a deposit lies on one side of it. */
const ROAD_CLEAR = 6;
/** Tiles. */
const RAGGED = 3;
/** How much further inside its room, in tiles, a deposit starts than it may lie: more than it reaches from where it starts, most often. */
const INSET = 10;
/** Tiles, tile to tile. */
const APART = 16;
/** How many times the least the content asks a deposit holds, and how far either way the cell's seed moves that. */
const SIZE = 2.5;
const SPREAD = 0.3;
/** Each way. */
const SAMPLE = 4;
/**
 * How many spots a deposit is spread from, at most, and how far apart any two are; how many spots are
 * looked at, at most, those spread from and those passed over as not open ground; and how near a spot
 * passed over another is passed over with it.
 */
const TRIES = 6;
const TRIED_APART = 20;
const LOOKS = 40;
const SHUT = 10;
/** How far a fine noise moves a tile's turn to be taken into a deposit, by the ground's own rise and fall; and how far a gentle bowl round its spot does at its own radius. */
const FINE = 0.0012;
const BOWL = 0.0009;
/** The oldest let go first: worked out again, they are the same. */
const KEPT = 8192;

/** Which way of the ground's small rise and fall a deposit of each kind of place lies: the lowest (-1), the highest (1), or the most level (0). */
const LIE: Readonly<Record<LandPlace, -1 | 0 | 1>> = {
  "by-water": -1,
  "sea-edge": -1,
  "high-ground": 1,
  woodland: 0,
  "open-country": 0,
};

/** What deposits ask of the land: its seed and the grounds of its parts, a tile's part exactly (`Land.partAlone`, which never asks for deposits), and its ground as a map of the land has it (`Land.sketch`). */
export interface DepositLand {
  readonly seed: number;
  readonly parts: LandData["parts"];
  partAlone(x: number, y: number): number;
  sketch(x: number, y: number, out: { h: number }): number;
}

/** Its middle line, a point every few tiles. */
export interface RoadLine {
  readonly points: readonly At[];
}

/** Its ground, box, and which tiles of the box are its, row by row. */
export interface Deposit {
  readonly ground: number;
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
  readonly tiles: Uint8Array;
}

/** A ground a home cell is given a deposit of: how many tiles of it at least, how many blocks among them, which way it lies, and its resource's seed. */
interface Want {
  readonly ground: number;
  readonly least: number;
  readonly blocks: number;
  readonly lie: -1 | 0 | 1;
  readonly seed: number;
}

/** Or -1. */
export function depositAt(deposits: readonly Deposit[], x: number, y: number): number {
  for (const d of deposits) {
    const [lx, ly] = [x - d.x0, y - d.y0];
    if (lx >= 0 && ly >= 0 && lx < d.w && ly < d.h && d.tiles[ly * d.w + lx] === 1) return d.ground;
  }
  return -1;
}

/** The grounds home cells are given deposits of, by what the land is made of: each the content says a home parcel holds at least that is a resource, in its order. */
function wantsOf(data: LandData): Want[] {
  return data.least.flatMap((l) => {
    const r = data.resources.find((one) => one.ground === l.ground);
    return r === undefined
      ? []
      : [{ ground: l.ground, least: l.least, blocks: l.blocks, lie: LIE[r.in], seed: r.seed }];
  });
}

/** The tiles round a cell's cut point a deposit may lie on: within `REACH` of it, `MARGIN` inside its edges and its town's rings. Kept as they are found. */
class Room {
  readonly cx: number;
  readonly cy: number;
  /** 0 not yet known, 1 a deposit may lie there, 2 not. */
  readonly #known = new Uint8Array((REACH * 2 + 1) * (REACH * 2 + 1));
  readonly #knownStart = new Uint8Array((REACH * 2 + 1) * (REACH * 2 + 1));
  readonly #others: readonly At[];
  readonly #town: TownAt;
  readonly #seed: number;
  /** As runs of four numbers: where each begins and ends. */
  readonly #roads: readonly number[];

  constructor(cell: Cell, town: TownAt, roads: readonly RoadLine[], seed: number) {
    [this.cx, this.cy] = [cell.x, cell.y];
    this.#others = cell.across.map(([i, j]) => homeCut(i, j, seed));
    this.#town = town;
    this.#seed = seed;
    const near = REACH + ROAD_CLEAR + 1;
    this.#roads = roads.flatMap((r) =>
      r.points.slice(1).flatMap((b, k) => {
        const a = r.points[k] ?? b;
        const out = Math.max(
          Math.min(a.x, b.x) - cell.x,
          cell.x - Math.max(a.x, b.x),
          Math.min(a.y, b.y) - cell.y,
          cell.y - Math.max(a.y, b.y),
        );
        return out > near ? [] : [a.x, a.y, b.x, b.y];
      }),
    );
  }

  holds(x: number, y: number): boolean {
    return this.#kept(x, y, 0, this.#known);
  }

  /** Whether a deposit may start on a tile: `INSET` further inside than it may lie, so that it is never cut short by the room's edge. */
  starts(x: number, y: number): boolean {
    return this.#kept(x, y, INSET, this.#knownStart);
  }

  /** Whether a tile is `inset` inside the room's edges, kept in `known` as it is found. */
  #kept(x: number, y: number, inset: number, known: Uint8Array): boolean {
    const [lx, ly] = [x - this.cx + REACH, y - this.cy + REACH];
    if (lx < 0 || ly < 0 || lx > REACH * 2 || ly > REACH * 2) return false;
    const at = ly * (REACH * 2 + 1) + lx;
    if (known[at] === 0) known[at] = this.#works(x, y, inset) ? 1 : 2;
    return known[at] === 1;
  }

  /** Whether a tile is `inset` tiles further inside than the room's edges, which a fine noise makes ragged (`RAGGED`): a deposit that comes to one is not cut straight. */
  #works(x: number, y: number, by: number): boolean {
    const inset = by + vnoise(x / 5, y / 5, this.#seed + 9) * RAGGED;
    if (apart(x - this.cx, y - this.cy) > REACH - inset) return false;
    const t = this.#town;
    const far = apart(x - t.x, y - t.y);
    if (far < t.ground + MARGIN + inset || far > t.home - MARGIN - inset) return false;
    const me = { x: this.cx, y: this.cy };
    return this.#others.every((o) => inside(x, y, me, o) >= MARGIN + inset) && this.#offRoads(x, y, ROAD_CLEAR + inset);
  }

  /** Whether a tile's middle is `clear` tiles from every stretch of road near the room, at least. */
  #offRoads(x: number, y: number, clear: number): boolean {
    const r = this.#roads;
    for (let k = 0; k + 3 < r.length; k += 4) {
      const [ax, ay, bx, by] = [r[k] ?? 0, r[k + 1] ?? 0, r[k + 2] ?? 0, r[k + 3] ?? 0];
      const [dx, dy] = [bx - ax, by - ay];
      const long = dx * dx + dy * dy;
      const t = long === 0 ? 0 : Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / long));
      if (apart(x + 0.5 - ax - dx * t, y + 0.5 - ay - dy * t) < clear) return false;
    }
    return true;
  }
}

/** Its tiles, across and down. */
interface Spread {
  readonly xs: number[];
  readonly ys: number[];
}

/** Worked out a cell at a time as asked for, and kept. */
export class Deposits {
  readonly #seed: number;
  readonly #wants: readonly Want[];
  readonly #land: DepositLand;
  /** Not asked for. */
  readonly #mapped = { h: 0 };
  #towns: readonly TownAt[] = [];
  #roads: readonly RoadLine[] = [];
  readonly #cells = new Map<number, readonly Deposit[]>();
  /** `ready`. */
  #here: readonly Deposit[] = [];

  /** The deposits of a region's land, of the grounds `data` says every home parcel holds at least. */
  constructor(land: DepositLand, data: LandData) {
    this.#seed = land.seed;
    this.#wants = wantsOf(data);
    this.#land = land;
  }

  /** Read exactly: grass, bare rock or a beach, not wood, marsh or water. */
  #open(x: number, y: number): boolean {
    const part = this.#land.partAlone(Math.round(x), Math.round(y));
    return part === P.open || part === P.rock || part === P.shore;
  }

  /** Anything but water, marsh or a rock face. */
  #dry(x: number, y: number): boolean {
    const [g, p] = [this.#land.sketch(x, y, this.#mapped), this.#land.parts];
    return g === p.open || g === p.wood || g === p.rock || g === p.shore;
  }

  /** What it kept is let go. */
  setTowns(towns: readonly TownAt[], roads: readonly RoadLine[]): void {
    this.#towns = towns;
    this.#roads = roads;
    this.#cells.clear();
  }

  /**
   * Readies the deposits that may lie on a box of tiles (`x0`, `y0` up to but not `x1`, `y1`), for
   * its tiles to ask (`at`). Done before the tiles are made: working a cell's deposits out reads the
   * map of the land.
   */
  ready(x0: number, y0: number, x1: number, y1: number): void {
    this.#here = this.over(x0, y0, x1, y1);
  }

  /** Or -1. */
  at(x: number, y: number): number {
    return this.#here.length === 0 ? -1 : depositAt(this.#here, x, y);
  }

  /** The deposits whose box meets a box of tiles (`x0`, `y0` up to but not `x1`, `y1`), each cell's worked out where it is not yet kept. */
  over(x0: number, y0: number, x1: number, y1: number): Deposit[] {
    const found: Deposit[] = [];
    if (this.#wants.length === 0) return found;
    const step = HOME_STEP;
    for (const t of this.#towns) {
      const [dx, dy] = [Math.max(x0 - t.x, 0, t.x - x1), Math.max(y0 - t.y, 0, t.y - y1)];
      if (dx * dx + dy * dy >= t.home * t.home) continue;
      for (let j = Math.floor((y0 - REACH) / step); j <= Math.floor((y1 + REACH) / step); j++)
        for (let i = Math.floor((x0 - REACH) / step); i <= Math.floor((x1 + REACH) / step); i++) {
          const at = homeCut(i, j, this.#seed);
          const [ax, ay] = [Math.max(x0 - at.x, 0, at.x - x1 + 1), Math.max(y0 - at.y, 0, at.y - y1 + 1)];
          // A tile further than `REACH` from a cut point is never its cell's, a tile more is looked at to be sure.
          if (ax * ax + ay * ay > (REACH + 1) * (REACH + 1) || !isHomeCell(at, t)) continue;
          for (const d of this.#ofTown(i, j, t))
            if (d.x0 < x1 && d.y0 < y1 && d.x0 + d.w > x0 && d.y0 + d.h > y0) found.push(d);
        }
    }
    return found;
  }

  /** None where it is no town's home cell. */
  of(i: number, j: number): readonly Deposit[] {
    const at = homeCut(i, j, this.#seed);
    const town = this.#towns.find((t) => isHomeCell(at, t));
    return town === undefined ? [] : this.#ofTown(i, j, town);
  }

  /** Worked out where they are not kept. */
  #ofTown(i: number, j: number, town: TownAt): readonly Deposit[] {
    const key = j * 65536 + i;
    const had = this.#cells.get(key);
    if (had !== undefined) return had;
    const cell = homeCell(i, j, this.#seed);
    const room = new Room(cell, town, this.#roads, this.#seed);
    const made: Deposit[] = [];
    const spots = this.#spots(room);
    for (const want of this.#wants) {
      const one = this.#place(room, spots, want, made, [i, j]);
      if (one !== null) made.push(one);
    }
    if (this.#cells.size >= KEPT) {
      const oldest = this.#cells.keys().next().value;
      if (oldest !== undefined) this.#cells.delete(oldest);
    }
    this.#cells.set(key, made);
    return made;
  }

  /** The lower, the sooner it is taken. */
  #score(x: number, y: number, lie: -1 | 0 | 1): number {
    const d = detail(x, y, 0, this.#seed);
    return lie === 0 ? Math.abs(d) : -lie * d;
  }

  /**
   * A deposit of a ground for a cell (its square `i`, `j`), or null where it has no place: the
   * places of its room (`spots`), best first by the ground's rise and fall, each looked at in turn
   * until a deposit spread from one holds. One with no open ground where the ground falls to from
   * it, nor at itself, is passed over, and those beside it with it (`SHUT`); one spread from keeps
   * others `TRIED_APART` off, so that the next is another dip or rise (`TRIES`, `LOOKS`).
   */
  #place(
    room: Room,
    spots: readonly (At & { readonly d: number })[],
    want: Want,
    others: readonly Deposit[],
    [i, j]: readonly [number, number],
  ): Deposit | null {
    const area = Math.round(SIZE * want.least * (1 + SPREAD * (hash(i, j, want.seed + 8) * 2 - 1)));
    const reach = Math.round(Math.sqrt(area / Math.PI));
    const score = (d: number): number => (want.lie === 0 ? Math.abs(d) : -want.lie * d);
    const order = spots.toSorted((a, b) => score(a.d) - score(b.d) || a.y - b.y || a.x - b.x);
    const [tried, shut]: [At[], At[]] = [[], []];
    for (const s of order) {
      if (tried.length >= TRIES || tried.length + shut.length >= LOOKS) break;
      if (tried.some((t) => apart(t.x - s.x, t.y - s.y) < TRIED_APART)) continue;
      if (shut.some((t) => apart(t.x - s.x, t.y - s.y) < SHUT)) continue;
      // Where the ground falls to from the spot, or else the spot itself, if open ground lies there and round it as far as the deposit reaches.
      const bottom = this.#bottom(room, s, want.lie);
      const from = this.#roomy(bottom, reach) ? bottom : this.#roomy(s, reach) ? s : null;
      if (from === null) {
        shut.push(s);
        continue;
      }
      tried.push(from);
      const spread = this.#spread(room, want, from, area);
      const one = spread === null ? null : this.#holds(want, spread, others);
      if (one !== null) return one;
    }
    return null;
  }

  /** And the four tiles `reach` from it across and down. */
  #roomy(at: At, reach: number): boolean {
    return this.#open(at.x, at.y) && SIDES.every(([dx, dy]) => this.#open(at.x + dx * reach, at.y + dy * reach));
  }

  /**
   * The places of a room a deposit may start on, every `SAMPLE` tiles, each with the ground's small
   * rise and fall there: of the largest piece of them a road leaves, where a parcel is cut most often.
   */
  #spots(room: Room): (At & { readonly d: number })[] {
    const side = Math.floor((REACH * 2) / SAMPLE) + 1;
    const [sx0, sy0] = [Math.ceil((room.cx - REACH) / SAMPLE) * SAMPLE, Math.ceil((room.cy - REACH) / SAMPLE) * SAMPLE];
    const piece = new Int32Array(side * side).fill(-1);
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) if (room.starts(sx0 + i * SAMPLE, sy0 + j * SAMPLE)) piece[j * side + i] = 0;
    const biggest = largestPiece(piece, side);
    const spots: (At & { readonly d: number })[] = [];
    for (let k = 0; k < side * side; k++) {
      if (piece[k] !== biggest) continue;
      const [x, y] = [sx0 + (k % side) * SAMPLE, sy0 + Math.floor(k / side) * SAMPLE];
      spots.push({ x, y, d: detail(x, y, 0, this.#seed) });
    }
    return spots;
  }

  /** The tile a spot's ground falls (or rises) to, by the ground's rise and fall, among the tiles a deposit may start on: where none beside it is lower. */
  #bottom(room: Room, from: At, lie: -1 | 0 | 1): At {
    let [x, y, here] = [from.x, from.y, this.#score(from.x, from.y, lie)];
    for (let moved = true; moved;) {
      moved = false;
      for (const [dx, dy] of NEIGHBOURS) {
        const v = this.#score(x + dx, y + dy, lie);
        if (v < here && room.starts(x + dx, y + dy)) [x, y, here, moved] = [x + dx, y + dy, v, true];
      }
    }
    return { x, y };
  }

  /**
   * A deposit of `area` tiles spread from a tile over the room: each turn the tile beside it that
   * stands lowest by the ground's rise and fall, a fine noise and a gentle bowl round where it began
   * (`FINE`, `BOWL`), the first by its place where two stand the same; then trimmed (`trimmed`), and
   * spread further while that leaves it fewer than `area`. Null where the room runs out first.
   */
  #spread(room: Room, want: Want, from: At, area: number): Spread | null {
    const side = REACH * 2 + 1;
    const [ox, oy] = [room.cx - REACH, room.cy - REACH];
    const state = new Uint8Array(side * side);
    const radius2 = area / Math.PI;
    const key = (x: number, y: number): number =>
      this.#score(x, y, want.lie) +
      FINE * (vnoise(x / 3, y / 3, want.seed + 7) - 0.5) * 2 +
      (BOWL * ((x - from.x) * (x - from.x) + (y - from.y) * (y - from.y))) / radius2;
    const edge: { x: number; y: number; k: number }[] = [{ x: from.x, y: from.y, k: key(from.x, from.y) }];
    state[(from.y - oy) * side + from.x - ox] = 1;
    const [xs, ys]: [number[], number[]] = [[], []];
    // Spread further while what is trimmed holds less than `area`, a few times at most.
    for (let target = area, turn = 0; turn < 3; turn++) {
      while (xs.length < target) {
        const best = lowest(edge);
        const took = edge[best];
        if (took === undefined) return null;
        edge.splice(best, 1);
        xs.push(took.x);
        ys.push(took.y);
        state[(took.y - oy) * side + took.x - ox] = 2;
        for (const [dx, dy] of SIDES) {
          const [x, y] = [took.x + dx, took.y + dy];
          if (!room.holds(x, y) || state[(y - oy) * side + x - ox] !== 0) continue;
          state[(y - oy) * side + x - ox] = 1;
          edge.push({ x, y, k: key(x, y) });
        }
      }
      const kept = trimmed({ xs, ys }, edge, state, side, [ox, oy]);
      if (kept.xs.length >= area) return kept;
      target += area - kept.xs.length;
    }
    return null;
  }

  /** The deposit a spread makes, if it holds: its edge dry ground on the map of the land, its blocks there, and `APART` from the cell's other deposits. */
  #holds(want: Want, spread: Spread, others: readonly Deposit[]): Deposit | null {
    const { xs, ys } = spread;
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    const [w, h] = [Math.max(...xs) - x0 + 1, Math.max(...ys) - y0 + 1];
    const tiles = new Uint8Array(w * h);
    for (let n = 0; n < xs.length; n++) tiles[((ys[n] ?? 0) - y0) * w + (xs[n] ?? 0) - x0] = 1;
    const one = { ground: want.ground, x0, y0, w, h, tiles };
    // Its edge, every tile with a side out of it, all dry: water or marsh that came into it would cross its edge.
    const mine = (x: number, y: number): boolean => depositAt([one], x, y) >= 0;
    for (let n = 0; n < xs.length; n++) {
      const [x, y] = [xs[n] ?? 0, ys[n] ?? 0];
      if (SIDES.some(([dx, dy]) => !mine(x + dx, y + dy)) && !this.#dry(x, y)) return null;
    }
    if (blocksIn(one) < want.blocks) return null;
    return others.every((o) => farApart(o, one)) ? one : null;
  }
}

const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;
const NEIGHBOURS = [...SIDES, [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

/**
 * Numbers the pieces of a square of places `side` a side (`piece`: 0 for a place in some piece, -1
 * for none), each place beside another across or down in the same piece, from 1 in the order each
 * is first met; gives the number of the largest (the first of two the same), or 0 where there is none.
 */
function largestPiece(piece: Int32Array, side: number): number {
  let [count, best, most] = [0, 0, 0];
  const stack: number[] = [];
  for (let k = 0; k < piece.length; k++) {
    if (piece[k] !== 0) continue;
    count++;
    let size = 0;
    piece[k] = count;
    stack.push(k);
    while (stack.length > 0) {
      const at = stack.pop() ?? 0;
      size++;
      const [i, j] = [at % side, Math.floor(at / side)];
      for (const [di, dj] of SIDES) {
        const [ni, nj] = [i + di, j + dj];
        if (ni < 0 || nj < 0 || ni >= side || nj >= side || piece[nj * side + ni] !== 0) continue;
        piece[nj * side + ni] = count;
        stack.push(nj * side + ni);
      }
    }
    if (size > most) [best, most] = [count, size];
  }
  return best;
}

/**
 * A spread trimmed of arms a tile wide and of notches: only its tiles that lie in some square of two
 * by two of its own are kept, and then any tile beside it with three of its sides kept is taken in.
 * `state` is 2 for each of its tiles, 1 for each beside it (`edge`), over a square `side` a side
 * from `at`.
 */
function trimmed(
  spread: Spread,
  edge: readonly At[],
  state: Uint8Array,
  side: number,
  at: readonly [number, number],
): Spread {
  const [ox, oy] = at;
  const isIn = (x: number, y: number): boolean => state[(y - oy) * side + x - ox] === 2;
  const square = (x: number, y: number): boolean =>
    isIn(x, y) && isIn(x + 1, y) && isIn(x, y + 1) && isIn(x + 1, y + 1);
  const kept: Spread = { xs: [], ys: [] };
  for (let n = 0; n < spread.xs.length; n++) {
    const [x, y] = [spread.xs[n] ?? 0, spread.ys[n] ?? 0];
    if (!(square(x, y) || square(x - 1, y) || square(x, y - 1) || square(x - 1, y - 1))) continue;
    kept.xs.push(x);
    kept.ys.push(y);
  }
  const mine = new Set(kept.xs.map((x, n) => (kept.ys[n] ?? 0) * 65536 + x));
  for (const e of edge) {
    if (SIDES.filter(([dx, dy]) => mine.has((e.y + dy) * 65536 + e.x + dx)).length < 3) continue;
    kept.xs.push(e.x);
    kept.ys.push(e.y);
  }
  return kept;
}

/** The first by its place (down, then across) on a tie; -1 in an empty list. */
function lowest(edge: readonly { readonly x: number; readonly y: number; readonly k: number }[]): number {
  let best = -1;
  for (let n = 0; n < edge.length; n++) {
    const [e, b] = [edge[n], edge[best]];
    if (e === undefined) continue;
    if (b === undefined || e.k < b.k || (e.k === b.k && (e.y < b.y || (e.y === b.y && e.x < b.x)))) best = n;
  }
  return best;
}

/** Taken row by row as they come. */
export function blocksIn(d: Deposit): number {
  const used = new Uint8Array(d.w * d.h);
  const free = (x: number, y: number): boolean => d.tiles[y * d.w + x] === 1 && used[y * d.w + x] === 0;
  let blocks = 0;
  for (let y = 0; y + 1 < d.h; y++)
    for (let x = 0; x + 1 < d.w; x++)
      if (free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1)) {
        for (const [bx, by] of [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ] as const)
          used[by * d.w + bx] = 1;
        blocks++;
      }
  return blocks;
}

/** Whether no tile of one deposit is nearer than `APART` to a tile of another. */
function farApart(a: Deposit, b: Deposit): boolean {
  const [gx, gy] = [
    Math.max(a.x0 - (b.x0 + b.w - 1), b.x0 - (a.x0 + a.w - 1), 0),
    Math.max(a.y0 - (b.y0 + b.h - 1), b.y0 - (a.y0 + a.h - 1), 0),
  ];
  if (gx * gx + gy * gy >= APART * APART) return true;
  for (let ay = 0; ay < a.h; ay++)
    for (let ax = 0; ax < a.w; ax++) {
      if (a.tiles[ay * a.w + ax] !== 1) continue;
      for (let by = 0; by < b.h; by++)
        for (let bx = 0; bx < b.w; bx++) {
          if (b.tiles[by * b.w + bx] !== 1) continue;
          const [dx, dy] = [a.x0 + ax - b.x0 - bx, a.y0 + ay - b.y0 - by];
          if (dx * dx + dy * dy < APART * APART) return false;
        }
    }
  return true;
}
