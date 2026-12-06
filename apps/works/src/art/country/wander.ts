/**
 * How far each pixel's edge wanders, a row at a time (`Wander`): a short wobble, as the Works' own
 * edges have, and a slow meander over it, so that an edge a tile long never runs straight. Every
 * ground meets the next where the point a pixel wanders to lands (`Shapes.pick`). A row reads the
 * noise from its lattice points, each hashed once for the row, in the same order of sums as `vnoise`;
 * the meander is worked out at every fourth pixel of the country and drawn straight between, so a
 * pixel wanders the same whichever row of whichever box paints it.
 */

import { hash } from "@sequoia-leaf/kit/util.ts";

/** The wobble: pixels across a blotch of its noise, and how far it moves an edge at most (half either way). */
const WOBBLE = { size: 6, reach: 7, seeds: [21, 22] } as const;
/** The meander. */
const MEANDER = { size: 24, reach: 12, seeds: [23, 24] } as const;
type Noise = typeof WOBBLE | typeof MEANDER;

/** The meander is worked out every so many pixels along a row, and drawn straight between: it changes over a far longer way. */
const MEANDER_EVERY = 4;

/** One noise's lattice points along a row: for each column of the lattice, the point above the row and below it, for each of the two seeds. */
class Row {
  readonly #n: Noise;
  #points = new Float64Array(0);
  #x0 = 0;
  #sy = 0;
  constructor(n: Noise) {
    this.#n = n;
  }

  begin(y: number, x0: number, w: number): void {
    const { size, seeds } = this.#n;
    const ny = y / size;
    const yi = Math.floor(ny);
    const fy = ny - yi;
    this.#sy = fy * fy * (3 - 2 * fy);
    this.#x0 = Math.floor(x0 / size);
    const n = Math.floor((x0 + w - 1) / size) - this.#x0 + 2;
    if (this.#points.length < n * 4) this.#points = new Float64Array(n * 4);
    const P = this.#points;
    for (let i = 0; i < n; i++) {
      P[i * 4] = hash(this.#x0 + i, yi, seeds[0]);
      P[i * 4 + 1] = hash(this.#x0 + i, yi + 1, seeds[0]);
      P[i * 4 + 2] = hash(this.#x0 + i, yi, seeds[1]);
      P[i * 4 + 3] = hash(this.#x0 + i, yi + 1, seeds[1]);
    }
  }

  /** The noise of the first seed (`seed` 0) or the second (2) at `x` of the row, as `vnoise` gives it. */
  noise(x: number, seed: 0 | 2): number {
    const nx = x / this.#n.size;
    const xi = Math.floor(nx);
    const fx = nx - xi;
    return mix(this.#points, (xi - this.#x0) * 4 + seed, fx * fx * (3 - 2 * fx), this.#sy);
  }

  /** The noise of the two seeds at `x` of the row, moved into `out` by its reach. */
  add(x: number, out: { x: number; y: number }): void {
    out.x += (this.noise(x, 0) - 0.5) * this.#n.reach;
    out.y += (this.noise(x, 2) - 0.5) * this.#n.reach;
  }
}

/** Smooth noise between four lattice points kept at `i` (this row's and the next's, then the next column's two), as `vnoise` mixes them. */
function mix(P: Float64Array, i: number, sx: number, sy: number): number {
  const a = P[i] ?? 0;
  const c = P[i + 1] ?? 0;
  const b = P[i + 4] ?? 0;
  const d = P[i + 5] ?? 0;
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** The wander along a row of pixels: `begin` once for the row, then `at` for each pixel in turn. */
export class Wander {
  readonly #wobble = new Row(WOBBLE);
  readonly #meander = new Row(MEANDER);
  /** The meander at every `MEANDER_EVERY`th pixel of the row from `#from`, across and down by turns. */
  #samples = new Float64Array(0);
  #from = 0;
  #y = 0;

  begin(y: number, x0: number, w: number): void {
    this.#y = y;
    this.#wobble.begin(y, x0, w);
    this.#from = Math.floor(x0 / MEANDER_EVERY) * MEANDER_EVERY;
    const n = Math.floor((x0 + w - 1 - this.#from) / MEANDER_EVERY) + 2;
    this.#meander.begin(y, this.#from, (n - 1) * MEANDER_EVERY + 1);
    if (this.#samples.length < n * 2) this.#samples = new Float64Array(n * 2);
    for (let k = 0; k < n; k++) {
      this.#samples[k * 2] = this.#meander.noise(this.#from + k * MEANDER_EVERY, 0);
      this.#samples[k * 2 + 1] = this.#meander.noise(this.#from + k * MEANDER_EVERY, 2);
    }
  }

  /** Where the pixel at `x` of the row wanders to, into `out`. */
  at(x: number, out: { x: number; y: number }): void {
    out.x = x;
    out.y = this.#y;
    this.#wobble.add(x, out);
    const k = Math.floor((x - this.#from) / MEANDER_EVERY);
    const f = (x - this.#from - k * MEANDER_EVERY) / MEANDER_EVERY;
    const S = this.#samples;
    const mx0 = S[k * 2] ?? 0;
    const my0 = S[k * 2 + 1] ?? 0;
    out.x += (mx0 + ((S[k * 2 + 2] ?? 0) - mx0) * f - 0.5) * MEANDER.reach;
    out.y += (my0 + ((S[k * 2 + 3] ?? 0) - my0) * f - 0.5) * MEANDER.reach;
  }
}
