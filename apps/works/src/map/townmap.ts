/**
 * A far map Leaf keeps (`map-region`, a texel for every 64 tiles; `map-town`, every 16 round the
 * capital) as a map shows it far out: a picture a pixel a texel in the map's colours (`looks.ts`), lit by
 * its slopes, drawn at a pixel a texel or less, or at twice a pixel for a moment as the next rung out's
 * picture (`draw.ts`): never larger. Nothing is smoothed.
 */
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { MapShape } from "@sequoia-leaf/land";

import { texelColours } from "./looks.ts";

/** The far map and how it lies: its texels, a byte each, and the tile at its corner. */
export interface TownMap {
  readonly texels: Uint8Array;
  readonly shape: MapShape;
}

export class TownPicture {
  readonly shape: MapShape;
  /** A pixel a texel, whole. */
  readonly picture: HTMLCanvasElement;
  readonly #corner: number;

  constructor(map: TownMap) {
    this.shape = map.shape;
    const colours = texelColours();
    const { side } = map.shape;
    const { c, g } = makeCanvas(side, side);
    const img = g.createImageData(side, side);
    const px = new Uint32Array(img.data.buffer);
    for (let k = 0; k < side * side; k++) px[k] = colours[map.texels[k] ?? 0] ?? 0;
    g.putImageData(img, 0, 0);
    this.picture = c;
    this.#corner = px[0] ?? 0;
  }

  /** The colour of the map's corner as its picture shows it, packed: what lies past it. */
  get beyond(): number {
    return this.#corner;
  }
}
