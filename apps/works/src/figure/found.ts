import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

/** Puts a picture among what stands (`you.ts`'s `Put`): its corner, its depth, how see-through, how many times as large. */
type Put = (c: HTMLCanvasElement, x: number, y: number, z: number, a?: number, k?: number) => void;

const OVER_ALL = 1e6;
/** A figure's height, in art pixels, for how tall the view is in figures. */
const FIGURE_TALL = 20;
/** The view more than so many figures tall (its shorter side): the mark is over your head. */
export const MARKED_AT = 16;

/**
 * How many times as large the mark over your head is drawn for a view (`z` screen pixels to an art
 * pixel, `dpr` of them to a CSS pixel, `w` by `h` art pixels): about five CSS pixels to each of its own;
 * none (0) where the view is under `MARKED_AT` figures tall, and you are easily seen.
 */
export function headMark(view: {
  readonly w: number;
  readonly h: number;
  readonly z: number;
  readonly dpr: number;
}): number {
  if (Math.min(view.w, view.h) <= MARKED_AT * FIGURE_TALL || view.z < 1) return 0;
  return Math.max(1, Math.round((5 * view.dpr) / view.z));
}

/** The mark over your head: a small gold arrow pointing down at you, edged in ink. */
const MARK_ROWS = ["iiiiiiiii", "iGGGGGGGi", ".iGGGGGi.", "..iGGGi..", "...iGi...", "....i...."] as const;
const drawnMark: { c: HTMLCanvasElement | null } = { c: null };
function markPicture(): HTMLCanvasElement {
  if (drawnMark.c !== null) return drawnMark.c;
  const { c, g } = makeCanvas(9, MARK_ROWS.length);
  for (const [y, line] of MARK_ROWS.entries())
    for (let x = 0; x < line.length; x++) {
      const ch = line[x];
      if (ch === ".") continue;
      g.fillStyle = ch === "i" ? INK : (GOLD[2] ?? INK);
      g.fillRect(x, y, 1, 1);
    }
  drawnMark.c = c;
  return c;
}

/** Puts the mark over a head whose top is at `x`, `top` (the picture's), `k` times as large, over all that stands. */
export function markOver(put: Put, x: number, top: number, z: number, k: number): void {
  const pic = markPicture();
  put(pic, x - Math.floor((pic.width * k) / 2), top - pic.height * k - 2, z + OVER_ALL + 1, 1, k);
}
