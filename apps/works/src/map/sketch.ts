/**
 * The country between a town's land and its far map (`draw.ts`, a half to an eighth of a pixel a tile):
 * a box of it sketched as the plan's maps are (`sketchBox`), a texel a screen pixel, `g` tiles to a
 * texel, so no texel is ever larger than the rung's own pixel; in its ground's plain colour, unlit. A
 * block is read with a texel's rim round it, so what is drawn over it (rivers, roads, squares) meets its
 * neighbours' without a seam; read a row at a time on the page (`Sketching.step`), or whole in a land
 * worker (`sketchPixels`).
 */
import { type Land, LIT, mapGrounds, type MapWork, type PlanBase, sketchBox, STARTER, TEXEL } from "@sequoia-leaf/land";

import { texelColours } from "./looks.ts";
import { type SiteCodesAt, siteGround } from "./sites.ts";

/** Texels along a side of a block sketched. */
export const SKETCH_BLOCK = 128;

/** A texel unlit: a slope's light and shade this near are thin bands round every hill, which the land's own tiles nearer in do not have. */
const plain = (t: number): number => (t & ~(TEXEL.lights << TEXEL.lit)) | (LIT.plain << TEXEL.lit);

/** Each ground's part on a texel (`TEXEL.parts`), the first that is it. */
const PART_OF: ReadonlyMap<number, number> = new Map(
  mapGrounds(STARTER.land.parts)
    .map((g, p) => [g, p] as const)
    .toReversed(),
);

/** A block being sketched: its corner tile (`x0`, `y0`) and `g` tiles a texel; every site in it from its own land (`sites`). */
export class Sketching {
  readonly #work: MapWork;
  readonly #at: { readonly x0: number; readonly y0: number; readonly g: number };
  readonly #sites: SiteCodesAt | null;
  #row = 0;

  constructor(land: Land, base: PlanBase, x0: number, y0: number, g: number, sites: SiteCodesAt | null = null) {
    this.#work = sketchBox(land, base, { side: SKETCH_BLOCK + 2, tiles: g, x0: x0 - g, y0: y0 - g });
    this.#at = { x0, y0, g };
    this.#sites = sites;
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
    const site = this.#siteTexel();
    for (let j = 0; j < SKETCH_BLOCK; j++)
      for (let i = 0; i < SKETCH_BLOCK; i++)
        out[j * SKETCH_BLOCK + i] = colours[plain(site(i, j, texels[(j + 1) * side + i + 1] ?? 0))] ?? 0;
    return out;
  }

  /** A texel as its site's own land has it where the tile at its middle is a site's (`sites.ts`), else as the country sketched it. */
  #siteTexel(): (i: number, j: number, t: number) => number {
    const { x0, y0, g } = this.#at;
    const sites = this.#sites;
    const span = SKETCH_BLOCK * g;
    if (sites === null || !sites.meets(x0, y0, x0 + span, y0 + span)) return (_i, _j, t) => t;
    return (i, j, t) => {
      const part = PART_OF.get(siteGround(sites.codeAt(x0 + i * g + (g >> 1), y0 + j * g + (g >> 1))));
      return part === undefined ? t : (t & ~TEXEL.parts) | part;
    };
  }
}

/** A block sketched whole, its pixels row by row. */
export function sketchPixels(
  land: Land,
  base: PlanBase,
  x0: number,
  y0: number,
  g: number,
  sites: SiteCodesAt | null = null,
): Uint32Array<ArrayBuffer> {
  const s = new Sketching(land, base, x0, y0, g, sites);
  while (!s.step());
  return s.pixels();
}
