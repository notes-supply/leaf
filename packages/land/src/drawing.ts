/**
 * One drawing of a region's rivers from its waters' grid (`rivers.ts` says how rivers are drawn, and
 * draws them over again until none comes too near another).
 */
import { CLEAR, HALF_MOST, Kept, reachesNear, type Strung, tooNear } from "./clearance.ts";
import { roundBy, rounded } from "./lines.ts";
import { apart, hash, hashU, sine, vnoise } from "./noise.ts";
import { REGION } from "./relief.ts";

/** And tiles along a side of a square. */
export const GRID = 256;
export const CELL = REGION / GRID;
/** Squares drained before a river shows. */
const RIVER_FROM = 70;
/** Before the line is rounded. */
const POINTS = 6;
/** Tiles (`rivers.ts`). */
export const JOIN_ROOM = 2 * HALF_MOST + CLEAR + 2;
/**
 * How a link's bends and meanders are drawn, as shares of their own, each time it comes too near
 * another river and is drawn again: smaller, then bent the other way, then smaller again, and with
 * no bend only at the last, where nothing else keeps it clear (its meanders never less than
 * `MEANDER_LEAST`).
 */
const SCALES = [1, 0.45, -0.8, -0.4, 0.25, -0.25, 0] as const;
/** The least share of its meanders a link keeps, however small its bends: none runs straight for long. */
const MEANDER_LEAST = 0.25;
const TRIES = SCALES.length - 1;
/** Tiles either side of its middle: a brook about 2 tiles across. */
const BROOK_HALF = 1.4;
/** As a share of the link. */
const BROOK_WADE = 0.45;
/** Tiles. */
const MOUTH_MOST = 1600;

/** By number. */
export interface Grid {
  readonly seed: number;
  /** The level the flood came to at each square, the square its water runs to (-1 at sea), how many squares drain through it, and its lake (-1 for none). */
  readonly filled: Float64Array;
  readonly down: Int32Array;
  readonly drained: Float64Array;
  readonly lakeOf: Int32Array;
  readonly height: Float64Array;
  /** Or on the grid's edge. */
  sea(i: number): boolean;
  /** As the land has it. */
  still(x: number, y: number): boolean;
}

/** `first` up to but not `end`, and how it begins. */
export interface Reach {
  readonly first: number;
  readonly end: number;
  /** As a brook (not where two meet, or where a lake spills out). */
  readonly source: boolean;
}

/** The rivers' points, all of them, reach after reach: where each is, the water's level, the half width, and whether it is shallow. */
export interface Points {
  x: number[];
  y: number[];
  level: number[];
  half: number[];
  shallow: number[];
  on: number[];
}

/**
 * A point of a line being drawn: where it is, the water's level, the half width, whether it is
 * shallow, and the number of the link between two squares it was drawn from (a share between two
 * once rounded).
 */
export type Pt = number[];

/**
 * How far each point of a line may be set aside across it without folding the inside of a turn: a
 * little under half the radius of the circle through it and the points beside it, the least of it
 * and the two either side; as far as wanted at the ends and where the line runs straight.
 */
function turning(line: readonly Pt[]): Float64Array {
  const radius = new Float64Array(line.length).fill(Number.POSITIVE_INFINITY);
  for (let k = 1; k + 1 < line.length; k++) radius[k] = roundBy(line[k - 1] ?? [], line[k] ?? [], line[k + 1] ?? []);
  const room = new Float64Array(line.length);
  for (let k = 0; k < line.length; k++) {
    let least = Number.POSITIVE_INFINITY;
    for (let j = Math.max(0, k - 2); j <= Math.min(line.length - 1, k + 2); j++)
      least = Math.min(least, radius[j] ?? 0);
    room[k] = least * 0.45;
  }
  return room;
}

/**
 * A line with a point put between each two that are further apart than a fifth of the wavelength
 * its meanders will have there (`Drawing`'s `#meander`, by its half width), each part of the way: so
 * that the meanders laid along it are drawn as curves and not as a few straight stretches with
 * corners, where a narrow river's meanders are short.
 */
function finer(line: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k + 1 < line.length; k++) {
    const [a, b] = [line[k] ?? [], line[k + 1] ?? []];
    const most = (70 + (a[3] ?? 2) * 8) / 5;
    const parts = Math.max(1, Math.ceil(apart((b[0] ?? 0) - (a[0] ?? 0), (b[1] ?? 0) - (a[1] ?? 0)) / most));
    for (let n = 0; n < parts; n++) out.push(a.map((v, i) => v + ((b[i] ?? 0) - v) * (n / parts)));
  }
  const last = line.at(-1);
  if (last !== undefined) out.push([...last]);
  return out;
}

/**
 * What the drawings of one region's rivers keep from one to the next, by the square each reach
 * starts from: each reach's links' bends and meanders (as shares of their own), the drawing in which
 * they last changed, and its line as last drawn (in that drawing, and whether it came too near
 * nothing). A reach whose bends are unchanged and that came too near nothing is drawn as before, unless
 * a reach near it has changed since.
 */
export interface Drawn {
  readonly scales: Map<number, Uint8Array>;
  readonly changed: Map<number, number>;
  readonly lines: Map<number, { readonly line: readonly Pt[]; readonly at: number; readonly clear: boolean }>;
}

/** Two lines meet where one's end is the other's start. */
export const placeKey = (x: number, y: number): string => `${x},${y}`;

/**
 * One drawing of a region's rivers (`Rivers` draws them over again until none comes too near
 * another), the `at`th: each reach in turn, its bends where it came too near smaller each time it is
 * drawn again in this drawing (`Drawn.scales`, kept for the next), and where it still comes too near a
 * reach already drawn, that reach's bends there smaller in the next.
 */
export class Drawing {
  /** `first` up to but not `end` in `points`. */
  readonly reaches: Reach[] = [];
  readonly points: Points = { x: [], y: [], level: [], half: [], shallow: [], on: [] };
  /** In the next. */
  blamed = 0;
  readonly #g: Grid;
  readonly #drawn: Drawn;
  readonly #at: number;
  /** The reach each kept point is of, and the link it was drawn from; the square each reach starts from; and the reaches drawn so far, to find those near another. */
  readonly #reachOf: number[] = [];
  readonly #linkOf: number[] = [];
  readonly #startOf: number[] = [];
  readonly #strung: Strung;
  readonly #kept: Kept;
  /** Once found. */
  readonly #deeps = new Map<number, number>();
  /** How many squares that carry a river run into each square. */
  readonly #kids = new Uint8Array(GRID * GRID);
  readonly #mouths = new Map<number, readonly [number, number]>();

  constructor(grid: Grid, drawn: Drawn, at: number) {
    this.#g = grid;
    this.#drawn = drawn;
    this.#at = at;
    this.#strung = { x: this.points.x, y: this.points.y, half: this.points.half, link: this.#linkOf };
    this.#kept = new Kept(this.#strung);
    this.#trace();
  }

  #carries(i: number): boolean {
    return !this.#g.sea(i) && (this.#g.drained[i] ?? 0) >= RIVER_FROM;
  }

  /** A river's half width where it has gathered so many squares. */
  #halfOf(i: number): number {
    return Math.min(HALF_MOST, 1.5 + 0.32 * Math.sqrt(this.#g.drained[i] ?? 0));
  }

  /** Where a river comes to a square, or leaves it: its point (`#node`), but in a lake's or the sea's square, its mouth (`#mouth`). */
  #pointOf(i: number): readonly [number, number] {
    return (this.#g.lakeOf[i] ?? -1) >= 0 || this.#g.sea(i) ? this.#mouth(i) : this.#node(i);
  }

  /** Its middle, set a little aside. */
  #node(i: number): readonly [number, number] {
    const [x, y] = [i % GRID, Math.floor(i / GRID)];
    return [
      (x + 0.5 + (hash(x, y, this.#g.seed + 21) - 0.5) * 0.7) * CELL,
      (y + 0.5 + (hash(x, y, this.#g.seed + 22) - 0.5) * 0.7) * CELL,
    ];
  }

  /**
   * Whether a square is where a lake spills out: a lake's square whose water runs on out of it, and
   * does not come back into the same lake before it reaches another or the sea. Water that leaves a
   * lake only to come back into it (round a square the flood reached across a corner) is no river.
   */
  #outflow(i: number): boolean {
    const g = this.#g;
    const n = g.lakeOf[i] ?? -1;
    const to = g.down[i] ?? -1;
    if (n < 0 || to < 0 || g.lakeOf[to] === n) return false;
    for (let at = to; at >= 0 && !g.sea(at); at = g.down[at] ?? -1) {
      const lake = g.lakeOf[at] ?? -1;
      if (lake >= 0) return lake !== n;
    }
    return true;
  }

  /**
   * Every reach: from a river's source, from where two meet, or from where a lake spills out, down
   * to where it meets another, comes into a lake, or reaches the sea. Under a lake there is none.
   */
  #trace(): void {
    const kids = this.#kids;
    for (let i = 0; i < GRID * GRID; i++) {
      const to = this.#g.down[i] ?? -1;
      if (this.#carries(i) && to >= 0) kids[to] = (kids[to] ?? 0) + 1;
    }
    for (let i = 0; i < GRID * GRID; i++) {
      if (!this.#begins(i, kids)) continue;
      const chain = this.#chainFrom(i, kids);
      if (chain.length > 1) this.#lay(chain);
    }
  }

  /** A square no river runs into, and no lake's. */
  #source(i: number): boolean {
    return (this.#g.lakeOf[i] ?? -1) < 0 && this.#kids[i] === 0;
  }

  /** It carries a river, and is a river's source, where two meet, or where a lake spills out. */
  #begins(i: number, kids: Uint8Array): boolean {
    if (!this.#carries(i)) return false;
    return (this.#g.lakeOf[i] ?? -1) >= 0 ? this.#outflow(i) : kids[i] !== 1;
  }

  /** The squares of a reach from where it begins down to where it meets another, comes into a lake, or reaches the sea. */
  #chainFrom(start: number, kids: Uint8Array): number[] {
    const chain = [start];
    for (let at = start; ;) {
      const to = this.#g.down[at] ?? -1;
      if (to < 0) break;
      chain.push(to);
      if (!this.#carries(to) || (kids[to] ?? 0) >= 2 || (this.#g.lakeOf[to] ?? -1) >= 0) break;
      at = to;
    }
    return chain;
  }

  /**
   * The points of the line from square `a` to square `b` (from the one's point to the other's,
   * `#pointOf`), but for `b`'s own, the `link`th of its reach: where each is, the water's level, the
   * half width, whether it is shallow, and the link. Its bend is `scale` of its own (the other way
   * where less than 0). The first link from a river's source (`brook`) starts as a brook,
   * `BROOK_HALF` tiles either side of its middle and shallow enough to wade, and widens along the
   * link to the river's width at `b`, slowly at first.
   */
  #link(a: number, b: number, link: number, scale: number, arrives: boolean, brook: boolean): Pt[] {
    const [ax, ay] = this.#pointOf(a);
    const [bx, by] = this.#pointOf(b);
    const long = apart(bx - ax, by - ay) || 1;
    const [nx, ny] = [-(by - ay) / long, (bx - ax) / long];
    const shallow = this.#halfOf(a) < 7 && hashU(a, 3, this.#g.seed + 23) % 100 < 30;
    const [fa, fb] = [this.#g.filled[a] ?? 0, this.#g.filled[b] ?? 0];
    const [ha, hb] = [brook ? BROOK_HALF : this.#halfOf(a), this.#halfOf(this.#g.sea(b) ? a : b)];
    const wander = (t: number): number =>
      vnoise(t * 2 + 0.37, a, this.#g.seed + 24) * 2 - 1 + (vnoise(t * 6, a, this.#g.seed + 25) * 2 - 1) * 0.35;
    // Each stretch bends one way or the other by at least a tenth of its length (and 26 tiles, but never more than a third of it), and wanders besides, so that none runs straight.
    const side = hash(a, 5, this.#g.seed + 28) < 0.5 ? -1 : 1;
    return Array.from({ length: POINTS }, (_, p) => {
      const t = p / POINTS;
      const bend = side * Math.min(long / 3, Math.max(26, long * (0.11 + 0.12 * Math.abs(wander(t)))));
      // Coming to a join, a link comes in along the line between the squares' points, so that two coming to it never cross there.
      const lift = arrives ? 16 * t * t * (1 - t) * (1 - t) : 4 * t * (1 - t);
      const aside = lift * (bend + 12 * (vnoise(t * 9, a, this.#g.seed + 27) * 2 - 1)) * scale;
      const wade = (brook && t < BROOK_WADE) || (shallow && t > 0.25 && t < 0.75) ? 1 : 0;
      return [
        ax + (bx - ax) * t + nx * aside,
        ay + (by - ay) * t + ny * aside,
        fa + (fb - fa) * t,
        // A brook stays narrow at first and widens more and more quickly.
        ha + (hb - ha) * (brook ? t * t : t),
        wade,
        link,
      ];
    });
  }

  /** A reach's line from its squares, its links' bends and meanders by their places in `SCALES`: bending, wandering, rounded and meandering, from its first square's point to its last's. */
  #line(chain: readonly number[], places: Uint8Array): Pt[] {
    const scale = Float64Array.from(places, (n) => SCALES[n] ?? 1);
    const line: Pt[] = [];
    const last = chain.at(-1) ?? 0;
    const joins = (this.#g.lakeOf[last] ?? -1) < 0 && !this.#g.sea(last);
    const source = this.#source(chain[0] ?? 0);
    for (let k = 0; k + 1 < chain.length; k++) {
      const arrives = joins && k + 2 === chain.length;
      line.push(...this.#link(chain[k] ?? 0, chain[k + 1] ?? 0, k, scale[k] ?? 0, arrives, source && k === 0));
    }
    const [lx, ly] = this.#pointOf(last);
    const half = this.#halfOf(this.#g.sea(last) ? (chain.at(-2) ?? last) : last);
    line.push([lx, ly, this.#g.filled[last] ?? 0, half, 0, chain.length - 2]);
    return this.#meander(rounded(rounded(line)), chain[0] ?? 0, scale);
  }

  /**
   * A lake's or the sea's square's mouth, where every river that comes into the square comes to its
   * water and every river that leaves it starts: its point where the lake's or the sea's own water
   * stands there; else the first place in that water going on from its point toward the lake's
   * deepest square (whose water stands), or out to the lowest of the squares round it at sea, and a
   * little beyond. It is the square's alone, so that reaches coming to it and going from it meet at
   * one place; and as a link's end it bends with the link, so that a reach drawn again with smaller
   * bends draws its way into the water anew.
   */
  #mouth(i: number): readonly [number, number] {
    const had = this.#mouths.get(i);
    if (had !== undefined) return had;
    const g = this.#g;
    const [ex, ey] = this.#node(i);
    const lake = g.lakeOf[i] ?? -1;
    let mouth: readonly [number, number] = [ex, ey];
    if (!g.still(Math.round(ex), Math.round(ey))) {
      const toward = lake >= 0 ? this.#deepest(lake) : this.#lowestBeside(i);
      const [tx, ty] = [((toward % GRID) + 0.5) * CELL - ex, (Math.floor(toward / GRID) + 0.5) * CELL - ey];
      const long = apart(tx, ty) || 1;
      const [ux, uy] = [tx / long, ty / long];
      for (let d = 1; d <= MOUTH_MOST; d++)
        if (g.still(Math.round(ex + ux * d), Math.round(ey + uy * d))) {
          mouth = [ex + ux * (d + 3), ey + uy * (d + 3)];
          break;
        }
    }
    this.#mouths.set(i, mouth);
    return mouth;
  }

  /** Or the square itself where none is lower. */
  #lowestBeside(i: number): number {
    const g = this.#g;
    const [x, y] = [i % GRID, Math.floor(i / GRID)];
    let lowest = i;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) continue;
        if ((g.height[ny * GRID + nx] ?? 0) < (g.height[lowest] ?? 0)) lowest = ny * GRID + nx;
      }
    return lowest;
  }

  /** Where its water stands well over the land. */
  #deepest(lake: number): number {
    const had = this.#deeps.get(lake);
    if (had !== undefined) return had;
    const g = this.#g;
    let deepest = -1;
    let most = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < GRID * GRID; i++) {
      const depth = (g.filled[i] ?? 0) - (g.height[i] ?? 0);
      if (g.lakeOf[i] === lake && depth > most) [deepest, most] = [i, depth];
    }
    this.#deeps.set(lake, deepest);
    return deepest;
  }

  /**
   * One reach: its line drawn, and drawn again with its bends smaller wherever it came too near
   * another river or itself (`#tooNear`), straight between its squares' points at the last; then kept.
   * Where it still comes too near a reach already drawn, that reach's bends there are made smaller
   * for the next drawing.
   */
  #lay(chain: readonly number[]): void {
    const start = chain[0] ?? 0;
    const { scales, changed, lines } = this.#drawn;
    const before = lines.get(start);
    if (
      before !== undefined &&
      before.clear &&
      (changed.get(start) ?? -1) < before.at &&
      this.#quiet(before.line, before.at)
    ) {
      this.#keep(before.line, start);
      return;
    }
    const places = scales.get(start) ?? new Uint8Array(chain.length - 1);
    scales.set(start, places);
    let line = this.#line(chain, places);
    let clear = false;
    for (let tries = 0; ; tries++) {
      // Only the last time does a reach already drawn take the blame.
      const near = this.#tooNear(line, tries === TRIES);
      clear = near.size === 0;
      if (clear || tries === TRIES) break;
      for (const k of near) places[k] = Math.min(TRIES, (places[k] ?? 0) + 1);
      changed.set(start, this.#at);
      line = this.#line(chain, places);
    }
    lines.set(start, { line, at: this.#at, clear });
    this.#keep(line, start);
  }

  /** Whether no reach drawn so far that is near a line has changed since the drawing it was last drawn in. */
  #quiet(line: readonly Pt[], at: number): boolean {
    const strung: Strung = {
      x: line.map((p) => p[0] ?? 0),
      y: line.map((p) => p[1] ?? 0),
      half: line.map((p) => p[3] ?? 0),
      link: line.map((p) => Math.round(p[5] ?? 0)),
    };
    for (const reach of reachesNear(this.#kept, strung, line.length))
      if ((this.#drawn.changed.get(this.#startOf[reach] ?? -1) ?? -1) >= at) return false;
    return true;
  }

  /** Its points, and its stretches sorted into the squares they pass near. */
  #keep(line: readonly Pt[], start: number): void {
    const pts = this.points;
    const first = pts.x.length;
    const reach = this.reaches.length;
    line.forEach((p, k) => {
      pts.x.push(p[0] ?? 0);
      pts.y.push(p[1] ?? 0);
      pts.level.push(p[2] ?? 0);
      pts.half.push(p[3] ?? 0);
      pts.shallow.push((p[4] ?? 0) >= 0.5 ? 1 : 0);
      pts.on.push(k + 1 < line.length ? 1 : 0);
      this.#reachOf.push(reach);
      this.#linkOf.push(Math.round(p[5] ?? 0));
    });
    this.reaches.push({ first, end: pts.x.length, source: this.#source(start) });
    this.#startOf.push(start);
    this.#kept.add(reach, first, pts.x.length);
  }

  /**
   * The links of a line, by number, that come too near a river already drawn, or the line itself
   * (`tooNear`): two reaches that join may touch as they come to the join, but never cross. With
   * `blame`, a reach already drawn that it comes too near has its links there drawn with smaller bends
   * next time.
   */
  #tooNear(line: readonly Pt[], blame: boolean): Set<number> {
    const near = new Set<number>();
    const meet = new Set([
      placeKey(line[0]?.[0] ?? 0, line[0]?.[1] ?? 0),
      placeKey(line.at(-1)?.[0] ?? 0, line.at(-1)?.[1] ?? 0),
    ]);
    const strung: Strung = {
      x: line.map((p) => p[0] ?? 0),
      y: line.map((p) => p[1] ?? 0),
      half: line.map((p) => p[3] ?? 0),
      link: line.map((p) => Math.round(p[5] ?? 0)),
    };
    const meets = new Map<number, boolean>();
    const found = tooNear(strung, line.length, this.#kept, this.#strung, (k) => {
      const reach = this.#reachOf[k] ?? 0;
      let does = meets.get(reach);
      if (does === undefined) meets.set(reach, (does = this.#meeting(reach, meet)));
      return does;
    });
    const clash = (m: number, k: number): void => {
      near.add(strung.link[m] ?? 0);
      if (blame && k >= 0) this.#blame(k);
    };
    for (const m of found.own) clash(m, -1);
    // Two reaches that join may touch as they come to it, but never cross.
    for (const [m, k, touches] of found.kept) if (!touches) clash(m, k);
    return near;
  }

  /** Drawn with its bends at the next of `SCALES` in the next drawing. */
  #blame(k: number): void {
    const start = this.#startOf[this.#reachOf[k] ?? 0] ?? -1;
    const places = this.#drawn.scales.get(start);
    const link = this.#linkOf[k] ?? 0;
    if (places === undefined || (places[link] ?? 0) >= TRIES) return;
    places[link] = (places[link] ?? 0) + 1;
    this.#drawn.changed.set(start, this.#at);
    this.blamed++;
  }

  /** An end of the one is an end of the other (`meet`). */
  #meeting(reach: number, meet: ReadonlySet<string>): boolean {
    const p = this.points;
    const r = this.reaches[reach];
    return r !== undefined && [r.first, r.end - 1].some((k) => meet.has(placeKey(p.x[k] ?? 0, p.y[k] ?? 0)));
  }

  /**
   * A reach's line with meanders laid along it: each point set aside, across the line, by noise
   * along its length, as far as a few widths of the river and at a wavelength of some tens of widths
   * (`scale` of that, by the link it was drawn from), fading to nothing within a short way of either
   * end so that the reach still meets the others; and never further than a little under half the
   * radius the line turns by there, so that the inside of a turn is never folded over.
   */
  #meander(rough: Pt[], key: number, scale: Float64Array): Pt[] {
    const line = finer(rough);
    const along = [0];
    for (let k = 1; k < line.length; k++)
      along.push(
        (along[k - 1] ?? 0) +
          apart((line[k]?.[0] ?? 0) - (line[k - 1]?.[0] ?? 0), (line[k]?.[1] ?? 0) - (line[k - 1]?.[1] ?? 0)),
      );
    const total = along.at(-1) ?? 0;
    const room = turning(line);
    return line.map((p, k) => {
      const [before, after] = [line[Math.max(0, k - 1)] ?? p, line[Math.min(line.length - 1, k + 1)] ?? p];
      const [tx, ty] = [(after[0] ?? 0) - (before[0] ?? 0), (after[1] ?? 0) - (before[1] ?? 0)];
      const long = apart(tx, ty) || 1;
      const half = p[3] ?? 2;
      const s = along[k] ?? 0;
      const ends = Math.min(1, s / 60, (total - s) / 60);
      // Eased, so that the line comes to its ends along itself.
      const fade = ends * ends * (3 - 2 * ends) * Math.max(MEANDER_LEAST, Math.abs(scale[Math.round(p[5] ?? 0)] ?? 0));
      const wave = (s / (70 + half * 8)) * Math.PI * 2 + vnoise(s / 300, key, this.#g.seed + 29) * 5;
      const most = Math.min(room[k] ?? 0, fade * (5 + half * 1.6));
      const aside = most * (0.6 + 0.4 * vnoise(s / 200, key, this.#g.seed + 30)) * sine(wave);
      const moved = p.slice();
      moved[0] = (p[0] ?? 0) - (ty / long) * aside;
      moved[1] = (p[1] ?? 0) + (tx / long) * aside;
      return moved;
    });
  }
}
