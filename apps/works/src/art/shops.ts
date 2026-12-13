/** The signs above a market window. The printer has a sealed envelope over the door. */
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { arch, planks, PURPLE, stones } from "./machines.ts";
import { CLAY, LILAC, PAL } from "./pal.ts";

const SIGNS = [
  [
    "wwwwwwwwwww",
    "cwwwwwwwwwc",
    "wcwwwwwwwcw",
    "wwccrrrccww",
    "wwcrrQrrcww",
    "wcwwrrrwwcw",
    "cwwwwwwwwwc",
    "ccccccccccc",
  ],
  [
    "...........",
    "...c...c...",
    "..c...c....",
    "..oo.oo.oo.",
    ".YYyYYyYYyo",
    "yYcyYcyYcyo",
    "yyyyyyyyyyo",
    ".ooooooooo.",
  ],
  [
    "....yyy....",
    "..yywwwyy..",
    ".ywwwbwwwy.",
    ".ywwwbwwwy.",
    ".ywwwbbwwy.",
    ".ywwwwwwwy.",
    "..yywwwyy..",
    "....yyy....",
  ],
  [
    "..rr..UU...",
    "..rR..uU...",
    ".rrrRuuUu..",
    ".rrrRuuUu..",
    ".rrHPPPuu..",
    ".rrHPPPuu..",
    "..QHOOOmu..",
    "....XXX....",
  ],
  [
    ".......lll.",
    "..GG..llGg.",
    "..lGG.Ggg..",
    "...gGgG....",
    ".....g.....",
    "....ccc....",
    "...ooooo...",
    "....ooo....",
  ],
  [
    ".....y.....",
    "....ByB....",
    "...ByyyB...",
    "...bYwYb...",
    "...bYwYb...",
    "...byYyb...",
    "...BBBBB...",
    ".....b.....",
  ],
  [
    "...........",
    "...YYYYYy..",
    "...yoooyy..",
    "...y...y...",
    "...y...y...",
    ".yyy.yyy...",
    ".yyo.yyo...",
    "...........",
  ],
  [
    "....rrr....",
    "...rqqqr...",
    "..wwwwwww..",
    "..cccccaa..",
    "...Yoyyo...",
    "....yyyo...",
    "....oyo....",
    ".....o.....",
  ],
] as const;
const ROOF = [WATER, CLAY, PURPLE, LILAC, GREEN, CLAY, WATER, PURPLE];
const kept: HTMLCanvasElement[] = [];

/** A gabled shop, a lit display window, a striped shade and the trade's enamel sign.
 * 58 x 58 including the outline, inside the narrow side of a market plot. */
export function shop(i: number): HTMLCanvasElement {
  const cached = kept[i];
  if (cached) return cached;
  const roof = ROOF[i] ?? WATER;
  const { c, g } = makeCanvas(56, 56);
  const x = i % 2 ? 31 : 9;
  const pane = i % 2 ? 8 : 32;
  stones(g, 4, 48, 48, 8, 232 + i);
  planks(g, 5, 21, 46, 30, 70 + i);
  for (const s of [4, 49]) {
    R(g, s, 24, 3, 28, BARK[0]);
    R(g, s, 25, 1, 25, BARK[4]);
  }
  arch(g, x, 31, 16, 24, STONE[0]);
  arch(g, x + 1, 32, 14, 23, INK);
  arch(g, x + 2, 33, 12, 21, BARK[3]);
  arch(g, x + 4, 35, 8, 8, GOLD[1]);
  R(g, x + 7, 35, 1, 8, BARK[1]);
  R(g, x + 4, 39, 8, 1, BARK[1]);
  R(g, x + 3, 45, 10, 8, BARK[2]);
  R(g, x + 11, 45, 2, 2, GOLD[2]);
  R(g, x - 1, 54, 18, 2, STONE[2]);
  R(g, pane, 32, 16, 15, INK);
  R(g, pane + 1, 33, 14, 12, GOLD[1]);
  R(g, pane + 1, 34, 14, 4, GOLD[2]);
  for (let k = 1; k < 3; k++) R(g, pane + 5 * k, 33, 1, 12, BARK[1]);
  R(g, pane - 1, 45, 18, 2, BARK[0]);
  for (let k = 0; k < 4; k++) {
    R(g, pane + 1 + 4 * k, 44 - (k % 2), 3, 3, k % 2 ? roof[2] : CLAY[1]);
    R(g, pane + 2 + 4 * k, 43 - (k % 2), 2, 1, k % 2 ? roof[3] : CLAY[2]);
  }
  R(g, pane - 2, 47, 20, 2, BARK[4]);
  shingles(g, 0, 6, 56, 20, (row) => Math.round((20 - row) * 0.45), [roof[0], roof[1], roof[2], roof[3]], i + 533);
  R(g, 8, 4, 40, 2, roof[0]);
  R(g, 8, 4, 40, 1, roof[3]);
  R(g, 0, 25, 56, 2, INK);
  stones(g, pane + 4, 1, 7, 10, 44 + i);
  R(g, pane + 3, 0, 9, 2, STONE[0]);
  for (let k = 0; k < 5; k++) {
    R(g, pane - 2 + 4 * k, 27, 4, 6, k % 2 ? PAPER[2] : roof[2]);
    R(g, pane - 2 + 4 * k, 27, 4, 1, k % 2 ? CREAM : roof[3]);
    R(g, pane - 2 + 4 * k, 32, 4, 3, k % 2 ? PAPER[0] : roof[1]);
    R(g, pane - 1 + 4 * k, 35, 2, 1, k % 2 ? PAPER[0] : roof[1]);
  }
  // The brass-edged sign projects above the eaves.
  R(g, x - 2, 17, 20, 14, INK);
  R(g, x - 1, 16, 18, 16, INK);
  R(g, x - 1, 18, 18, 12, GOLD[1]);
  R(g, x, 17, 16, 14, GOLD[1]);
  R(g, x, 18, 16, 12, BARK[0]);
  const sign = SIGNS[i] ?? SIGNS[0];
  g.drawImage(bitmap(sign, PAL), x + 2, 20);
  // A pair of bright pots at the foot of the window.
  for (let k = 0; k < 2; k++) {
    const bx = pane + 2 + 8 * k;
    R(g, bx, 51, 5, 4, CLAY[1]);
    R(g, bx - 1, 51, 7, 1, CLAY[3]);
    R(g, bx, 49, 5, 2, GREEN[3]);
    R(g, bx + 1, 48, 2, 2, k ? GOLD[2] : CREAM);
  }
  const made = outlined(c, INK);
  kept[i] = made;
  return made;
}

/** A path through the wood needs a bed of its own under the stones. */
const paving: HTMLCanvasElement[] = [];
export function cobbles(n: number): HTMLCanvasElement {
  const old = paving[n];
  if (old) return old;
  const { c, g } = makeCanvas(16, 16);
  R(g, 0, 0, 16, 16, BARK[0]);
  R(g, 1, 1, 14, 14, BARK[1]);
  for (let k = 0; k < 4; k++) {
    const x = (k % 2) * 7 + 1 + ((n + k) % 2);
    const y = 1 + Math.floor(k / 2) * 7 + ((k + n) % 2);
    R(g, x, y, 6, 6, STONE[0]);
    R(g, x, y, 5, 5, STONE[(k + n) % 2 === 0 ? 1 : 0]);
    R(g, x + 1, y, 3, 1, STONE[2]);
  }
  paving[n] = c;
  return c;
}

const courts = new Map<number, HTMLCanvasElement>();
/** A raised boardwalk and its stone footing. The street can pass through deep woods. */
export function forecourt(width: number, height: number): HTMLCanvasElement {
  const court = courts.get(width);
  if (court) return court;
  const w = width * 16,
    h = height * 16;
  const { c, g } = makeCanvas(w, h);
  R(g, 4, 0, w - 8, h, INK);
  R(g, 0, 4, w, h - 8, INK);
  stones(g, 4, h - 6, w - 8, 5, 215);
  for (let y = 1; y < h - 6; y += 5) {
    const end = y === 1 || y >= h - 9 ? 4 : 1;
    R(g, end, y, w - 2 * end, 5, BARK[0]);
    R(g, end, y, w - 2 * end, 4, BARK[y % 2 ? 2 : 1]);
    R(g, end, y, w - 2 * end, 1, BARK[3]);
    for (let x = 6 + ((y * 7) % 23); x < w - end; x += 23) {
      R(g, x, y, 1, 4, BARK[0]);
      R(g, x - 2, y + 2, 1, 1, BARK[0]);
    }
  }
  for (const x of [3, w - 7]) {
    for (const y of [2, h - 12]) {
      R(g, x - 1, y, 6, 8, INK);
      R(g, x, y + 1, 4, 6, BARK[2]);
      R(g, x, y + 1, 4, 2, BARK[4]);
      R(g, x + 1, y + 1, 2, 1, GOLD[2]);
    }
  }
  // Long planters frame the wide decks. Keep the narrow ones clear for the sideways path.
  if (width > height) {
    for (const x of [6, w - 17]) {
      R(g, x - 1, 18, 13, 28, INK);
      R(g, x, 19, 11, 26, BARK[3]);
      R(g, x + 1, 20, 9, 23, BARK[0]);
      for (let j = 0; j < 4; j++) {
        const a = x + 1 + (j % 2) * 2,
          b = 19 + j * 6;
        R(g, a, b + 1, 8, 6, GREEN[0]);
        R(g, a + 1, b, 6, 6, GREEN[2]);
        R(g, a + 2, b, 3, 2, GREEN[4]);
        R(g, a + 4, b + 1, 3, 3, j % 2 ? CLAY[3] : CREAM);
        R(g, a + 5, b + 2, 1, 1, GOLD[1]);
      }
    }
  }
  R(g, w / 2 - 28, h / 2 + 21, 56, 8, BARK[0]);
  courts.set(width, c);
  return c;
}
