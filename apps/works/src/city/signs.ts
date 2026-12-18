import { PLACES } from "@sequoia-leaf/core/places.ts";
import { BARK, CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Store } from "@sequoia-leaf/world/city";

import { CLAY } from "../art/pal.ts";

export const emblem = (trade: Store) => bitmap(PLACES[trade].sign.emblem, { w: CREAM, k: INK, y: GOLD[1], o: CLAY[1] });

export function hanging(g: Ctx, x: number, y: number, trade: Store): void {
  R(g, x - 10, y - 5, 24, 2, BARK[0]);
  for (const d of [-6, 6]) R(g, x + d, y - 4, 1, 6, GOLD[0]);
  R(g, x - 9, y, 19, 15, BARK[0]);
  R(g, x - 8, y + 1, 17, 13, BARK[2]);
  R(g, x - 8, y + 1, 17, 1, BARK[4]);
  g.drawImage(emblem(trade), x - 6, y + 3);
}
