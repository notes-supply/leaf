import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { glow } from "../art/glow.ts";

/** A lamp hung from the rafters on a chain. */
export function pendant(g: Ctx, x: number, y: number): void {
  R(g, x - 1, -82, 2, y + 82, INK);
  for (let z = y - 5; z > -80; z -= 4) R(g, x, z, 1, 2, "#c88149");
  R(g, x - 3, y - 8, 6, 14, INK);
  R(g, x - 5, y - 5, 10, 10, INK);
  R(g, x - 4, y - 4, 8, 8, GOLD[0]);
  R(g, x - 3, y - 3, 6, 6, "#fff293");
  R(g, x - 2, y - 3, 4, 5, "#ffffd5");
  R(g, x - 7, y - 5, 14, 2, INK);
  R(g, x - 6, y - 6, 12, 2, "#2a545a");
  R(g, x - 4, y - 7, 8, 2, "#42817c");
  R(g, x - 2, y - 8, 4, 2, GOLD[0]);
  R(g, x - 5, y - 5, 10, 1, GOLD[1]);
  R(g, x - 3, y + 4, 6, 1, GOLD[2]);
  glow(g, x, y, 32, "#ffb43183");
}
