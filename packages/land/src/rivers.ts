/**
 * How the rivers of a region are drawn, from the waters' grid (`waters.ts`): a square that gathers
 * the water of `RIVER_FROM` squares or more carries a river, wider the more it gathers. A river is
 * drawn through its squares, each square's point set a little aside, between them a line that bends
 * and wanders (the noise along it, never far), rounded twice, and meanders laid along it at a
 * wavelength fit for its width: so it bends, joins, widens, runs into its lakes and out of them, and
 * comes out at the sea. Along it the water's level falls or stays, never rising, and here and there
 * a narrow stretch is shallow enough to wade.
 *
 * As drawn, a river keeps clear of every other and of itself: its channel never comes within `CLEAR`
 * tiles of another's but where the two join, and there they meet without crossing. A reach drawn too
 * near is drawn again with smaller bends and meanders where it came near, and straight between its
 * squares' points at the last. About a join the water stands at the join's level, on the reaches
 * coming in and the one going on, so that no place there finds a higher river than the one above it.
 * Every mouth ends in water that is there, and every reach that leaves a lake leaves its water: a
 * reach comes into a lake's or the sea's square, or leaves a lake's, at the square's mouth, the first
 * place in the lake's or the sea's own water from the square's point (`Grid.still` says where).
 */
import { HALF_MOST, TOUCH } from "./clearance.ts";
import { Drawing, type Drawn, type Grid, JOIN_ROOM, placeKey, type Points, type Reach } from "./drawing.ts";
import { boxesApart, type Line, linesApart } from "./lines.ts";
import { apart } from "./noise.ts";

export { CELL, GRID, type Grid, type Points, type Reach } from "./drawing.ts";

/** How far from a join, in tiles, a reach coming to it is looked along for where it touches the others there. */
const ABOUT_MOST = 600;
/** The last is kept whatever it holds. */
const DRAWINGS = 5;

export class Rivers {
  /** `first` up to but not `end` in `points`. */
  readonly reaches: readonly Reach[];
  readonly points: Points;

  /** Draws the rivers over again, each drawing's reaches that another came too near drawn with smaller bends there, until none comes too near another; then the water about each join stands at one level. */
  constructor(grid: Grid) {
    const drawn: Drawn = { scales: new Map(), changed: new Map(), lines: new Map() };
    let drawing = new Drawing(grid, drawn, 0);
    for (let n = 1; n < DRAWINGS && drawing.blamed > 0; n++) drawing = new Drawing(grid, drawn, n);
    this.reaches = drawing.reaches;
    this.points = drawing.points;
    this.#levelAtJoins();
  }

  /**
   * About each join the water stands at one level: on each reach coming in, from where it comes
   * about the join on (`#about`), and on the reach going on, if one does (two rivers may come out at
   * the sea or into a lake at one place), up to where it leaves it. That level is the join's, or,
   * where the reach going on is so short that it lies about the next join as well, that join's. So no
   * place about a join, whichever reach is nearest it, finds the water higher than upstream.
   */
  #levelAtJoins(): void {
    const p = this.points;
    const keyAt = (k: number): string => placeKey(p.x[k] ?? 0, p.y[k] ?? 0);
    const starts = new Map(this.reaches.map((r) => [keyAt(r.first), r]));
    const coming = new Map<string, Reach[]>();
    for (const r of this.reaches) {
      const key = keyAt(r.end - 1);
      const list = coming.get(key);
      if (list === undefined) coming.set(key, [r]);
      else list.push(r);
    }
    /** But one. */
    const others = (key: string, but: Reach): Reach[] =>
      [starts.get(key), ...(coming.get(key) ?? [])].filter((r): r is Reach => r !== undefined && r !== but);
    const heads = new Map<Reach, number>();
    const tails = new Map<Reach, number>();
    const head = (r: Reach): number => {
      const had = heads.get(r) ?? this.#about(r, true, others(keyAt(r.first), r));
      heads.set(r, had);
      return had;
    };
    const tail = (r: Reach): number => {
      const had = tails.get(r) ?? this.#about(r, false, others(keyAt(r.end - 1), r));
      tails.set(r, had);
      return had;
    };
    const levels = new Map<string, number>();
    const levelAt = (key: string): number => {
      const had = levels.get(key);
      if (had !== undefined) return had;
      const on = starts.get(key);
      const comes = coming.get(key)?.[0];
      let level =
        on === undefined ? (comes === undefined ? 0 : (p.level[comes.end - 1] ?? 0)) : (p.level[on.first] ?? 0);
      if (on !== undefined && coming.has(keyAt(on.end - 1)) && head(on) >= tail(on))
        level = Math.min(level, levelAt(keyAt(on.end - 1)));
      levels.set(key, level);
      return level;
    };
    for (const [key, comes] of coming) {
      const on = starts.get(key);
      if (comes.length < 2 && on === undefined) continue;
      const level = levelAt(key);
      for (const r of comes) for (let k = tail(r); k < r.end; k++) p.level[k] = level;
      if (on !== undefined) for (let k = on.first; k <= head(on); k++) p.level[k] = level;
    }
  }

  /**
   * How far a reach lies about the join at its start (`atStart`) or its end: the last point from its
   * start, or the first to its end, that is within `JOIN_ROOM` of the join or from which its channel
   * touches one of `others`', the reaches that meet there.
   */
  #about(r: Reach, atStart: boolean, others: readonly Reach[]): number {
    const p = this.points;
    const join = atStart ? r.first : r.end - 1;
    const [jx, jy] = [p.x[join] ?? 0, p.y[join] ?? 0];
    const near = this.#nearJoin(others, jx, jy);
    // The furthest of its stretches from the join, within `ABOUT_MOST` of it, that touches another: it lies about the join up to there.
    const step = atStart ? 1 : -1;
    let k = join;
    for (let at = join; at + step >= r.first && at + step < r.end; at += step) {
      const next = at + step;
      const far = apart((p.x[next] ?? 0) - jx, (p.y[next] ?? 0) - jy);
      if (far >= ABOUT_MOST) break;
      if (far < JOIN_ROOM || this.#touches(at, next, near)) k = next;
    }
    return k;
  }

  /** The stretches of `others` that come within reach of a join at `jx`, `jy` as far out as a reach coming to it is looked along. */
  #nearJoin(others: readonly Reach[], jx: number, jy: number): number[] {
    const p = this.points;
    const reach = ABOUT_MOST + 4 * HALF_MOST;
    const near: number[] = [];
    for (const o of others)
      for (let n = o.first; n + 1 < o.end; n++)
        if (Math.abs((p.x[n] ?? 0) - jx) < reach && Math.abs((p.y[n] ?? 0) - jy) < reach) near.push(n);
    return near;
  }

  /** Whether the channel of the stretch between points `a` and `b` touches that of one of the stretches `near`. */
  #touches(a: number, b: number, near: readonly number[]): boolean {
    const p = this.points;
    const here: Line = [p.x[a] ?? 0, p.y[a] ?? 0, p.x[b] ?? 0, p.y[b] ?? 0];
    const half = Math.max(p.half[a] ?? 0, p.half[b] ?? 0);
    return near.some((n) => {
      const there: Line = [p.x[n] ?? 0, p.y[n] ?? 0, p.x[n + 1] ?? 0, p.y[n + 1] ?? 0];
      const room = half + Math.max(p.half[n] ?? 0, p.half[n + 1] ?? 0) + TOUCH + 1;
      return boxesApart(here, there) < room && linesApart(here, there) < room;
    });
  }
}
