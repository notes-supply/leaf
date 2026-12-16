import { CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Store } from "@sequoia-leaf/world/city";

import { CLAY } from "../art/pal.ts";
import { line, type Ramp, WOOD } from "./woodwork.ts";

const emblems: Record<Store, readonly string[]> = {
  inn: [
    ".............",
    "......ww.....",
    "..o..wwwk....",
    "..oo.wwwwwy..",
    "..yyooww.....",
    "...oyyyw.....",
    "...oyyw......",
    ".oooyw.......",
    "..o.kk.......",
    "...yyyyyy....",
  ],
  kitchen: [
    "...w..w..w...",
    "..w..w..w....",
    "...w..w..w...",
    ".............",
    ".yyyyyyyyyyy.",
    "..owwwwwwwo..",
    "..oyyyyyyyo..",
    "...oyyyyyo...",
    "....ooooo....",
    "...yyyyyyy...",
  ],
  tailor: [
    "..ww.....ww..",
    "..ww.....ww..",
    "...ww...ww...",
    "....ww.ww....",
    ".....wyw.....",
    "....yy.yy....",
    "...y.....y...",
    "..y.y...y.y..",
    "..y.y...y.y..",
    "...y.....y...",
  ],
  clock: [
    "....ooooo....",
    "...owwwwwo...",
    "..owwwywwwo..",
    "..owwwywwwo..",
    "..owwwyywwo..",
    "..owwwwwwwwo.",
    "...owwwwwo...",
    "....ooooo....",
  ],
  books: [
    ".wwww...wwww.",
    ".wyyyw.wyyyw.",
    ".wyyywwwyyyw.",
    ".wyoywwwyoyw.",
    ".wyoywwwyoyw.",
    ".wyyywwwyyyw.",
    ".wwwwwowwwww.",
    "......o......",
  ],
  garden: [
    "..........yy.",
    "........yyy..",
    "...www.yyy...",
    "...wywwwy....",
    "..wwwww.y....",
    "...www.y.....",
    ".yy..yy......",
    "..yyy........",
    "....y........",
    "...y.........",
  ],
  bakery: [
    ".............",
    "..oyyyyyyyo..",
    ".oywoywoywyo.",
    "oyywoywoywoyo",
    "oyyyoyyoyyyyo",
    "oyyyyyyyyyyyo",
    ".ooooooooooo.",
  ],
  loft: [
    "...wwww......",
    "..wwwwww.....",
    ".ywwkwwww....",
    "...wwwwww....",
    "...wyywwww...",
    "...wwyywwww..",
    "....wwyywwww.",
    ".....wwww....",
    ".....o..o....",
  ],
};

/** The hanging trade signs are legible from either side of the door. */
export function hanging(g: Ctx, x: number, y: number, trade: Store, col: Ramp): void {
  line(g, x + 3, y, x + 16, y + 13, INK, 2);
  R(g, x - 13, y - 1, 31, 3, INK);
  R(g, x - 14, y - 2, 4, 4, GOLD[0]);
  for (const d of [-6, 6]) {
    R(g, x + d, y, 2, 9, WOOD[0]);
    R(g, x + d, y + 4, 2, 2, GOLD[0]);
  }
  for (const [r, c] of [
    [13, INK],
    [12, WOOD[2]],
    [11, GOLD[0]],
    [10, col[0]],
  ] as const)
    ell(g, x, y + 18, r, r, c);
  const mark = bitmap(emblems[trade], { w: CREAM, k: INK, y: GOLD[1], o: CLAY[1] });
  g.drawImage(mark, x - 6, y + 13);
  R(g, x - 1, y + 30, 3, 3, GOLD[0]);
}

/** A window glows where the light can get through the things on its sill. */
export function display(g: Ctx, x: number, y: number, w: number, use: Store): void {
  const edge = x + w;
  R(g, x, y, w, 2, WOOD[0]);
  for (let px = x + 2; px < edge - 8; px += 10) {
    const tall = (px % 3) * 2;
    if (use === "inn" || use === "kitchen") {
      R(g, px, y - 6 - tall, 4, 6 + tall, "#713236bb");
      R(g, px + 1, y - 9 - tall, 2, 4, "#713236bb");
      R(g, px + 1, y - 5, 2, 2, PAPER[0]);
      R(g, px + 6, y - 4, 2, 4, WOOD[2]);
    } else if (use === "tailor") {
      ell(g, px + 4, y - 4, 4, 3, "#a45649");
      R(g, px, y - 5, 8, 2, CLAY[0]);
    } else {
      R(g, px, y - 6 - tall, 6, 6 + tall, WOOD[3]);
      R(g, px + 1, y - 4, 4, 1, PAPER[0]);
    }
  }
}
