/**
 * The country's ground a row of pixels at a time (`Pixels.row`), from the tiles of its patch
 * (`patch.ts`) and the shapes they are drawn in (`shapes.ts`): each ground's floor (`floors.ts`), lit
 * by the slope under it and stepped by its banks; at the water's edge a muddy, pebbly bank; deep water
 * darker; a hillside's turf and rock; a cliff, and its shadow and scree below it (`cliff.ts`); a ford's
 * stepping stones and a bridge's planks (`crossings.ts`); a town's square's setts; a home parcel's gate
 * posts and a site's boundary stones. Ported from Outworks' ground shader (`ground.glsl.ts` at
 * `eff89a0`) and redrawn in the Works' hand. As in the Works, nothing keeps to the grid: every edge
 * wanders (`wander.ts`), and every ground meets the next where most of the tiles round the point it
 * wanders to hold it (`Shapes.pick`), but a bridge's, whose edges are straight.
 */

import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";
import { HEIGHT_FLOOR, HEIGHT_UNIT } from "@sequoia-leaf/land";

import { cliff, underCliff } from "./cliff.ts";
import { ford, planks } from "./crossings.ts";
import { bare, clay, edge, grass, hill, marsh, road, sand, setts, shallows, stone, tops, woods } from "./floors.ts";
import { at, G, M, P } from "./looks.ts";
import { LEVEL, type Patch, SITE } from "./patch.ts";
import { Shapes } from "./shapes.ts";
import { Wander } from "./wander.ts";

/** The heights (`MORE.height` units) at which the land's cover turns high and turns to the tops (`coverOf` in the land's `cover.ts`). */
const HIGH_AT = (0.42 - HEIGHT_FLOOR) / HEIGHT_UNIT;
const TOPS_AT = (0.7 - HEIGHT_FLOOR) / HEIGHT_UNIT;
/** How steep (height units a tile) adds to a hillside's rock, beside its height. */
const STEEP_ROCK = 0.05;

export class Pixels {
  readonly #p: Patch;
  readonly #s: Shapes;
  readonly #wander = new Wander();
  /** Where the pixel being painted wanders to. */
  readonly #j = { x: 0, y: 0 };

  constructor(patch: Patch) {
    this.#p = patch;
    this.#s = new Shapes(patch);
  }

  #look(x: number, y: number): number {
    return this.#s.floor[this.#s.pick(x, y)] ?? 0;
  }

  #wet(x: number, y: number): boolean {
    return ((this.#p.wet[this.#s.pick(x, y)] ?? 0) & 1) === 1;
  }

  /** The patch's place of the tile a point is on, where all near it are drawn as it is (`Shapes.alike`); else -1. */
  #alike(x: number, y: number): number {
    const i = this.#p.at(Math.floor(x / 16), Math.floor(y / 16));
    return this.#s.alike[i] === 1 ? i : -1;
  }

  /** Whether all four points `r` (at most half a tile) out from a point are wet (`want`), or all are dry. */
  #ringed(x: number, y: number, r: number, want: boolean): boolean {
    const i = this.#alike(x, y);
    if (i >= 0) return (((this.#p.wet[i] ?? 0) & 1) === 1) === want;
    return (
      this.#wet(x - r, y) === want &&
      this.#wet(x + r, y) === want &&
      this.#wet(x, y - r) === want &&
      this.#wet(x, y + r) === want
    );
  }

  /** Whether the four points `r` pixels (at most half a tile) out from a point are all of one ground. */
  #same(x: number, y: number, look: number, r: number): boolean {
    const i = this.#alike(x, y);
    if (i >= 0) return this.#s.floor[i] === look;
    return (
      this.#look(x - r, y) === look &&
      this.#look(x + r, y) === look &&
      this.#look(x, y - r) === look &&
      this.#look(x, y + r) === look
    );
  }

  #level(x: number, y: number): number {
    return Math.floor(this.#s.field(this.#p.height, x, y) / LEVEL);
  }

  /**
   * How lit the ground is by its slope (`Patch.slope`, read between tile middles), in steps of a
   * ramp: ground that faces the upper left is lit. The slope is read across two tiles, so the light is
   * smooth, and the ground's small rise and fall goes unlit, so that only hills and banks are seen to
   * be lit.
   */
  #lit(slope: number): number {
    const l = slope * 0.15;
    const v = l > 0.45 ? (l - 0.45) * 1.4 : l < -0.45 ? (l + 0.45) * 1.4 : 0;
    return v < -1.6 ? -1.6 : v > 1.6 ? 1.6 : v;
  }

  /** A bank where the ground steps a height: +1 on the lit edge at its top, below 0 on its face and sides. */
  #bank(jx: number, jy: number): number {
    if (this.#p.calm[this.#p.at(Math.floor((jx - 1) / 16 - 0.5), Math.floor((jy - 3) / 16 - 0.5))] === 1) return 0;
    const lv = this.#level(jx, jy);
    if (lv > this.#level(jx, jy + 1)) return 1;
    if (this.#level(jx, jy - 3) > lv) return -1.4;
    if (this.#level(jx, jy - 1) < lv || lv > this.#level(jx + 1, jy) || lv > this.#level(jx - 1, jy)) return -0.7;
    return 0;
  }

  /** A row of `w` pixels of the country from (`x0`, `y`), packed, into `out` from `k`. */
  row(out: Uint32Array, k: number, x0: number, y: number, w: number): void {
    this.#wander.begin(y, x0, w);
    const j = this.#j;
    for (let col = 0; col < w; col++) {
      this.#wander.at(x0 + col, j);
      out[k + col] = this.#pixel(x0 + col, y, j.x, j.y);
    }
  }

  /** The pixel at (`x`, `y`), its edge wandered to (`jx`, `jy`). */
  #pixel(x: number, y: number, jx: number, jy: number): number {
    const p = this.#p;
    const tp = p.at(x >> 4, y >> 4);
    let tj = this.#s.pick(jx, jy);
    // A bridge's edges are straight: where the tile itself or the one the wandering lands on is a bridge's, the tile itself is drawn.
    if (this.#bridge(tp) || this.#bridge(tj)) tj = tp;
    const look = this.#s.floor[tj] ?? 0;
    let c: number;
    if (look === G.water) c = this.#water(x, y, jx, jy, tj);
    else if (look === G.shallows) c = shallows(x, y);
    else if (look === G.face) c = cliff(p, this.#s, x, y, jx, jy, tj);
    else c = this.#land(look, x, y, jx, jy, tj, tp);
    const marks = p.site[tp] ?? 0;
    return marks !== 0 && look !== G.water ? this.#marks(marks, x, y, c) : c;
  }

  #bridge(i: number): boolean {
    return this.#p.look[i] === G.road && ((this.#p.kind[i] ?? 0) & M.bridge) !== 0;
  }

  /** Water: paler at its edge, darker where it is deep, in soft bands; flecks of light on it. */
  #water(x: number, y: number, jx: number, jy: number, tj: number): number {
    // Within eight pixels of the land the water is paler, within three palest; the wider ring is asked first, as most water is past it.
    const open = ((this.#p.wet[tj] ?? 0) & 4) !== 0 || this.#ringed(jx, jy, 8, true);
    if (!open && !this.#ringed(jx, jy, 3, true)) return at(P.water, 2);
    const depth = this.#s.field(this.#p.depth, jx, jy);
    if (!open || depth < 1.2) return at(P.water, 1);
    if ((y & 3) === 0 && hash(x >> 2, y, 52) > 0.86) return at(P.water, 1);
    return at(P.water, depth < 2.6 ? 1 : 0);
  }

  /** Land: its floor by its ground, lit by its slope and stepped by its banks; at the water's edge a muddy, pebbly bank; below a cliff its shadow and scree. */
  #land(look: number, x: number, y: number, jx: number, jy: number, tj: number, tp: number): number {
    const kind = this.#p.kind[tj] ?? 0;
    // A tile of other ground drawn as the road round it (`Shapes.floor`) keeps its own kind byte, whose bits mean other things: no crossing.
    const crossing = this.#p.look[tj] === G.road ? kind : 0;
    if (look === G.road && (crossing & M.bridge) !== 0) return planks(this.#p, x, y, tp);
    if (look === G.road && (crossing & M.ford) !== 0) return ford(this.#p, this.#s, x, y, jx, jy);
    const shore = look === G.marsh || look === G.sand ? null : this.#shore(x, y, jx, jy, tj);
    if (shore !== null) return shore;
    this.#s.here(jx, jy);
    let shade = this.#lit(this.#s.read(this.#p.slope)) + this.#bank(jx, jy);
    const near = this.#s.read(this.#s.face);
    const under = near < 0.06 ? 0 : underCliff(this.#s, near, jx, jy);
    if (under > 0) {
      shade -= 1.5 * under;
      if (hash(x >> 1, y >> 1, 54) > 1 - 0.16 * under) return at(P.stone, hash(x, y, 55) > 0.5 ? 2 : 1);
    }
    return this.#floor(look, x, y, jx, jy, kind, shade);
  }

  /** Land at the water's edge: a muddy, pebbly bank three pixels wide, then two of dark earth; null further from the water. */
  #shore(x: number, y: number, jx: number, jy: number, tj: number): number | null {
    // The wider ring is asked first, as most land near water is past it.
    if (((this.#p.wet[tj] ?? 0) & 2) === 0 || this.#ringed(jx, jy, 5, false)) return null;
    if (this.#ringed(jx, jy, 3, false)) return at(P.earth, 0);
    const peb = hash(x >> 1, y >> 1, 53);
    return peb > 0.9 ? at(P.stone, 2) : peb > 0.8 ? at(P.stone, 1) : at(P.earth, 2);
  }

  /** A ground's own floor (`floors.ts`), lit `shade` steps; the fields are read where `#land` set them (`Shapes.here`). */
  #floor(look: number, x: number, y: number, jx: number, jy: number, kind: number, shade: number): number {
    const s = this.#s;
    const top = look === G.grass || look === G.rock ? s.read(s.tops) : 0;
    if (top > 0.02 && top + edge(x, y) > 0.5) return tops(x, y, shade);
    if (look === G.grass) return this.#open(x, y, jx, jy, shade);
    if (look === G.trees) return woods(x, y, kind, s.read(s.deep), shade);
    if (look === G.marsh) return marsh(x, y, s.read(s.nearWater), shade);
    if (look === G.rock) return bare(x, y, shade);
    const rim = !this.#same(jx, jy, look, 1.5);
    if (look === G.stone) return stone(x, y, rim, shade);
    if (look === G.clay) return clay(x, y, jy, rim);
    if (look === G.sand) return sand(x, y, rim, !this.#beach(jx, jy - 10), shade);
    if (this.#onSquare(jx, jy)) return setts(x, y);
    return road(x, y, rim, !rim && !this.#same(jx, jy, look, 4), shade);
  }

  /** Open ground: grass, or on high ground a hillside, rock where it is steep or high and turf where it is not. */
  #open(x: number, y: number, jx: number, jy: number, shade: number): number {
    const s = this.#s;
    const tone = s.read(s.tone);
    const high = s.read(s.high);
    if (high < 0.02 || high + edge(x, y) < 0.5) return grass(x, y, tone, s.read(s.heath), shade);
    const height = (s.read(this.#p.height) - HIGH_AT) / (TOPS_AT - HIGH_AT);
    const rocky =
      high * (0.12 + height * 0.7 + s.read(s.steep) * STEEP_ROCK) + (vnoise(jx / 90, jy / 64, 62) - 0.5) * 0.45;
    return hill(x, y, rocky, tone, shade);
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
