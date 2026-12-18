/**
 * Finding a way: from where a figure stands to a place, round whatever is solid, as the points to
 * walk to in turn. The page works it out when its player taps or clicks the ground; Leaf never does.
 * Carried over from Outworks (`packages/region/src/way.ts`).
 *
 * The ground is searched in squares of half a tile (A*), a square open where a figure's feet fit on
 * it and a step taken only where they also fit half way to the next (so nothing as thin as a post is
 * stepped through), and the way found is pulled taut, so the figure walks straight wherever it can.
 * A stretch of the way keeps half a pixel more from what is solid than feet need, so that a walker a
 * hair off its line still fits along it. The search looks at no more squares than it is told: where
 * the place cannot be reached within that (it is walled in), the way leads to the square nearest it
 * that the search came to, and the walker looks again from there. Told every square of the land, it
 * finds a way wherever there is one, and where there is none it leads as near as anyone can get.
 *
 * A search names its squares from the square it starts on, as Outworks does (`1 << 18` a row): a
 * square's name is its place from there, so places west of or above the page's corner (the country
 * round a yard) and places across the whole country (65,536 tiles, 131,072 squares) name each
 * square once.
 *
 * In the country a search is made off the frame (`asking.ts`, `wayTo`): a slice of a frame at a time,
 * and only over land whose solid has come, waiting for the rest. `findWay` makes one at once, over a
 * solid all there as it is read (a yard's, a test's).
 */
import { blocked, FOOT, freed, type Place, type Solid, SQUARE, standOn, TILE_PX, unsound } from "@sequoia-leaf/factory";

import {
  ALL_LAND,
  clearAlong,
  drain,
  type LandAsk,
  landAt,
  type Search as Searching,
  settled,
  spent,
} from "./asking.ts";

/** The most squares one search looks at, unless told: about a millisecond on a desktop. A walker on a land asks for every square of it (`squaresOf`). */
export const WAY_MOST = 3000;
/** Every square of a land so many tiles across and down: a search told to look at that many finds a way wherever there is one. */
export const squaresOf = (w: number, h: number): number => w * h * (TILE_PX / SQUARE) ** 2;
/** The furthest a pulled-taut stretch reaches, in squares: bounds what pulling taut costs. */
const TAUT_MOST = 48;
/** The room a stretch of a way keeps: half a pixel more than feet need. */
const ROOM = FOOT + 0.5;

/** The eight ways out of a square: across and down, then the diagonals. */
const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/** Squares in a row of a search's names: any two squares of the country are told apart from wherever a search starts. */
const SPAN = 1 << 18;
/** A search's own square is named as if it stood this far into a row and down the rows. */
const HALF = SPAN / 2;

/** One search: the squares it has looked at, and those waiting, the most promising first. */
class Search {
  /** Whether each square it has asked about is open. */
  readonly #open = new Map<number, boolean>();
  /** What reaching each square costs, and the square it was reached from. */
  readonly cost = new Map<number, number>();
  readonly from = new Map<number, number>();
  readonly done = new Set<number>();
  /** The waiting squares as a heap of pairs: what the whole way through each would cost at best, and its key. */
  readonly #heap: number[] = [];
  readonly #solid: Solid;
  /** The square named first in its row and first of the rows. */
  readonly #x0: number;
  readonly #y0: number;

  /** How much room a mover's feet ask for (`unsound`'s `foot`). */
  readonly #foot: number;

  /** A search from the square at `sx`, `sy`, for feet asking `foot` room. */
  constructor(solid: Solid, sx: number, sy: number, foot: number) {
    this.#solid = solid;
    this.#foot = foot;
    this.#x0 = sx - HALF;
    this.#y0 = sy - HALF;
  }

  /** A square's name, and the square a name is. */
  key(cx: number, cy: number): number {
    return (cy - this.#y0) * SPAN + (cx - this.#x0);
  }
  xOf(key: number): number {
    return (key % SPAN) + this.#x0;
  }
  yOf(key: number): number {
    return Math.floor(key / SPAN) + this.#y0;
  }

  /** Whether a figure's feet fit half way between two squares next to each other. */
  between(ax: number, ay: number, bx: number, by: number): boolean {
    const [a, b] = [standOn(ax, ay), standOn(bx, by)];
    return unsound(this.#solid, (a.x + b.x) / 2, (a.y + b.y) / 2, this.#foot) === null;
  }

  /** Whether a figure's feet fit on a square. */
  open(cx: number, cy: number): boolean {
    const key = this.key(cx, cy);
    let is = this.#open.get(key);
    if (is === undefined) {
      const at = standOn(cx, cy);
      is = unsound(this.#solid, at.x, at.y, this.#foot) === null;
      this.#open.set(key, is);
    }
    return is;
  }

  push(f: number, key: number): void {
    const heap = this.#heap;
    let i = heap.length;
    heap.push(f, key);
    while (i > 0) {
      const up = ((i / 2 - 1) >> 1) * 2;
      if ((heap[up] ?? 0) <= f) break;
      heap[i] = heap[up] ?? 0;
      heap[i + 1] = heap[up + 1] ?? 0;
      i = up;
    }
    heap[i] = f;
    heap[i + 1] = key;
  }

  /** Takes the most promising waiting square; -1 when none waits. */
  pop(): number {
    const heap = this.#heap;
    const top = heap[1];
    const key = heap.pop();
    const f = heap.pop();
    if (top === undefined || key === undefined || f === undefined) return -1;
    const n = heap.length;
    if (n === 0) return top;
    // The last pair is let sink from the top to where it belongs.
    const at = (i: number): number => heap[i] ?? Number.POSITIVE_INFINITY;
    let i = 0;
    for (let low = 2; low < n; low = i * 2 + 2) {
      if (at(low + 2) < at(low)) low += 2;
      if (at(low) >= f) break;
      heap[i] = at(low);
      heap[i + 1] = at(low + 1);
      i = low;
    }
    heap[i] = f;
    heap[i + 1] = key;
    return top;
  }
}

/** How far it is between two squares at best, going across, down and diagonally. */
function apart(ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [Math.abs(ax - bx), Math.abs(ay - by)];
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

/**
 * The nearest place feet asking `foot` room stand clear of what is solid, from `x`, `y` (`freed`'s rings, for
 * any feet), and reached from there in a straight line: a trap's search starts and ends where its own room
 * fits, never on a square it cannot step from, nor one across a fence from where it is.
 */
export function freedFor(solid: Solid, x: number, y: number, foot: number): Place {
  if (foot === FOOT || unsound(solid, x, y, foot) === null) return freed(solid, x, y);
  const [cx, cy] = [Math.floor(x / SQUARE), Math.floor(y / SQUARE)];
  for (let r = 1; r <= FREE_RINGS; r++) {
    let [best, near]: [Place | null, number] = [null, Number.POSITIVE_INFINITY];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
        const p = standOn(cx + dx, cy + dy);
        const far = Math.hypot(p.x - x, p.y - y);
        if (far < near && unsound(solid, p.x, p.y, foot) === null && blocked(solid, x, y, p.x, p.y, 0.5) === null)
          [best, near] = [p, far];
      }
    if (best !== null) return best;
  }
  return freed(solid, x, y);
}
/** How many rings of squares round a place `freedFor` looks in: four tiles. */
const FREE_RINGS = 8;

/**
 * How much more what is left to go counts than what is gone, in a square's place in the queue: a
 * thousandth. Over open ground every square between two places costs the same way through, and with
 * nothing to choose the search would look at all of them (a 200-tile way, tens of thousands of squares);
 * with this it goes on from the one nearer the end, and the way found is within a thousandth of the shortest.
 */
const TIE = 1 + 1 / 1024;

/** Looks at the squares round one: each it is cheaper to reach by way of it waits to be looked at. */
function spread(q: Search, cur: number, tx: number, ty: number): void {
  const [cx, cy] = [q.xOf(cur), q.yOf(cur)];
  const had = q.cost.get(cur) ?? 0;
  for (const [dx, dy] of STEPS) {
    const [nx, ny] = [cx + dx, cy + dy];
    const key = q.key(nx, ny);
    if (q.done.has(key) || !q.open(nx, ny)) continue;
    // A diagonal is walked only where both squares beside it are open: no corner is cut.
    const diagonal = dx !== 0 && dy !== 0;
    if (diagonal && (!q.open(cx + dx, cy) || !q.open(cx, cy + dy))) continue;
    const cost = had + (diagonal ? Math.SQRT2 : 1);
    if (cost >= (q.cost.get(key) ?? Number.POSITIVE_INFINITY)) continue;
    if (!q.between(cx, cy, nx, ny)) continue;
    q.cost.set(key, cost);
    q.from.set(key, cur);
    q.push(cost + apart(nx, ny, tx, ty) * TIE, key);
  }
}

/**
 * A way of points pulled taut: from each point on to the furthest of the next few it walks to in a
 * straight line. A line over land whose solid has not come is not straight (it says `NOT_YET`): the
 * way keeps to the squares the search looked at, whose land had come.
 */
function* taut(solid: Solid, points: readonly Place[], room: number): Searching<Place[]> {
  const out: Place[] = [];
  let at = 0;
  while (at < points.length - 1) {
    if (spent()) yield "slice";
    const a = points[at];
    let next = at + 1;
    for (let j = Math.min(points.length - 1, at + TAUT_MOST); j > at + 1; j--) {
      if (spent()) yield "slice";
      const b = points[j];
      if (a !== undefined && b !== undefined && blocked(solid, a.x, a.y, b.x, b.y, room) === null) {
        next = j;
        break;
      }
    }
    const p = points[next];
    if (p !== undefined) out.push(p);
    at = next;
  }
  return out;
}

/** A way found: the points to walk to in turn, and whether it ends at the place asked for (or the clear ground nearest it). */
export interface Way {
  readonly points: Place[];
  readonly whole: boolean;
}

/**
 * The way from one place to another round whatever is solid, found at once over a solid all there as
 * it is read (`wayTo`, `drain`).
 */
export function findWay(solid: Solid, from: Place, to: Place, most = WAY_MOST, foot = FOOT): Way {
  return drain(wayTo(solid, ALL_LAND, from, to, most, foot));
}

/** How many squares a search looks at between looks at the clock. */
const CLOCK_EVERY = 32;

/**
 * The squares searched from `first` toward the square `tx`, `ty` (A*), at most `most` looked at, a
 * square looked from only once the land round it has come: the square it ends on (the target, else the
 * nearest to it the search came to), and whether that is the target.
 */
function* squaresTo(
  q: Search,
  land: LandAsk,
  first: number,
  tx: number,
  ty: number,
  most: number,
  goal: ((x: number, y: number) => boolean) | null = null,
): Searching<{ end: number; found: boolean }> {
  const target = q.key(tx, ty);
  q.cost.set(first, 0);
  q.push(apart(q.xOf(first), q.yOf(first), tx, ty) * TIE, first);
  let [nearest, nearestFar] = [first, apart(q.xOf(first), q.yOf(first), tx, ty)];
  // Only squares looked at for the first time count against `most`: one waits again each time a cheaper way to it is found.
  for (let looked = 0; looked < most;) {
    if (looked % CLOCK_EVERY === 0 && spent()) yield "slice";
    const cur = q.pop();
    if (cur < 0) break;
    if (q.done.has(cur)) continue;
    // Nothing is judged solid for not being there yet.
    yield* landAt(land, q.xOf(cur) * SQUARE + SQUARE / 2, q.yOf(cur) * SQUARE + SQUARE / 2);
    looked++;
    q.done.add(cur);
    // Given what is wanted, only that ends it (the target only leads it on); else the target.
    if (goal === null ? cur === target : goal(q.xOf(cur), q.yOf(cur))) return { end: cur, found: true };
    const far = apart(q.xOf(cur), q.yOf(cur), tx, ty);
    if (far < nearestFar) [nearest, nearestFar] = [cur, far];
    spread(q, cur, tx, ty);
  }
  return { end: nearest, found: false };
}

/**
 * The way from a place to the nearest place `wanted` says is wanted (a lane or a road, `abroad.ts`), round
 * whatever is solid, as a search made over frames as `wayTo`'s is: led toward `toward` (where they come
 * nearest as the crow flies), it ends at the first wanted square it reaches, wherever that is. None
 * (`whole` false, no points) where it reaches none within `most` squares.
 */
export function* wayToAny(
  solid: Solid,
  land: LandAsk,
  from: Place,
  toward: Place,
  wanted: (p: Place) => boolean,
  most = WAY_MOST,
  foot = FOOT,
): Searching<Way> {
  yield* landAt(land, from.x, from.y);
  const start = yield* settled(land, () => freedFor(solid, from.x, from.y, foot));
  const [sx, sy] = [Math.floor(start.x / SQUARE), Math.floor(start.y / SQUARE)];
  const q = new Search(solid, sx, sy, foot);
  const first = q.key(sx, sy);
  const [tx, ty] = [Math.floor(toward.x / SQUARE), Math.floor(toward.y / SQUARE)];
  const { end, found } = yield* squaresTo(q, land, first, tx, ty, most, (x, y) => wanted(standOn(x, y)));
  if (!found) return { points: [], whole: false };
  // On a wanted square already: there, or onto the wanted place of the square it stands on.
  if (end === first) {
    const at = standOn(q.xOf(first), q.yOf(first));
    return { points: wanted(from) ? [{ x: from.x, y: from.y }] : [{ x: from.x, y: from.y }, at], whole: true };
  }
  const squares: Place[] = [];
  for (let key: number | undefined = end; key !== undefined; key = q.from.get(key))
    squares.push(standOn(q.xOf(key), q.yOf(key)));
  squares.reverse();
  squares[0] = { x: from.x, y: from.y };
  return { points: yield* taut(solid, squares, foot === FOOT ? ROOM : foot + 0.5), whole: true };
}

/**
 * The way from one place to another round whatever is solid, as a search made over frames (`asking.ts`)
 * over `land`, whose solid it waits for. The way ends at the place itself, or at the clear ground nearest
 * it where the place is solid; where that cannot be reached within `most` squares, as near to it as the
 * search came (`whole` false). No points: there is nowhere to go. `foot` is the room the mover's feet ask
 * for: a figure's own, or a trap's more.
 */
export function* wayTo(
  solid: Solid,
  land: LandAsk,
  from: Place,
  to: Place,
  most = WAY_MOST,
  foot = FOOT,
): Searching<Way> {
  yield* landAt(land, to.x, to.y);
  const goal = yield* settled(land, () => freedFor(solid, to.x, to.y, foot));
  const room = foot === 0 ? 0 : foot === FOOT ? ROOM : foot + 0.5;
  // The straight way, where it is clear, needs no search: judged a stretch of land at a time, and as
  // far ahead as `REACH`; clear that far, it leads there, to be looked on from as the mover comes.
  const straight = yield* clearAlong(solid, land, from, goal, room);
  if (straight.why === null) return { points: [straight.to], whole: straight.to === goal };
  yield* landAt(land, from.x, from.y);
  const start = yield* settled(land, () => freedFor(solid, from.x, from.y, foot));
  const [sx, sy] = [Math.floor(start.x / SQUARE), Math.floor(start.y / SQUARE)];
  const [tx, ty] = [Math.floor(goal.x / SQUARE), Math.floor(goal.y / SQUARE)];
  const q = new Search(solid, sx, sy, foot);
  const first = q.key(sx, sy);
  const { end, found } = yield* squaresTo(q, land, first, tx, ty, most);
  if (end === first && !found) return { points: [], whole: false };
  const squares: Place[] = [];
  for (let key: number | undefined = end; key !== undefined; key = q.from.get(key))
    squares.push(standOn(q.xOf(key), q.yOf(key)));
  squares.reverse();
  squares[0] = { x: from.x, y: from.y };
  if (found) squares.push(goal);
  return { points: yield* taut(solid, squares, room), whole: found };
}
