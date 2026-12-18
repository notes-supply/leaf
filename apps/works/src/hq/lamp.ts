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
  R(g, x - 1, y - 10, 3, 3, INK);
  // A tin shade, dented on the left where it was knocked once, so it hangs a little askew.
  R(g, x - 4, y - 8, 9, 2, INK);
  R(g, x - 8, y - 6, 17, 6, INK);
  R(g, x - 3, y - 7, 7, 1, BARK[3]);
  R(g, x - 7, y - 5, 15, 4, BARK[2]);
  R(g, x - 7, y - 5, 15, 1, BARK[4]);
  R(g, x - 6, y - 4, 3, 1, BARK[1]);
  R(g, x - 9, y - 1, 19, 2, INK);
  R(g, x - 8, y - 1, 17, 1, BARK[3]);
  R(g, x - 4, y + 1, 9, 4, INK);
  R(g, x - 3, y + 1, 7, 3, GOLD[2]);
  R(g, x - 2, y + 1, 4, 2, CREAM);
  glow(g, x, y + 3, 44, GOLD[1] + "8c");
}
