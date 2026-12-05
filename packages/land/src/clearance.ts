/**
 * Whether a river's line, as it is being drawn, keeps clear of the rivers already drawn and of
 * itself (`drawing.ts`). A line is looked at a run at a time, a run being a few stretches drawn from
 * one link between two squares' points, with the box round them: only runs whose boxes come near
 * each other are looked at stretch by stretch, and of one line only stretches far enough apart along
 * it for the line to have turned between them.
 */
import { boxesApart, crosses, type Line, linesApart } from "./lines.ts";
import { apart } from "./noise.ts";

/** Tiles beyond their half widths. */
export const CLEAR = 4;
/** How near two channels are, beyond their half widths, that touch: no land between them wider than this, in tiles. */
export const TOUCH = 2;
/** Tiles either side of its middle. */
export const HALF_MOST = 22;
/** Tiles, so runs near another are found. */
const SIDE = 512;
const RUN_MOST = 8;
const QUARTER = Math.PI / 2;

/** Where each is, its half width, and the link it was drawn from. */
export interface Strung {
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly half: ArrayLike<number>;
  readonly link: ArrayLike<number>;
}

/** A run of a line: the reach it is of (-1 for a line being drawn), its stretches from `first` up to but not `end`, the box round them, and their widest half width. */
interface Run {
  readonly reach: number;
  readonly first: number;
  readonly end: number;
  readonly box: Line;
  readonly half: number;
}

/** Across or down, whichever is further. */
const fromRun = (x0: number, y0: number, x1: number, y1: number, run: Run): number =>
  Math.max(run.box[0] - x1, x0 - run.box[2], run.box[1] - y1, y0 - run.box[3]);

const stretchOf = (s: Strung, k: number): Line => [s.x[k] ?? 0, s.y[k] ?? 0, s.x[k + 1] ?? 0, s.y[k + 1] ?? 0];

/** The runs of a line's stretches from point `first` up to but not point `end`: a new run wherever the link changes, and every `RUN_MOST` stretches. */
function runsOf(s: Strung, first: number, end: number, reach: number): Run[] {
  const runs: Run[] = [];
  let from = first;
  for (let k = first; k + 1 < end; k++) {
    if (k + 2 < end && s.link[k + 1] === s.link[from] && k + 1 - from < RUN_MOST) continue;
    let [x0, y0, x1, y1, half] = [Infinity, Infinity, -Infinity, -Infinity, 0];
    for (let n = from; n <= k + 1; n++) {
      [x0, x1] = [Math.min(x0, s.x[n] ?? 0), Math.max(x1, s.x[n] ?? 0)];
      [y0, y1] = [Math.min(y0, s.y[n] ?? 0), Math.max(y1, s.y[n] ?? 0)];
      half = Math.max(half, s.half[n] ?? 0);
    }
    runs.push({ reach, first: from, end: k + 1, box: [x0, y0, x1, y1], half });
    from = k + 1;
  }
  return runs;
}

/**
 * How far a line has turned by each point, from its start, at most: the turn at each point taken as
 * no less than it is (a turn of θ is at most π times the sine of half of it, which square roots give).
 */
function turned(s: Strung, count: number): Float64Array {
  const out = new Float64Array(count);
  for (let k = 1; k < count; k++) {
    let turn = 0;
    if (k + 1 < count) {
      const [ux, uy] = [(s.x[k] ?? 0) - (s.x[k - 1] ?? 0), (s.y[k] ?? 0) - (s.y[k - 1] ?? 0)];
      const [vx, vy] = [(s.x[k + 1] ?? 0) - (s.x[k] ?? 0), (s.y[k + 1] ?? 0) - (s.y[k] ?? 0)];
      const long = apart(ux, uy) * apart(vx, vy);
      const cos = long > 0 ? (ux * vx + uy * vy) / long : 1;
      turn = Math.PI * Math.sqrt(Math.max(0, (1 - cos) / 2));
    }
    out[k] = (out[k - 1] ?? 0) + turn;
  }
  return out;
}

/** By their runs, sorted into squares by the boxes round them. */
export class Kept {
  readonly #points: Strung;
  readonly #runs: Run[] = [];
  readonly #squares = new Map<number, number[]>();
  /** So that one in several squares is looked at once. */
  readonly #looked: number[] = [];
  #looking = 0;

  /** `points` are the kept points, which grow as reaches are kept. */
  constructor(points: Strung) {
    this.#points = points;
  }

  /** Its points `first` up to but not `end`. */
  add(reach: number, first: number, end: number): void {
    for (const run of runsOf(this.#points, first, end, reach)) this.addRun(run);
  }

  addRun(run: Run): void {
    const n = this.#runs.length;
    this.#runs.push(run);
    this.#eachSquare(run.box, run.half + CLEAR, (square) => {
      const list = this.#squares.get(square);
      if (list === undefined) this.#squares.set(square, [n]);
      else list.push(n);
    });
  }

  #eachSquare(box: Line, reach: number, each: (square: number) => void): void {
    const [i0, i1] = [Math.floor((box[0] - reach) / SIDE), Math.floor((box[2] + reach) / SIDE)];
    const [j0, j1] = [Math.floor((box[1] - reach) / SIDE), Math.floor((box[3] + reach) / SIDE)];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) each(j * 1024 + i);
  }

  /** Once each. */
  near(run: Run, each: (other: Run) => void): void {
    const looking = ++this.#looking;
    this.#eachSquare(run.box, run.half + HALF_MOST + CLEAR, (square) => {
      for (const n of this.#squares.get(square) ?? []) {
        if (this.#looked[n] === looking) continue;
        this.#looked[n] = looking;
        const other = this.#runs[n];
        if (other !== undefined && boxesApart(run.box, other.box) < run.half + other.half + CLEAR) each(other);
      }
    });
  }
}

/** The reaches with runs near enough a line of `count` points to look at. */
export function reachesNear(kept: Kept, line: Strung, count: number): Set<number> {
  const found = new Set<number>();
  for (const run of runsOf(line, 0, count, -1)) kept.near(run, (other) => found.add(other.reach));
  return found;
}

/** Four numbers each, and each stretch's widest half width. */
class Boxes {
  readonly box: Float64Array;
  readonly half: Float64Array;
  constructor(s: Strung, count: number) {
    this.box = new Float64Array(Math.max(0, count - 1) * 4);
    this.half = new Float64Array(Math.max(0, count - 1));
    for (let k = 0; k + 1 < count; k++) {
      const [ax, ay, bx, by] = [s.x[k] ?? 0, s.y[k] ?? 0, s.x[k + 1] ?? 0, s.y[k + 1] ?? 0];
      this.box[k * 4] = Math.min(ax, bx);
      this.box[k * 4 + 1] = Math.min(ay, by);
      this.box[k * 4 + 2] = Math.max(ax, bx);
      this.box[k * 4 + 3] = Math.max(ay, by);
      this.half[k] = Math.max(s.half[k] ?? 0, s.half[k + 1] ?? 0);
    }
  }

  /** Across or down, whichever is further. */
  apart(k: number, x0: number, y0: number, x1: number, y1: number): number {
    const b = this.box;
    const across = Math.max((b[k * 4] ?? 0) - x1, x0 - (b[k * 4 + 2] ?? 0));
    const down = Math.max((b[k * 4 + 1] ?? 0) - y1, y0 - (b[k * 4 + 3] ?? 0));
    return Math.max(across, down);
  }
}

/** What a line comes too near: its own stretches that come too near others of it, and the kept stretches it comes too near (`touches` where their reaches meet and they only touch). */
export interface TooNear {
  readonly own: number[];
  readonly kept: (readonly [m: number, k: number, touches: boolean])[];
}

/**
 * What a line of `count` points comes too near: a kept stretch (of `keptPoints`, sorted in `kept`)
 * within `CLEAR` of its channel where their reaches do not meet (`meets` says of a kept stretch
 * whether they do), or where they meet,
 * across it or touching it; and of itself, two stretches that cross, or that are far apart along it
 * and come within `CLEAR`.
 */
export function tooNear(
  line: Strung,
  count: number,
  kept: Kept,
  keptPoints: Strung,
  meets: (k: number) => boolean,
): TooNear {
  const found: TooNear = { own: [], kept: [] };
  const me = new Looked(line, count);
  const mine = new Kept(line);
  for (const run of runsOf(line, 0, count, -1)) {
    const keptNear: Run[] = [];
    kept.near(run, (other) => keptNear.push(other));
    // The runs of the line itself, up to this one, whose boxes come near enough this one's to look at.
    const ownNear: Run[] = [run];
    mine.near(run, (other) => ownNear.push(other));
    mine.addRun(run);
    for (let m = run.first; m < run.end; m++) {
      for (const other of ownNear) if (me.nearRun(m, other)) me.againstOwn(m, other, found.own);
      for (const other of keptNear) if (me.nearRun(m, other)) me.againstKept(m, other, keptPoints, meets, found.kept);
    }
  }
  return found;
}

/** A line being looked at: its stretches' boxes, how far it has turned by each point, and how far along it each is. */
class Looked {
  readonly #line: Strung;
  readonly #boxes: Boxes;
  readonly #turns: Float64Array;
  readonly #along: Float64Array;

  constructor(line: Strung, count: number) {
    this.#line = line;
    this.#boxes = new Boxes(line, count);
    this.#turns = turned(line, count);
    this.#along = new Float64Array(count);
    for (let k = 1; k < count; k++)
      this.#along[k] =
        (this.#along[k - 1] ?? 0) +
        apart((line.x[k] ?? 0) - (line.x[k - 1] ?? 0), (line.y[k] ?? 0) - (line.y[k - 1] ?? 0));
  }

  #box(m: number): readonly [number, number, number, number] {
    const b = this.#boxes.box;
    return [b[m * 4] ?? 0, b[m * 4 + 1] ?? 0, b[m * 4 + 2] ?? 0, b[m * 4 + 3] ?? 0];
  }

  /** Whether stretch `m`'s box comes near enough a run's to look at its stretches. */
  nearRun(m: number, run: Run): boolean {
    const [x0, y0, x1, y1] = this.#box(m);
    return fromRun(x0, y0, x1, y1, run) < (this.#boxes.half[m] ?? 0) + run.half + CLEAR;
  }

  /** Puts in `found`, in pairs, stretch `m` and each earlier stretch of a run of the line itself that it crosses, or comes within `CLEAR` of far along. */
  againstOwn(m: number, run: Run, found: number[]): void {
    const [x0, y0, x1, y1] = this.#box(m);
    const half = this.#boxes.half[m] ?? 0;
    for (let n = run.first; n < Math.min(run.end, m - 1); n++) {
      // A line that has turned less than a quarter between two stretches can neither cross itself nor come back near.
      if ((this.#turns[m] ?? 0) - (this.#turns[n + 1] ?? 0) < QUARTER) break;
      const room = half + (this.#boxes.half[n] ?? 0) + CLEAR;
      if (this.#boxes.apart(n, x0, y0, x1, y1) >= room) continue;
      const [here, there] = [stretchOf(this.#line, m), stretchOf(this.#line, n)];
      const far = (this.#along[m] ?? 0) - (this.#along[n + 1] ?? 0) > 2 * room + 8;
      if (crosses(here, there) || (far && linesApart(here, there) < room)) found.push(m, n);
    }
  }

  /** Puts in `found` each stretch of a kept run that stretch `m` comes too near, as `tooNear` says. */
  againstKept(
    m: number,
    run: Run,
    kept: Strung,
    meets: (k: number) => boolean,
    found: (readonly [number, number, boolean])[],
  ): void {
    const [x0, y0, x1, y1] = this.#box(m);
    const half = this.#boxes.half[m] ?? 0;
    for (let k = run.first; k < run.end; k++) {
      const there: Line = [kept.x[k] ?? 0, kept.y[k] ?? 0, kept.x[k + 1] ?? 0, kept.y[k + 1] ?? 0];
      const both = half + Math.max(kept.half[k] ?? 0, kept.half[k + 1] ?? 0);
      const gap = Math.max(
        Math.min(there[0], there[2]) - x1,
        x0 - Math.max(there[0], there[2]),
        Math.min(there[1], there[3]) - y1,
        y0 - Math.max(there[1], there[3]),
      );
      if (gap >= both + CLEAR) continue;
      const here = stretchOf(this.#line, m);
      if (!meets(k)) {
        if (linesApart(here, there) < both + CLEAR) found.push([m, k, false]);
      } else if (crosses(here, there)) found.push([m, k, false]);
      else if (linesApart(here, there) < both + TOUCH) found.push([m, k, true]);
    }
  }
}
