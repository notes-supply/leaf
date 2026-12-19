import { POST_RUNS } from "@sequoia-leaf/core";
import type { workplace } from "@sequoia-leaf/country/city/interactions/counters.ts";
import type { Town } from "@sequoia-leaf/world";

import type { KitePage } from "./flight.ts";
import type { Counter } from "./keeper.ts";

export { SHOPS, shopsAt } from "@sequoia-leaf/core/keepers.ts";

export const stampInk = (sent: number) => (sent >= POST_RUNS ? "gold" : sent > 0 ? "colour" : "empty");

export type MarketAt = number | "kites" | null;
export interface MarketView {
  readonly at: MarketAt;
  readonly address: ReturnType<typeof workplace>;
  readonly flight: KitePage | null;
  readonly stamp: number | null;
  readonly towns: readonly Town[];
  readonly sent: readonly number[];
  readonly counter: Counter | null;
  readonly help: ((open: boolean) => void) | null;
  readonly visit: (at: MarketAt) => void;
}
