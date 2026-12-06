/**
 * The country between a town's land and its far map (`draw.ts`, a half to an eighth of a pixel a tile):
 * a box of it sketched as the plan's maps are (`sketchBox`), a texel a screen pixel, `g` tiles to a
 * texel, so no texel is ever larger than the rung's own pixel; in its ground's plain colour, unlit. A
 * block is read with a texel's rim round it, so what is drawn over it (rivers, roads, squares) meets its
 * neighbours' without a seam; read a row at a time on the page (`Sketching.step`), or whole in a land
 * worker (`sketchPixels`).
 */
import { type Land, LIT, type MapWork, type PlanBase, sketchBox, TEXEL } from "@sequoia-leaf/land";

import { texelColours } from "./looks.ts";

/** Texels along a side of a block sketched. */
export const SKETCH_BLOCK = 128;

/** A texel unlit: a slope's light and shade this near are thin bands round every hill, which the land's own tiles nearer in do not have. */
const plain = (t: number): number => (t & ~(TEXEL.lights << TEXEL.lit)) | (LIT.plain << TEXEL.lit);

/** A block being sketched: its corner tile (`x0`, `y0`) and `g` tiles a texel. */
export class Sketching {
  readonly #work: MapWork;
  #row = 0;

  constructor(land: Land, base: PlanBase, x0: number, y0: number, g: number) {
    this.#work = sketchBox(land, base, { side: SKETCH_BLOCK + 2, tiles: g, x0: x0 - g, y0: y0 - g });
  }

  /** Reads a row; says whether every row is read. */
  step(): boolean {
    const { side } = this.#work.shape;
    if (this.#row < side) this.#work.read(this.#row++);
    return this.#row >= side;
  }

  /** Its pixels, row by row (`SKETCH_BLOCK` a side), once every row is read: lit, drawn over, and its rim let go. */
  pixels(): Uint32Array<ArrayBuffer> {
    const { side } = this.#work.shape;
    this.#work.light(0, side);
    this.#work.over();
    const colours = texelColours();
    const out = new Uint32Array(SKETCH_BLOCK * SKETCH_BLOCK);
    const texels = this.#work.texels;
    for (let j = 0; j < SKETCH_BLOCK; j++)
      for (let i = 0; i < SKETCH_BLOCK; i++)
        out[j * SKETCH_BLOCK + i] = colours[plain(texels[(j + 1) * side + i + 1] ?? 0)] ?? 0;
    return out;
  }
}

/** A block sketched whole, its pixels row by row. */
export function sketchPixels(land: Land, base: PlanBase, x0: number, y0: number, g: number): Uint32Array<ArrayBuffer> {
  const s = new Sketching(land, base, x0, y0, g);
  while (!s.step());
  return s.pixels();
}
