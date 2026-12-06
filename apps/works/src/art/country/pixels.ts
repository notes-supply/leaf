/**
 * A pixel of the country's ground (`Pixels.at`), from the tiles of its patch (`patch.ts`): each
 * ground's floor (`floors.ts`), lit by the slope under it and stepped by its banks; at the water's
 * edge a muddy, pebbly bank; under a rock face its shadow and scree; deep water darker; a ford's
 * stepping stones, a bridge's planks, a town's square's setts; a home parcel's gate posts and a site's
 * boundary stones. Ported from Outworks' ground shader (`ground.glsl.ts` at `eff89a0`). As in the
 * Works, nothing keeps to the grid: every edge wanders a few pixels (`jx`, `jy`), but a bridge's.
 */

import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";

import { bare, clay, dither, grass, marsh, road, sand, setts, shallows, stone, woods } from "./floors.ts";
import { at, G, M, P } from "./looks.ts";
import { FACE_REACH, LEVEL, type Patch, SITE } from "./patch.ts";

/** How far a pixel's edge wanders, at most, either way: half of this. */
const WANDER = 7;

const tileOf = (v: number): number => Math.floor(v / 16);

/**
 * Smooth noise between four lattice points kept at `i` in `L` (this row's and the next's, by turns:
 * the point at `i`, the one below it, then the next column's two), as `vnoise` mixes them, in the
 * same order of sums, so that a row reads exactly the numbers `vnoise` would give.
 */
function lerp(L: Float64Array, i: number, sx: number, sy: number): number {
  const a = L[i] ?? 0;
  const c = L[i + 1] ?? 0;
  const b = L[i + 4] ?? 0;
  const d = L[i + 5] ?? 0;
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export class Pixels {
  readonly #p: Patch;
  /** The lattice points of the row being painted (`row`). */
  #lattice = new Float64Array(0);
  constructor(patch: Patch) {
    this.#p = patch;
  }

  /** The place in the patch of the tile a point (pixels of the country) is on. */
  #i(x: number, y: number): number {
    return this.#p.at(tileOf(x), tileOf(y));
  }

  #look(x: number, y: number): number {
    return this.#p.look[this.#i(x, y)] ?? 0;
  }

  #wet(x: number, y: number): boolean {
    return ((this.#p.wet[this.#i(x, y)] ?? 0) & 1) === 1;
  }

  /** Whether all four points `r` out from a point are wet (`want`), or all are dry. */
  #ringed(x: number, y: number, r: number, want: boolean): boolean {
    return (
      this.#wet(x - r, y) === want &&
      this.#wet(x + r, y) === want &&
      this.#wet(x, y - r) === want &&
      this.#wet(x, y + r) === want
    );
  }

  /** A field of the patch's tiles at a point, drawn straight between the middles of the tiles round it. */
  #between(field: ArrayLike<number>, x: number, y: number): number {
    const fx = x / 16 - 0.5;
    const fy = y / 16 - 0.5;
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    const wx = fx - tx;
    const wy = fy - ty;
    const i = this.#p.at(tx, ty);
    const w = this.#p.w;
    const a = field[i] ?? 0;
    const b = field[i + 1] ?? 0;
    const c = field[i + w] ?? 0;
    const d = field[i + w + 1] ?? 0;
    return (a + (b - a) * wx) * (1 - wy) + (c + (d - c) * wx) * wy;
  }

  #level(x: number, y: number): number {
    return Math.floor(this.#between(this.#p.height, x, y) / LEVEL);
  }

  /**
   * How lit the ground is at a pixel by its slope, in steps of a ramp: ground that faces the upper
   * left is lit. The slope is read across two tiles, so the light is smooth, and the ground's small
   * rise and fall goes unlit, so that only hills and banks are seen to be lit.
   */
  light(x: number, y: number): number {
    const l = this.#between(this.#p.slope, x, y) * 0.15;
    const v = Math.sign(l) * Math.max(0, Math.abs(l) - 0.45) * 1.4;
    return v < -1.6 ? -1.6 : v > 1.6 ? 1.6 : v;
  }

  /** A bank where the ground steps a height: +1 on the lit edge at its top, below 0 on its face and sides. */
  bank(jx: number, jy: number): number {
    if (this.#p.calm[this.#p.at(Math.floor((jx - 1) / 16 - 0.5), Math.floor((jy - 3) / 16 - 0.5))] === 1) return 0;
    const lv = this.#level(jx, jy);
    if (lv > this.#level(jx, jy + 1)) return 1;
    if (this.#level(jx, jy - 3) > lv) return -1.4;
    if (this.#level(jx, jy - 1) < lv || lv > this.#level(jx + 1, jy) || lv > this.#level(jx - 1, jy)) return -0.7;
    return 0;
  }

  /** The pixel at (`x`, `y`) in the country's pixels, packed. */
  at(x: number, y: number): number {
    const nx = x / 6;
    const ny = y / 6;
    return this.#pixel(x, y, x + (vnoise(nx, ny, 21) - 0.5) * WANDER, y + (vnoise(nx, ny, 22) - 0.5) * WANDER);
  }

  /**
   * A row of `w` pixels from (`x0`, `y`), into `out` from `k`: each as `at` has it, the noise its edge
   * wanders by read from the lattice points of the row, each hashed once for the row.
   */
  row(out: Uint32Array, k: number, x0: number, y: number, w: number): void {
    const ny = y / 6;
    const yi = Math.floor(ny);
    const fy = ny - yi;
    const sy = fy * fy * (3 - 2 * fy);
    const xi0 = Math.floor(x0 / 6);
    const n = Math.floor((x0 + w - 1) / 6) - xi0 + 2;
    if (this.#lattice.length < n * 4) this.#lattice = new Float64Array(n * 4);
    const L = this.#lattice;
    for (let i = 0; i < n; i++) {
      L[i * 4] = hash(xi0 + i, yi, 21);
      L[i * 4 + 1] = hash(xi0 + i, yi + 1, 21);
      L[i * 4 + 2] = hash(xi0 + i, yi, 22);
      L[i * 4 + 3] = hash(xi0 + i, yi + 1, 22);
    }
    for (let col = 0; col < w; col++) {
      const x = x0 + col;
      const nx = x / 6;
      const xi = Math.floor(nx);
      const fx = nx - xi;
      const sx = fx * fx * (3 - 2 * fx);
      const i = (xi - xi0) * 4;
      out[k + col] = this.#pixel(
        x,
        y,
        x + (lerp(L, i, sx, sy) - 0.5) * WANDER,
        y + (lerp(L, i + 2, sx, sy) - 0.5) * WANDER,
      );
    }
  }

  /** The pixel at (`x`, `y`), its edge wandered to (`jx`, `jy`). */
  #pixel(x: number, y: number, jx: number, jy: number): number {
    const p = this.#p;
    const tp = p.at(x >> 4, y >> 4);
    let tj = this.#i(jx, jy);
    // A bridge's edges are straight: where the tile itself or the one the wandering lands on is a bridge's, the tile itself is drawn.
    if (this.#bridge(tp) || this.#bridge(tj)) tj = tp;
    const look = p.look[tj] ?? 0;
    let c: number;
    if (look === G.water) c = this.#water(x, y, jx, jy, tj);
    else if (look === G.shallows) c = shallows(x, y);
    else if (look === G.face) c = this.#face(x, y, jx, jy, tj);
    else c = this.#land(look, x, y, jx, jy, tj, tp);
    const marks = p.site[tp] ?? 0;
    return marks !== 0 && look !== G.water ? this.#marks(marks, x, y, c) : c;
  }

  #bridge(i: number): boolean {
    return this.#p.look[i] === G.road && ((this.#p.kind[i] ?? 0) & M.bridge) !== 0;
  }

  /** Water: paler at its edge, darker where it is deep, in soft bands; flecks of light on it. */
  #water(x: number, y: number, jx: number, jy: number, tj: number): number {
    const all = ((this.#p.wet[tj] ?? 0) & 4) !== 0;
    if (!all && !this.#ringed(jx, jy, 3, true)) return at(P.water, 2);
    const depth = this.#between(this.#p.depth, jx, jy);
    if ((!all && !this.#ringed(jx, jy, 8, true)) || depth < 1.2) return at(P.water, 1);
    if ((y & 3) === 0 && hash(x >> 2, y, 52) > 0.86) return at(P.water, 1);
    return at(P.water, depth < 2.6 ? 1 : 0);
  }

  /** A rock face, seen from the front: its top lit, a lip of grass over it, strata and cracks down it, its foot dark. */
  #face(x: number, y: number, jx: number, jy: number, tj: number): number {
    const p = this.#p;
    const up = Math.min(FACE_REACH, Math.floor(jy - (p.top[tj] ?? 0)) + 1);
    const down = Math.min(FACE_REACH, Math.max(1, Math.ceil((p.foot[tj] ?? 0) - jy)));
    const edge = this.#faceEdge(x, up, down, p.lookOf(tileOf(jx), tileOf(jy - up - 1)));
    if (edge !== null) return edge;
    // Buttresses of rock down the face, each lit on its left and shaded on its right, of uneven widths, with a crack between some.
    const col = x + vnoise(x / 9, y / 14, 20) * 6;
    const width = 6 + Math.floor(hash(Math.floor(col / 9), 3, 21) * 5);
    const strip = col / width - Math.floor(col / width);
    if (strip > 0.9 && hash(Math.floor(col / width), 4, 22) > 0.4) return at(P.deep, 0);
    const along = up / (up + down);
    if (vnoise(x / 17, y / 3, 23) > 0.78 && along < 0.75) return at(P.stone, 2);
    const lit = strip < 0.25 ? 0.9 : strip > 0.7 ? -0.8 : 0;
    return at(P.stone, 1.6 + lit - along * 1.4 + dither(x, y));
  }

  /** A rock face's top and foot, `up` pixels below its top and `down` above its foot, under the ground `above` it: a lip of grass, a lit edge, its dark foot; null between. */
  #faceEdge(x: number, up: number, down: number, above: number): number | null {
    if (up <= 1 + Math.floor(hash(x, 1, 18) * 2) && (above === G.grass || above === G.trees))
      return at(P.green, hash(x, 2, 19) > 0.5 ? 1 : 2);
    if (up <= 3) return at(P.stone, up <= 2 ? 3 : 2);
    if (down <= 3) return down <= 1 ? at(P.deep, 0) : at(P.stone, 0);
    return null;
  }

  /** Land: its floor by its ground, lit by its slope and stepped by its banks; at the water's edge a muddy, pebbly bank; under a rock face its shadow and scree. */
  #land(look: number, x: number, y: number, jx: number, jy: number, tj: number, tp: number): number {
    const kind = this.#p.kind[tj] ?? 0;
    if (look === G.road && (kind & M.bridge) !== 0) return this.#planks(x, y, tp);
    if (look === G.road && (kind & M.ford) !== 0) return this.#ford(x, y);
    const shore = look === G.marsh || look === G.sand ? null : this.#shore(x, y, jx, jy, tj);
    if (shore !== null) return shore;
    let shade = this.light(x, y) + this.bank(jx, jy);
    if (this.#look(jx, jy - 3) === G.face || this.#look(jx, jy - 7) === G.face) {
      // Under a rock face: its shadow, and scree.
      shade -= 1.5;
      if (hash(x >> 1, y >> 1, 54) > 0.86) return at(P.stone, hash(x, y, 55) > 0.5 ? 2 : 1);
    }
    return this.#floor(look, x, y, jx, jy, kind, shade);
  }

  /** Land at the water's edge: a muddy, pebbly bank three pixels wide, then two of dark earth; null further from the water. */
  #shore(x: number, y: number, jx: number, jy: number, tj: number): number | null {
    if (((this.#p.wet[tj] ?? 0) & 2) === 0) return null;
    if (!this.#ringed(jx, jy, 3, false)) {
      const peb = hash(x >> 1, y >> 1, 53);
      return peb > 0.9 ? at(P.stone, 2) : peb > 0.8 ? at(P.stone, 1) : at(P.earth, 2);
    }
    return this.#ringed(jx, jy, 5, false) ? null : at(P.earth, 0);
  }

  /** A ground's own floor (`floors.ts`), lit `shade` steps. */
  #floor(look: number, x: number, y: number, jx: number, jy: number, kind: number, shade: number): number {
    if (look === G.grass) return grass(x, y, kind, shade);
    if (look === G.trees) return woods(x, y, kind, shade);
    if (look === G.marsh) return marsh(x, y, shade);
    if (look === G.rock) return bare(x, y, kind, shade);
    const rim = !this.#same(jx, jy, look);
    if (look === G.stone) return stone(x, y, rim, shade);
    if (look === G.clay) return clay(x, y, jy, rim);
    if (look === G.sand) return sand(x, y, rim, !this.#beach(jx, jy - 10), shade);
    return this.#onSquare(jx, jy) ? setts(x, y) : road(x, y, rim, shade);
  }

  /** Whether the four points 1.5 pixels out from a point are all of one ground. */
  #same(x: number, y: number, look: number): boolean {
    const r = 1.5;
    return (
      this.#look(x - r, y) === look &&
      this.#look(x + r, y) === look &&
      this.#look(x, y - r) === look &&
      this.#look(x, y + r) === look
    );
  }

  /** Whether a point is on the beach or the water beyond it. */
  #beach(x: number, y: number): boolean {
    const look = this.#look(x, y);
    return look === G.sand || look === G.water;
  }

  /** Whether a point is well within a town's square, by the shape the square is laid in (`squareLaid` in the land). */
  #onSquare(x: number, y: number): boolean {
    for (const t of this.#p.squares) {
      const [w, h] = t.square;
      const ax = Math.abs(x / 16 - t.x) / w;
      const ay = Math.abs(y / 16 - t.y) / h;
      if (Math.hypot(ax, ay) * 0.4 + Math.max(ax, ay) * 0.6 < 0.86) return true;
    }
    return false;
  }

  /** A plank bridge: boards laid across the way it runs, a rail along each side over the water. */
  #planks(x: number, y: number, tp: number): number {
    const across = this.#p.across[tp] === 1;
    const along = across ? x : y;
    const over = across ? y : x;
    const [sx, sy] = across ? [0, 2] : [2, 0];
    const deck = (lx: number, ly: number): boolean => {
      const look = this.#p.lookOf(tileOf(lx), tileOf(ly));
      return look === G.road || look === G.shallows;
    };
    if (!deck(x + sx, y + sy) || !deck(x - sx, y - sy)) return at(P.bark, (along & 7) < 2 ? 0 : 3);
    if ((along & 3) < 1) return at(P.bark, 1);
    return at(P.bark, hash(along >> 2, over >> 3, 27) > 0.85 ? 3 : 2);
  }

  /** A ford: shallows where a road wades them, its way kept by stepping stones close together, set a little unevenly, pale on top with a dark lip in the water below. */
  #ford(x: number, y: number): number {
    const cx = Math.floor(x / 5);
    const cy = Math.floor(y / 5);
    const ax = cx * 5 + 1.5 + hash(cx, cy, 29) * 2;
    const ay = cy * 5 + 1.5 + hash(cx, cy, 31) * 2;
    const dx = x + 0.5 - ax;
    const dy = y + 0.5 - ay;
    const r = 1.5 + hash(cx, cy, 32) * 0.7;
    const i = this.#p.at(tileOf(ax), tileOf(ay));
    const stoneHere = hash(cx, cy, 28) > 0.15 && this.#p.look[i] === G.road && ((this.#p.kind[i] ?? 0) & M.ford) !== 0;
    if (stoneHere && Math.hypot(dx, dy) < r) return at(P.stone, dy < 0 ? 3 : 2);
    if (stoneHere && Math.hypot(dx, dy - 1) < r) return at(P.stone, 0);
    return shallows(x, y);
  }

  /** A home parcel's gate (two posts of worn wood either side of the tile's middle) and a boundary stone (small and grey, a little off the tile's middle), over the pixel `c`. */
  #marks(marks: number, x: number, y: number, c: number): number {
    const gx = x & 15;
    const gy = y & 15;
    if ((marks & SITE.gate) !== 0 && (Math.abs(gx - 3.5) < 1.2 || Math.abs(gx - 12.5) < 1.2) && gy > 3 && gy < 12)
      return at(P.bark, gy < 5 ? 3 : 1);
    if ((marks & SITE.stone) !== 0) {
      const sx = gx - (7.5 + (hash(x >> 4, y >> 4, 31) - 0.5) * 3);
      const sy = gy - 9;
      const d = Math.hypot(sx, sy * 1.35);
      if (d < 2.4) return at(P.stone, sy < -0.5 ? 2 : 1);
      if (d < 3.2 && sy > -1.5) return P.ink;
    }
    return c;
  }
}
