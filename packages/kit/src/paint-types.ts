/** How what is drawn joins what is under it: over it, added to its light, or cut out of it by how solid it is. */
export type Blend = "over" | "add" | "cut";

/** A colour's red, green and blue and how solid it is, each from 0 to 1. */
export type Rgba = readonly [number, number, number, number];

/** A large picture kept on the card by its owner. Emptied when the card takes everything back. */
export interface Sheet {
  readonly w: number;
  readonly h: number;
  /** Copies a canvas onto it, the canvas's corner at (`x`, `y`). */
  put(c: TexImageSource, x: number, y: number): void;
}

/** A picture drawn on the card to be laid on another. */
export interface Layer {
  /** Everything drawn until `end` goes on this layer, `w` by `h`, cleared first to a colour (four numbers, already multiplied by how solid it is) or to nothing. */
  begin(w: number, h: number, clear?: Rgba): void;
  end(): void;
  /** Gives its picture's memory back to the card, until it is next begun. */
  release(): void;
}
