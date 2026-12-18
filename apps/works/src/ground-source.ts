import type { Land } from "@sequoia-leaf/factory";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

/** A box of the page's space, in art pixels: its corner and its size. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Which plots of the running yard's land it has cleared, by their place in the land's list. */
export type Cleared = (plot: number) => boolean;

export interface YardGround {
  readonly land: Land;
  colour(x: number, y: number): string | null;
  /**
   * Where there is ground: past this box nothing is painted or laid, and the picture's own colour
   * shows. Null for ground that goes on every way.
   */
  readonly bounds: Box | null;
  /** What a box shows, as one line, with the running yard's plots cleared as `cleared` says: equal keys, equal pixels. */
  key(box: Box, cleared: Cleared): string;
  /**
   * Paints a box on `g`, the box's corner at `g`'s (0, 0), a small step at a time (a row of the
   * floor's pixels, or one thing drawn over them), the box done when the steps run out: the yard's
   * own floor on each plot `cleared` says, and what is drawn over the floor. `g` is a picture kept
   * on the CPU, as large as the box. Stopped part way (`return`), it leaves `g` as it found it, but
   * for what it painted.
   */
  painting(g: Ctx, box: Box, cleared: Cleared): Generator<void, void, undefined>;
  /** The flat colour of a tile (16 art pixels square, counted from the page's 0, 0) shown where it is not painted yet. */
  rough(tx: number, ty: number, cleared: Cleared): string;
}
