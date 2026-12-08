/**
 * The sign at a claimed site's gate (`figure/claims.ts`): whose yard it is, in the hand of a plot's
 * price sign (`signMaker` in `index.ts`): a post, a paper board edged in bark, and on it a small roof
 * and the owner's name in the yard's own letters. One picture a name, made once.
 */
import { BARK, INK, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { CLAY, spr, type Sprite } from "./pal.ts";

const made = new Map<string, Sprite>();

/**
 * How many times a sign is enlarged, a whole number: enough that its letters, a pixel of the yard's each,
 * are at least as big on the screen as the page's own words (`px`, screen pixels to a letter's pixel),
 * the view being `z` screen pixels to a yard's pixel. Once near in; twice at the Yard rung on a large
 * screen, where it would be smaller than every other word.
 */
export const signSize = (px: number, z: number): number => Math.max(1, Math.ceil(px / z));

/** A gatepost as the Works' gate has them (`gate` in `machines.ts`), on its stone, capped; its foot the middle of its stone. */
export function gatePost(): Sprite {
  const { c, g } = makeCanvas(6, 23);
  R(g, 1, 0, 4, 1, BARK[4]);
  R(g, 1, 1, 4, 22, BARK[2]);
  R(g, 1, 1, 1, 22, BARK[3]);
  R(g, 4, 1, 1, 22, BARK[1]);
  R(g, 0, 20, 6, 3, STONE[1]);
  R(g, 0, 20, 6, 1, STONE[3]);
  return spr(c, 3, 23);
}

/** The sign with `name` on it, its foot at the foot of its post. */
export function gateSign(name: string): Sprite {
  const had = made.get(name);
  if (had) return had;
  const probe = makeCanvas(4, 4).g;
  const w = widthOf(probe, name, 1) + 14;
  const { c, g } = makeCanvas(w, 22);
  const post = Math.floor(w / 2) - 1;
  R(g, post, 11, 3, 11, BARK[1]);
  R(g, post, 11, 1, 11, BARK[3]);
  R(g, 0, 0, w, 12, BARK[1]);
  R(g, 1, 1, w - 2, 10, PAPER[1]);
  R(g, 1, 10, w - 2, 1, PAPER[0]);
  // A small roof over a door, where a price sign has its coin.
  R(g, 4, 3, 1, 1, CLAY[1]);
  R(g, 3, 4, 3, 1, CLAY[1]);
  R(g, 2, 5, 5, 1, CLAY[2]);
  R(g, 3, 6, 3, 3, BARK[2]);
  R(g, 4, 7, 1, 2, BARK[0]);
  write(g, name, 10, 2, { px: 1, colour: INK, shadow: false });
  const s = spr(c, post + 1, 22);
  made.set(name, s);
  return s;
}
