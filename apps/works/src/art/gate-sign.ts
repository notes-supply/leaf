/**
 * The sign at a claimed site's gate (`figure/claims.ts`): whose yard it is, in the hand of a plot's
 * price sign (`signMaker` in `index.ts`): a post, a paper board edged in bark, and on it a small roof
 * and the owner's name in the yard's own letters. One picture a name, made once.
 *
 * The board is every sign's (`signBoard`): as tall as the yard's letters need, the tail of a g, a y or a
 * comma on the paper with the paper's shaded edge under it, never on that edge or the bark.
 */
import { BARK, INK, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { founderBanner } from "./founder.ts";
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

/**
 * A sign's board in rows, for the yard's letters written at its third row (`SIGN_WORDS_AT`): its bark
 * edge, two of paper, the seven a capital stands, one for a tail under the line, the paper's shaded
 * edge, and the bark. A row shorter, as it was, a tail lay on the shaded edge and read as cut off.
 */
export const BOARD = 13;
/** Rows a sign's post stands under its board, and the row of a board its words are written from. */
export const SIGN_POST = 10;
export const SIGN_WORDS_AT = 2;

/** A sign's board `w` wide, its top at the row `top`: paper edged in bark, its last row of paper shaded. */
export function signBoard(g: Ctx, w: number, top = 0): void {
  R(g, 0, top, w, BOARD, BARK[1]);
  R(g, 1, 1 + top, w - 2, BOARD - 2, PAPER[1]);
  R(g, 1, BOARD - 2 + top, w - 2, 1, PAPER[0]);
}

/** A sign's post under its board, three wide from `x`, from the board's last row down. */
export function signPostUnder(g: Ctx, x: number, top = 0): void {
  R(g, x, BOARD - 1 + top, 3, SIGN_POST + 1, BARK[1]);
  R(g, x, BOARD - 1 + top, 1, SIGN_POST + 1, BARK[3]);
}

const measure: { pen?: Ctx } = {};
const boardWidth = (name: string): number => widthOf((measure.pen ??= makeCanvas(1, 1).g), name, 1) + 14;

/** The map places a sign before it needs its picture. Count the outline on both
 * sides of the board and the row where it overlaps the post (see spr and signPostUnder). */
export function signBounds(name: string, board?: HTMLCanvasElement) {
  const width = board?.width ?? boardWidth(name) + 2;
  return { width, height: board?.height ?? BOARD + 2, ax: Math.floor(width / 2), post: SIGN_POST - 1 };
}

/** Rows a founder's banner (`founderBanner`) stands over a sign's board. */
export const BANNER_UP = 15;

/**
 * The sign with `name` on it, its foot at the foot of its post; without `post`, its board alone (a Map label's, `names`).
 * A `founder`'s post runs on up through its board to fly the founder's banner over it (`founderBanner`), its foot where it was.
 */
export function gateSign(name: string, post = true, founder = false): Sprite {
  const key = `${name}\u0000${post ? 1 : 0}${founder ? 1 : 0}`;
  const had = made.get(key);
  if (had) return had;
  const w = boardWidth(name);
  const up = founder ? BANNER_UP : 0;
  const tall = (post ? BOARD + SIGN_POST : BOARD) + up;
  const { c, g } = makeCanvas(w, tall);
  const at = Math.floor(w / 2) - 1;
  if (founder) founderBanner(g, at + 1, 0, up, { w: 9, h: 12, side: 0 });
  if (post) signPostUnder(g, at, up);
  signBoard(g, w, up);
  // A small roof over a door, where a price sign has its coin.
  R(g, 4, 3 + up, 1, 1, CLAY[1]);
  R(g, 3, 4 + up, 3, 1, CLAY[1]);
  R(g, 2, 5 + up, 5, 1, CLAY[2]);
  R(g, 3, 6 + up, 3, 3, BARK[2]);
  R(g, 4, 7 + up, 1, 2, BARK[0]);
  write(g, name, 10, SIGN_WORDS_AT + up, { px: 1, colour: INK, shadow: false });
  const s = spr(c, at + 1, tall);
  made.set(key, s);
  return s;
}

/** A Map label's post, drawn over its board's edge as the whole sign's runs (`names`): edged in ink but at its top. */
export function signPost(): Sprite {
  const had = made.get("\u0001");
  if (had) return had;
  const { c, g } = makeCanvas(5, 11);
  R(g, 0, 0, 5, 11, INK);
  R(g, 1, 0, 3, 10, BARK[1]);
  R(g, 1, 0, 1, 10, BARK[3]);
  const s = { c, ax: 2, ay: 10 };
  made.set("\u0001", s);
  return s;
}
