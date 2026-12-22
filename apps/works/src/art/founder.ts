import { BARK, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { CLAY, spr, type Sprite } from "./pal.ts";

function founderCloth(g: Ctx, x: number, y: number): void {
  const w = 9,
    h = 12;
  const mid = x + (w >> 1);
  for (let row = 0; row < h; row++) {
    // The swallowtail: three pixels cut from the foot's middle, one from the row over it.
    const cut = row === h - 1 ? 1 : row === h - 2 ? 0 : -1;
    for (let at = x; at < x + w; at++) {
      if (Math.abs(at - mid) <= cut) continue;
      const colour = row === 0 || at === x + w - 1 ? CLAY[0] : at === x ? CLAY[2] : CLAY[1];
      R(g, at, y + row, 1, 1, colour);
    }
  }
  R(g, mid, y + 2, 1, 1, GOLD[2]);
  R(g, mid - 1, y + 3, 3, 2, GOLD[1]);
  R(g, mid - 2, y + 5, 5, 2, GOLD[1]);
  R(g, mid, y + 3, 1, 4, GOLD[2]);
  R(g, mid, y + 7, 1, 1, GOLD[0]);
}

export function founderBanner(g: Ctx, x: number, y: number, tall: number): void {
  R(g, x, y, 1, 1, GOLD[2]);
  R(g, x, y + 1, 1, tall - 1, BARK[1]);
  R(g, x - 5, y + 1, 11, 1, BARK[2]);
  founderCloth(g, x - 4, y + 2);
}

/** The founder's banner on a short pole of its own, as it flies over their gate sign: the gift card's picture of it. */
export function founderFlag(): Sprite {
  flag.made ??= (() => {
    const { c, g } = makeCanvas(11, 24);
    founderBanner(g, 5, 0, 24);
    return spr(c, 5, 24);
  })();
  return flag.made;
}
const flag: { made: Sprite | null } = { made: null };
