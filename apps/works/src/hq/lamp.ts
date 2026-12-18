import { BARK, CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { glow } from "../art/glow.ts";

/** A lamp hung from the beam on a chain: a dented tin shade over one warm bulb. */
export function pendant(g: Ctx, x: number, y: number): void {
  for (let z = -80; z < y - 7; z += 3) {
    R(g, x, z, 1, 2, BARK[0]);
    R(g, x, z + 2, 1, 1, BARK[2]);
  }
  R(g, x - 1, y - 9, 3, 2, INK);
  // The shade: wider on the left where it was knocked once, so it hangs a little askew.
  R(g, x - 7, y - 7, 15, 6, INK);
  R(g, x - 6, y - 6, 13, 4, BARK[2]);
  R(g, x - 6, y - 6, 13, 1, BARK[3]);
  R(g, x - 4, y - 7, 8, 1, BARK[1]);
  R(g, x - 5, y - 5, 2, 1, BARK[1]);
  R(g, x - 7, y - 2, 15, 1, INK);
  R(g, x - 4, y - 1, 9, 3, INK);
  R(g, x - 3, y - 1, 7, 2, GOLD[2]);
  R(g, x - 2, y - 1, 3, 1, CREAM);
  glow(g, x, y + 2, 30, GOLD[1] + "80");
}
