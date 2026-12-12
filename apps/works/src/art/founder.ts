/**
 * The founder's banner (a member whose yard was here before the country opened): a cloth of fired clay hung from a
 * crossbar, a gold tree on it and a swallowtail at its foot. It flies over a founder's gate sign (`gate-sign.ts`) and,
 * smaller, from a staff on their pony trap (`trap.ts`). Drawn in the Works' own colours; its edge is the picture's.
 */
import { BARK, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { CLAY, spr, type Sprite } from "./pal.ts";

/**
 * The cloth, `w` across (odd) and `h` down from its top corner at `x`, `y`: a dark hem under its crossbar, lit down its
 * left side, a gold tree on it (a small one on a cloth under 9 across or 11 down, a gold leaf under 7 down), and its foot cut in a
 * swallowtail, through which what is behind it shows.
 */
export function founderCloth(g: Ctx, x: number, y: number, w: number, h: number): void {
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
  if (w >= 9 && h >= 11) {
    // A tall tree of three tiers on its trunk.
    R(g, mid, y + 2, 1, 1, GOLD[2]);
    R(g, mid - 1, y + 3, 3, 2, GOLD[1]);
    R(g, mid - 2, y + 5, 5, 2, GOLD[1]);
    R(g, mid, y + 3, 1, 4, GOLD[2]);
    R(g, mid, y + 7, 1, 1, GOLD[0]);
  } else if (h >= 7) {
    R(g, mid, y + 1, 1, 1, GOLD[2]);
    R(g, mid - 1, y + 2, 3, 2, GOLD[1]);
    R(g, mid, y + 2, 1, 1, GOLD[2]);
    R(g, mid, y + 4, 1, 1, GOLD[0]);
  } else {
    R(g, mid, y + 1, 1, 2, GOLD[1]);
  }
}

/**
 * A staff `tall` down from its gold top at `x`, `y`, with the cloth hung under a crossbar: to the staff's right
 * (`side` 1), as a pennon on a trap's corner, or across it (`side` 0), the staff behind it, as over a gate sign.
 */
export function founderBanner(
  g: Ctx,
  x: number,
  y: number,
  tall: number,
  cloth: { readonly w: number; readonly h: number; readonly side: 0 | 1; readonly sway?: number },
): void {
  R(g, x, y, 1, 1, GOLD[2]);
  R(g, x, y + 1, 1, tall - 1, BARK[1]);
  const left = cloth.side === 1 ? x + 1 : x - (cloth.w >> 1);
  R(g, cloth.side === 1 ? left : left - 1, y + 1, cloth.side === 1 ? cloth.w : cloth.w + 2, 1, BARK[2]);
  founderCloth(g, left + (cloth.sway ?? 0), y + 2, cloth.w, cloth.h);
}

/** The founder's banner on a short pole of its own, as it flies over their gate sign: the gift card's picture of it. */
export function founderFlag(): Sprite {
  flag.made ??= (() => {
    const { c, g } = makeCanvas(11, 24);
    founderBanner(g, 5, 0, 24, { w: 9, h: 12, side: 0 });
    return spr(c, 5, 24);
  })();
  return flag.made;
}
const flag: { made: Sprite | null } = { made: null };
