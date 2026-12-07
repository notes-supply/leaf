/**
 * A far map Leaf keeps (`map-region`, a texel for every 64 tiles; `map-town`, every 16 round the
 * capital) as a map shows it far out: a picture a pixel a texel in the map's colours (`looks.ts`), lit by
 * its slopes, drawn at a pixel a texel or less, or at twice a pixel for a moment as the next rung out's
 * picture (`draw.ts`): never larger. Nothing is smoothed.
 *
 * Made a strip of rows at a time (`step`, a little of a frame's time: the region's is a million texels),
 * never in the frame that first draws it unless that frame comes before it is made (`picture`).
 */
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { MapShape } from "@sequoia-leaf/land";

import { texelColours } from "./looks.ts";

/** The far map and how it lies: its texels, a byte each, and the tile at its corner. */
export interface TownMap {
  readonly texels: Uint8Array;
  readonly shape: MapShape;
}

/** Rows of texels coloured and put on the picture in one go. */
const ROWS = 16;

export class TownPicture {
  readonly shape: MapShape;
  readonly #texels: Uint8Array;
  readonly #colours = texelColours();
  readonly #c: HTMLCanvasElement;
  readonly #g: CanvasRenderingContext2D;
  /** The picture's pixels while it is being made; none once it is. */
  #img: ImageData | null;
  #row = 0;

  constructor(map: TownMap) {
    this.shape = map.shape;
    this.#texels = map.texels;
    const { c, g } = makeCanvas(map.shape.side, map.shape.side);
    [this.#c, this.#g] = [c, g];
    this.#img = g.createImageData(map.shape.side, map.shape.side);
  }

  /** Whether the picture is whole. */
  get made(): boolean {
    return this.#img === null;
  }

  /** Makes strips of the picture until `until` (the page's clock, `clock`); says whether it is whole. Nothing else makes it but `picture`. */
  step(until: number, clock: () => number = () => performance.now()): boolean {
    while (this.#img !== null && clock() < until) this.#strip(this.#img);
    return this.#img === null;
  }

  #strip(img: ImageData): void {
    const { side } = this.shape;
    const rows = Math.min(ROWS, side - this.#row);
    const px = new Uint32Array(img.data.buffer);
    for (let k = this.#row * side; k < (this.#row + rows) * side; k++) px[k] = this.#colours[this.#texels[k] ?? 0] ?? 0;
    this.#g.putImageData(img, 0, 0, 0, this.#row, side, rows);
    this.#row += rows;
    if (this.#row >= side) this.#img = null;
  }

  /** A pixel a texel, whole: what is not made yet is made now, as a frame that draws it must have it. */
  get picture(): HTMLCanvasElement {
    while (this.#img !== null) this.#strip(this.#img);
    return this.#c;
  }

  /** The colour of the map's corner as its picture shows it, packed: what lies past it. */
  get beyond(): number {
    return this.#colours[this.#texels[0] ?? 0] ?? 0;
  }
}
