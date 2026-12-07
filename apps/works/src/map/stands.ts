/**
 * What stands on the land as the near view has it (`art/country/dressing.ts`: a redwood's trunk, what
 * grows on a tile), a byte a tile, for the far rungs to draw smaller (`looks.ts`): so far and near agree
 * on where the wood is, where the thickets and reeds are, and where the boulders lie.
 */
import type { Land, Plan } from "@sequoia-leaf/land";

import { growthAt, trunkOn } from "../art/country/dressing.ts";
import { Patch } from "../art/country/patch.ts";

/** What stands on a tile, as its byte: nothing, a redwood's trunk, undergrowth, reeds, boulders; and a site's wild plot's undergrowth, a bush a tile across as the near view lays it (`sites.ts`). */
export const STAND = { none: 0, trunk: 1, under: 2, reeds: 3, boulders: 4, growth: 5 } as const;

const OF: Readonly<Record<string, number>> = { under: STAND.under, reeds: STAND.reeds, boulders: STAND.boulders };

/** What stands on each tile of a box of tiles (`w` by `h` from `tx0`, `ty0`), row by row. */
export function standsIn(land: Land, plan: Plan, tx0: number, ty0: number, w: number, h: number): Uint8Array {
  const p = new Patch(land, plan, tx0 - 1, ty0 - 1, w + 2, h + 2);
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [tx, ty] = [tx0 + i, ty0 + j];
      out[j * w + i] = trunkOn(p, tx, ty) ? STAND.trunk : (OF[growthAt(p, tx, ty)?.list ?? ""] ?? STAND.none);
    }
  return out;
}
