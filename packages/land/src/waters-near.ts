/**
 * Which stretches of river are near each square of the waters' grid (`waters.ts`): every stretch
 * filed in each square within `valley` tiles of it and its half width, so that a place asks only
 * its own square's list. The lists are made in two passes over the stretches into one run of whole
 * numbers (how many each square holds, then the lists themselves), each in the order of the
 * stretches; a square's list is given out as a view of that run, made when it is first asked for.
 * Split from `waters.ts` as it stood in Outworks, unchanged.
 */
import { CELL, GRID } from "./rivers.ts";

/** The points of the rivers a square's lists are made from: where each is, its half width, its water's level, and whether a stretch runs from it to the next. */
interface Stretches {
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly half: ArrayLike<number>;
  readonly level: ArrayLike<number>;
  readonly on: ArrayLike<number>;
}

export class NearLists {
  /** The next square's beginning is where it ends. */
  readonly #from = new Int32Array(GRID * GRID + 1);
  readonly #all: Int32Array;
  readonly #of: (Int32Array | undefined)[] = [];
  /** The squares, 1 each, within the valley's reach of a river whose water is below `low` at either end of a stretch. */
  readonly low = new Uint8Array(GRID * GRID);

  constructor(p: Stretches, valley: number, low: number) {
    const from = this.#from;
    const n = p.x.length;
    for (let k = 0; k < n; k++) if (p.on[k] === 1) file(p, k, valley, (sq) => (from[sq + 1] = (from[sq + 1] ?? 0) + 1));
    for (let sq = 0; sq < GRID * GRID; sq++) from[sq + 1] = (from[sq + 1] ?? 0) + (from[sq] ?? 0);
    const all = new Int32Array(from[GRID * GRID] ?? 0);
    const at = from.slice(0, GRID * GRID);
    for (let k = 0; k < n; k++)
      if (p.on[k] === 1)
        file(p, k, valley, (sq) => {
          const m = at[sq] ?? 0;
          all[m] = k;
          at[sq] = m + 1;
        });
    this.#all = all;
    for (let sq = 0; sq < GRID * GRID; sq++) this.low[sq] = this.#lowIn(p, sq, low) ? 1 : 0;
  }

  /** Whether a square's list holds a stretch whose water is below `low` at either end. */
  #lowIn(p: Stretches, sq: number, low: number): boolean {
    for (let m = this.#from[sq] ?? 0; m < (this.#from[sq + 1] ?? 0); m++) {
      const k = this.#all[m] ?? 0;
      if ((p.level[k] ?? 0) < low || (p.level[k + 1] ?? 0) < low) return true;
    }
    return false;
  }

  /** By the square's number; none where it holds none. */
  of(sq: number): Int32Array | undefined {
    const [from, to] = [this.#from[sq] ?? 0, this.#from[sq + 1] ?? 0];
    if (from === to) return undefined;
    const had = this.#of[sq];
    if (had !== undefined) return had;
    const list = this.#all.subarray(from, to);
    this.#of[sq] = list;
    return list;
  }
}

/** Files stretch `k` in each square within `valley` of it and its half width (`into`, by the square's number), row by row. */
function file(p: Stretches, k: number, valley: number, into: (square: number) => void): void {
  const reach = valley + Math.max(p.half[k] ?? 0, p.half[k + 1] ?? 0);
  const [ax, ay, bx, by] = [p.x[k] ?? 0, p.y[k] ?? 0, p.x[k + 1] ?? 0, p.y[k + 1] ?? 0];
  const [i0, i1] = [
    Math.max(0, Math.floor((Math.min(ax, bx) - reach) / CELL)),
    Math.min(GRID - 1, Math.floor((Math.max(ax, bx) + reach) / CELL)),
  ];
  const [j0, j1] = [
    Math.max(0, Math.floor((Math.min(ay, by) - reach) / CELL)),
    Math.min(GRID - 1, Math.floor((Math.max(ay, by) + reach) / CELL)),
  ];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) into(j * GRID + i);
}
