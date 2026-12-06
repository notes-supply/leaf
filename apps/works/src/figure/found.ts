/**
 * Finding yourself out round a yard on its site: a player must be able to find their own figure at a
 * glance, in a wood too and at the furthest near step.
 *
 * Your figure, or the trap you drive with you up in it, is drawn a second time over everything that
 * stands, a little see-through (`drawThrough`). What it puts of you is first laid together as one
 * picture, far to near, and that picture is laid once: where nothing covers you those are the very
 * same pixels again, the trap's front board over its driver as in the first drawing, and where a bush,
 * a tree or a house does, you show through it. What is not you (your shade, the ring where you are
 * going, your dust: `notYou`) is not drawn again, nor a trap fading in or out. Other people are hidden
 * by cover as ever. And at the far near steps, where the view is more than `MARKED_AT` figures tall, a
 * gold mark stands over your head (`headMark`), a whole number of art pixels to each of its own so
 * that it is about as big on every screen: some 40 CSS pixels across.
 */
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

/** Puts a picture among what stands (`you.ts`'s `Put`): its corner, its depth, how see-through, how many times as large. */
type Put = (c: HTMLCanvasElement, x: number, y: number, z: number, a?: number, k?: number) => void;

/** What is drawn with a figure but is not it: shades and rings on the ground, dust; drawn once. */
export const notYou = new WeakSet<HTMLCanvasElement>();

/** How far past every depth your figure is drawn the second time: over all that stands. */
const OVER_ALL = 1e6;
/** How much of your figure shows through what covers it. */
export const SEEN_THROUGH = 0.7;
/** A figure's height, in art pixels, for how tall the view is in figures. */
const FIGURE_TALL = 20;
/** The view more than so many figures tall (its shorter side): the mark is over your head. */
export const MARKED_AT = 16;

/** A picture put of you: where, how near, how solid. */
interface Part {
  readonly c: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Each picture's number, for the key of what is laid together from it. */
const numbers = new WeakMap<HTMLCanvasElement, number>();
const counted = { n: 0 };
const numberOf = (c: HTMLCanvasElement): number => {
  const had = numbers.get(c);
  if (had !== undefined) return had;
  numbers.set(c, ++counted.n);
  return counted.n;
};
/**
 * The pictures laid together, by what they are made of: each made once and never painted on again (a
 * picture once drawn is the card's, `painter-gl.ts`). A trap's ways and moments with you up in it are
 * a few dozen; past `LAID_MOST` the list starts again.
 */
const laid = new Map<string, HTMLCanvasElement>();
const LAID_MOST = 64;

/** The parts laid together, far to near, on a picture whose corner is at `x0`, `y0`. */
function layTogether(parts: readonly Part[], x0: number, y0: number, w: number, h: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(w, h);
  for (const p of parts) g.drawImage(p.c, p.x - x0, p.y - y0);
  return c;
}

/**
 * Draws you the second time: what `draw` puts of you (but what is not you, a part fading, or one
 * enlarged), laid together as one picture, then that laid over all that stands, `SEEN_THROUGH` solid.
 */
export function drawThrough(put: Put, draw: (put: Put) => void): void {
  const parts: Part[] = [];
  draw((c, x, y, z, a = 1, k = 1) => {
    if (!notYou.has(c) && a >= 1 && k === 1) parts.push({ c, x, y, z });
  });
  const one = parts.length === 1 ? parts[0] : undefined;
  if (one !== undefined) put(one.c, one.x, one.y, one.z + OVER_ALL, SEEN_THROUGH);
  if (parts.length < 2) return;
  const ordered = parts.toSorted((p, q) => p.z - q.z);
  const [x0, y0] = [Math.min(...parts.map((p) => p.x)), Math.min(...parts.map((p) => p.y))];
  const x1 = Math.max(...parts.map((p) => p.x + p.c.width));
  const y1 = Math.max(...parts.map((p) => p.y + p.c.height));
  const key = ordered.map((p) => `${numberOf(p.c)}@${p.x - x0},${p.y - y0}`).join("|");
  let c = laid.get(key);
  if (c === undefined) {
    if (laid.size >= LAID_MOST) laid.clear();
    c = layTogether(ordered, x0, y0, x1 - x0, y1 - y0);
    laid.set(key, c);
  }
  put(c, x0, y0, (ordered.at(-1)?.z ?? 0) + OVER_ALL, SEEN_THROUGH);
}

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
