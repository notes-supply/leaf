/**
 * A town's far map (`map-town`, a texel for every 16 tiles) as a map shows it far out: a picture a
 * pixel a texel in the map's colours (`looks.ts`), lit by its slopes; and, shown larger, a block of it at
 * a time made at a whole number of pixels a texel, unlit (a slope's bands of light and shade, shown
 * large, are a stair round every river), with the edge between two grounds dithered over a pixel or two
 * (an ordered checker), so a larger texel is never a soft blob nor a hard stair of squares. Nothing is
 * smoothed: every pixel is one texel's colour or its neighbour's.
 */
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { LIT, type MapShape, TEXEL } from "@sequoia-leaf/land";

import { texelColours } from "./looks.ts";

/** Texels along a side of a block made larger. */
export const MAP_BLOCK = 64;
/** Blocks kept made, of every size. */
const KEPT = 96;

/** The far map and how it lies: its texels, a byte each, and the tile at its corner. */
export interface TownMap {
  readonly texels: Uint8Array;
  readonly shape: MapShape;
}

/**
 * Whether the pixel at `x`, `y` of a texel `k` pixels a side takes its neighbour's colour at an edge
 * `d` pixels in (0 the outermost): half of the outermost pixels in a checker, a quarter of the next.
 */
function dithered(d: number, x: number, y: number, k: number): boolean {
  if (k < 4) return false;
  if (d === 0) return (x + y) % 2 === 0;
  return d === 1 && k >= 8 && x % 2 === 0 && y % 2 === 0;
}

export class TownPicture {
  readonly shape: MapShape;
  /** A pixel a texel, whole. */
  readonly picture: HTMLCanvasElement;
  readonly #px: Uint32Array;
  /** Each texel's colour with no light or shade: what a texel shown larger is, so a slope is not a stair of bands. */
  readonly #plain: Uint32Array;
  readonly #blocks = new Map<string, HTMLCanvasElement>();

  constructor(map: TownMap) {
    this.shape = map.shape;
    const colours = texelColours();
    const { side } = map.shape;
    this.#px = new Uint32Array(side * side);
    this.#plain = new Uint32Array(side * side);
    const unlit = ~(TEXEL.lights << TEXEL.lit);
    for (let k = 0; k < side * side; k++) {
      const t = map.texels[k] ?? 0;
      this.#px[k] = colours[t] ?? 0;
      this.#plain[k] = colours[(t & unlit) | (LIT.plain << TEXEL.lit)] ?? 0;
    }
    const { c, g } = makeCanvas(side, side);
    const img = g.createImageData(side, side);
    new Uint32Array(img.data.buffer).set(this.#px);
    g.putImageData(img, 0, 0);
    this.picture = c;
  }

  /** The colour of the map's corner as its picture shows it, packed: what lies past it. */
  get beyond(): number {
    return this.#px[0] ?? 0;
  }

  /** A texel's colour unlit; off the map, the nearest texel's. */
  #at(i: number, j: number): number {
    const { side } = this.shape;
    return this.#plain[Math.max(0, Math.min(side - 1, j)) * side + Math.max(0, Math.min(side - 1, i))] ?? 0;
  }

  /** Whether the block `bi`, `bj` at `k` pixels a texel is made. */
  has(k: number, bi: number, bj: number): boolean {
    return this.#blocks.has(`${k}:${bi},${bj}`);
  }

  /** The block `bi`, `bj` (of `MAP_BLOCK` texels a side) at `k` pixels a texel, its edges dithered: made the first time, kept among the last few dozen. */
  block(k: number, bi: number, bj: number): HTMLCanvasElement {
    const key = `${k}:${bi},${bj}`;
    let c = this.#blocks.get(key);
    if (c !== undefined) {
      this.#blocks.delete(key);
      this.#blocks.set(key, c);
      return c;
    }
    c = this.#make(k, bi, bj);
    this.#blocks.set(key, c);
    return c;
  }

  /** Once more than `KEPT` blocks are kept, the least lately drawn go: never one of `needed` (keys `k:i,j`), the budget being over and above what a view needs. */
  trim(needed: ReadonlySet<string>): void {
    for (const key of this.#blocks.keys()) {
      if (this.#blocks.size <= KEPT) return;
      if (!needed.has(key)) this.#blocks.delete(key);
    }
  }

  #make(k: number, bi: number, bj: number): HTMLCanvasElement {
    const side = MAP_BLOCK * k;
    const made = makeCanvas(side, side);
    const img = made.g.createImageData(side, side);
    const out = new Uint32Array(img.data.buffer);
    const half = k / 2;
    for (let y = 0; y < side; y++) {
      const j = bj * MAP_BLOCK + Math.floor(y / k);
      const v = y % k;
      const [dy, nj] = v < half ? [v, j - 1] : [k - 1 - v, j + 1];
      for (let x = 0; x < side; x++) {
        const i = bi * MAP_BLOCK + Math.floor(x / k);
        const u = x % k;
        const [dx, ni] = u < half ? [u, i - 1] : [k - 1 - u, i + 1];
        const own = this.#at(i, j);
        // The nearer edge first, across then down: a texel takes its neighbour's colour there in a checker.
        const across = this.#at(ni, j);
        const down = this.#at(i, nj);
        out[y * side + x] =
          across !== own && dx <= dy && dithered(dx, x, y, k)
            ? across
            : down !== own && dithered(dy, x, y, k)
              ? down
              : own;
      }
    }
    made.g.putImageData(img, 0, 0);
    return made.c;
  }
}
