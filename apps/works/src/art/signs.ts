/** Enamel painted on brass. The stripe and its rivets are the colours of the town that made it.
 * One little picture per trade and livery, shared by the depot, the counter and the sign rack. */
import type { ShopSign } from "@sequoia-leaf/core/keepers.ts";
import { BARK, CREAM, GOLD, GREEN, INK, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { CLAY, LILAC, PAL } from "./pal.ts";

export const duck = [
  ".......wwww..",
  "......wPPkPP.",
  "......wPPPPyy",
  "......PPPPoyy",
  "w....wPPPP...",
  "PPwwwPPPPP...",
  "PPPOOOPPPOP..",
  ".POHOOOPPOO..",
  "..OOOHHOOO...",
  "...HHHHHH....",
];

const enamel = [
  [
    "wwwwwwwwwwwww",
    "cwwwwwwwwwwwc",
    "wcwwwwwwwwwcw",
    "wwccwwwwwccww",
    "wwwwcrrrcwwww",
    "wwwcrRqrRcwww",
    "wwcwrRrrRwcww",
    "wcwwwRRRwwwcw",
    "cwwwwwwwwwwwc",
    "ccccccccccccc",
  ],
  [
    "...w..c..w...",
    "....c..w..c..",
    "......c......",
    "...oo.oo.oo..",
    "..yYYoyYoyYo.",
    ".YYwYYyYYyYYo",
    "yYyYYyyyyyyyo",
    "ycyyyyyyyyyoo",
    "oyyyoooooooon",
    ".ooooooooonn.",
  ],
  [
    "...yyyyyy...",
    "..yYwwwwYy..",
    ".ywwwwbwwwy.",
    ".ywwwwbwwwy.",
    ".ywwwwbwwwy.",
    ".ywwwwbbbwy.",
    ".ywwwwwwwwy.",
    "..yYwwwwYy..",
    "...oyyyyo...",
    "..oo....oo..",
  ],
  duck,
  [
    "......l......",
    ".....lGl.....",
    "....lGGGg....",
    "...lGGGGgg...",
    ".....GGg.....",
    "....lGGgg....",
    "...lGGGGgg...",
    "..lGGGGGggg..",
    ".lGGGGGggggg.",
    "....lGGgg....",
    "...lGGGGgg...",
    "..lGGGGgggg..",
    ".....NBn.....",
  ],
  [
    ".....yy.....",
    "....y..y....",
    "....y..y....",
    "...oooooo...",
    "..yyyyyyyy..",
    ".oooyyyyooo.",
    "...oYwwYo...",
    "...oYwwYo...",
    "...oyYYyo...",
    "...oryyro...",
    "..ooyyyyoo..",
    "..nnnnnnnn..",
  ],
  [
    "........yyy..",
    "..UUU...y....",
    ".UwkUU..y....",
    "yywUUu.oy....",
    "..wwUuu....U.",
    "..wwwumuuuUu.",
    "..wwcuuummi..",
    "...cccmumu...",
    "....mmm......",
    "....o.o......",
    ".nnnnnnnnnn..",
  ],
  [
    ".....rrr.....",
    "....rqqqr....",
    "...rrrRrrr...",
    "..wwwwwwwww..",
    "..wcwwwwwcc..",
    ".llGGlllllGG.",
    "..GyYYYYyyG..",
    "...yoyyyoy...",
    "...oyyoyyo...",
    "....oyyyo....",
    ".....yoy.....",
    ".....oyo.....",
    "......o......",
  ],
];

// The first streets use redwood, harbour blue, stone, lavender, birch, maize and clay.
const glaze = [
  [GREEN[0], GREEN[2], GREEN[4]],
  [WATER[0], WATER[1], WATER[3]],
  ["#332c34", "#625260", "#cab0a1"],
  [LILAC[1], LILAC[2], LILAC[4]],
  ["#1d4546", "#28716b", "#9bdfbe"],
  [BARK[1], BARK[3], GOLD[2]],
  [CLAY[0], CLAY[1], CLAY[3]],
] as const;
const signs = new Map<number, HTMLCanvasElement>();
export const signTag = (s: ShopSign | null) => (s ? `${s.town}.${s.shop}` : "");

export function enamelSign({ town, shop }: ShopSign): HTMLCanvasElement {
  const townInk = town % glaze.length;
  const key = shop * glaze.length + townInk;
  const old = signs.get(key);
  if (old) return old;
  const [rim, fill, shine] = glaze[townInk] ?? glaze[0];
  const { c, g } = makeCanvas(22, 18);
  R(g, 0, 3, 22, 12, GOLD[0]);
  R(g, 2, 1, 18, 16, GOLD[0]);
  R(g, 4, 0, 14, 18, GOLD[0]);
  R(g, 2, 2, 18, 13, rim);
  R(g, 1, 4, 20, 10, rim);
  R(g, 3, 2, 16, 11, fill);
  R(g, 2, 5, 18, 6, fill);
  R(g, 4, 1, 14, 1, GOLD[2]);
  R(g, 4, 2, 14, 1, shine);
  R(g, 4, 15, 14, 1, GOLD[1]);
  R(g, 5, 16, 12, 1, BARK[2]);
  for (const x of [1, 19]) {
    R(g, x, 8, 2, 2, GOLD[0]);
    R(g, x, 8, 1, 1, CREAM);
  }
  const glyph = enamel[shop];
  if (glyph) {
    const sign = outlined(bitmap(glyph, PAL), INK);
    g.drawImage(sign, Math.floor((22 - sign.width) / 2), Math.floor((18 - sign.height) / 2));
  }
  const made = outlined(c, INK);
  signs.set(key, made);
  return made;
}
