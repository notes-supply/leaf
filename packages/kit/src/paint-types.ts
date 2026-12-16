export type Blend = "over" | "add" | "cut";

export type Rgba = readonly [number, number, number, number];

export interface Sheet {
  readonly w: number;
  readonly h: number;
  put(c: TexImageSource, x: number, y: number): void;
  /** Copy just this rectangle from the same place in an image of opaque pixels and transparent black. */
  patch(c: ImageData, x: number, y: number, w: number, h: number): void;
}

export interface Layer {
  /**
   * Draws into the layer from here to `end`, `w` by `h`, cleared to `clear` (none: clear); null keeps what it holds,
   * where its size is the same. Drawn at `scale` of the layer's pixels to one drawn (below 1, smaller: each pixel
   * of the layer the pixel drawn at its middle, as a picture drawn back by nearest sampling).
   */
  begin(w: number, h: number, clear?: Rgba | null, scale?: number): void;
  end(): void;
  release(): void;
}

/**
 * The frame a program of the caller's own draws in (`Painter.custom`): the target's size in pixels, its
 * pixels to an art pixel, where the art pixel grid lies (`origin`, as `Painter.origin` set it), whether
 * its rows run up (a layer) or down (the screen), and the disc that clips what is drawn (r below 0: none).
 */
export interface CustomFrame {
  readonly w: number;
  readonly h: number;
  readonly scale: number;
  readonly originX: number;
  readonly originY: number;
  readonly up: boolean;
  readonly disc: readonly [number, number, number];
}
