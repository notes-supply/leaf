import type { workplace } from "@sequoia-leaf/country/city/interactions/counters.ts";

import type { KitePage } from "./flight.ts";

export { SHOPS, shopsAt } from "@sequoia-leaf/core/keepers.ts";

export type MarketAt = number | "kites" | null;
export interface MarketView {
  readonly at: MarketAt;
  readonly address: ReturnType<typeof workplace>;
  readonly flight: KitePage | null;
  readonly visit: (at: MarketAt) => void;
}
