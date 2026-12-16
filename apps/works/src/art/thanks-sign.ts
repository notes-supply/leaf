import { BARK, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { founderCloth } from "./founder.ts";

/** One sheet tacked up between the windows, with the same folded corner as the letter you open. */
export function thanksSign() {
  const { c, g } = makeCanvas(88, 52);
  R(g, 2, 4, 84, 48, "#24132363");
  R(g, 0, 0, 88, 48, INK);
  R(g, 1, 1, 86, 46, BARK[2]);
  R(g, 1, 1, 86, 1, GOLD[0]);
  R(g, 2, 2, 84, 2, BARK[4]);
  R(g, 3, 4, 82, 39, BARK[0]);
  R(g, 2, 44, 84, 1, BARK[4]);
  R(g, 6, 6, 76, 35, PAPER[1]);
  R(g, 6, 6, 76, 1, CREAM);
  R(g, 7, 7, 74, 32, PAPER[2]);
  for (let i = 0; i < 7; i++) {
    R(g, 75, 34 + i, 7 - i, 1, PAPER[0]);
    R(g, 82 - i, 34 + i, i, 1, BARK[0]);
  }
  for (const x of [10, 77]) {
    R(g, x - 1, 8, 4, 4, BARK[1]);
    R(g, x, 8, 2, 3, GOLD[0]);
    R(g, x, 8, 2, 1, CREAM);
  }
  write(g, "Thank you!", 44, 12, { px: 1, colour: INK, align: "center", shadow: false });
  for (const x of [15, 54])
    for (const [i, length] of [19, 16, 20, 12].entries()) R(g, x, 24 + i * 3, length, 1, PAPER[0]);
  founderCloth(g, 39, 23, 11, 13);
  return c;
}
