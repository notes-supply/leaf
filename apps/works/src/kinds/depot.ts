/**
 * The depot on the page: nine tiles of the yard's middle, drawn as one building (`scene.ts`, as land);
 * its card opens the orders, the tier and what has come in, and says what the depot pays.
 */
import { DEPOT_SCALE_TIER, DEPOT_SHARE, DEPOT_SHARES } from "@sequoia-leaf/factory";
import { worldOpen } from "@sequoia-leaf/kit/live.ts";
import { reviewed } from "@sequoia-leaf/kit/shell.ts";

import type { KindPage } from "./kind.ts";

export const depot: KindPage = {
  picture: ({ depot: pic }) => pic,
  standing: {
    more: (_art, p, hands) => [
      { label: "Orders", on: () => hands.panel("orders") },
      ...(p.tier !== null ? [{ label: `Tier ${p.tier}`, on: () => hands.panel("tier") }] : []),
      { label: "Items", on: () => hands.panel("depot") },
      ...(worldOpen() && reviewed("interiors") ? [{ label: "Headquarters", on: hands.headquarters }] : []),
      ...(p.signs
        ? [
            {
              label: "Signs",
              look: "wood sm depot-open-signs",
              on: (b: HTMLButtonElement) => hands.follow("signs:all", b),
            },
          ]
        : []),
    ],
    blocks: (p) => [
      {
        body:
          p.yardTier >= DEPOT_SCALE_TIER
            ? `Each thing that arrives pays ${(DEPOT_SHARES[0] ?? DEPOT_SHARE) * 100}% to ${(DEPOT_SHARES[DEPOT_SHARES.length - 1] ?? 0.4) * 100}% of its worth: more for deeper goods.`
            : `Each thing that arrives pays ${DEPOT_SHARE * 100}% of its worth.`,
      },
    ],
  },
};
