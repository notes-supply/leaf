export type Blend = "over" | "add" | "cut";

export type Rgba = readonly [number, number, number, number];

export interface Sheet {
  readonly w: number;
  readonly h: number;
  put(c: TexImageSource, x: number, y: number): void;
}

export interface Layer {
  begin(w: number, h: number, clear?: Rgba): void;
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
