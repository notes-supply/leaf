/**
 * A ground source: what the floor (`floor.ts`) asks for the ground's pictures. The floor keeps a
 * window of the ground round the camera and paints it a chunk at a time; a source says what any box
 * of the ground looks like. Everything is in the page's own space: the running yard's art pixels,
 * its land's corner at 0, 0 (`origin.ts` says where that corner lies in the country), so a box may
 * lie at negative places or far beyond the yard's land.
 *
 * A yard alone has its own ground (`art/ground.ts`, `makeGround`). The country's sources (the seed
 * land with the yards in view laid over it, and its ground art) are written to this interface.
 *
 * What every source keeps to:
 * - `painting` paints any box the same to the pixel as the whole would be, so chunks meet without a
 *   seam, and what it paints depends on nothing painted before.
 * - A box's `key` changes exactly when its pixels would: the floor paints a chunk again exactly when
 *   its key changes. Everything a key reads is named in `Hands.whose` (`floor.ts`), so the floor looks
 *   for changed chunks out of view only when that changes or the window moves.
 * - A source is asked in the page's space as it is: when the yard that runs changes (`origin.ts`),
 *   the floor's chunks go with the page's places, each where it lies in the country, and the floor
 *   looks at their keys again (`floor.ts`).
 */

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

export interface GroundSource {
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
  /**
   * Where a box is the country's ground alone, no land laid over it: its corner in the country's
   * pixels, for the land's workers to paint as the page would (`floor.ts`, `map/pool.ts`). Null where
   * a land is laid over it; none on a source that is not the country's.
   */
  plain?(box: Box): { readonly x: number; readonly y: number } | null;
  /**
   * How many times the source's own land has changed under it (the country's, as its parts come):
   * the floor reads it with `Hands.whose`, so it looks for changed chunks when either moves. None for
   * a source whose land never changes.
   */
  readonly revision?: number;
}

/**
 * The ground a yard is drawn on: a source with the yard's land, and the floor's own colour at a pixel
 * of the page (under whatever is drawn over it), which the figure's feet raise. A yard alone's
 * (`art/ground.ts`) or a yard's on its site, the country round it (`art/sited.ts`).
 */
export interface YardGround extends GroundSource {
  readonly land: Land;
  colour(x: number, y: number): string | null;
}

/** Paints a box of a source at once: every step of its `painting`. */
export function paint(src: GroundSource, g: Ctx, box: Box, cleared: Cleared): void {
  const steps = src.painting(g, box, cleared);
  while (!steps.next().done);
}
