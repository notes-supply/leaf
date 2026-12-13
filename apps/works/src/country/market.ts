import { POST_RUNS } from "@sequoia-leaf/core";
import type { Town } from "@sequoia-leaf/world";

import type { Counter } from "./keeper.ts";

export { SHOPS, shopsAt } from "@sequoia-leaf/core/keepers.ts";

export const stampInk = (sent: number) => (sent >= POST_RUNS ? "gold" : sent > 0 ? "colour" : "empty");

export interface MarketView {
  readonly at: number | null;
  readonly plots: number;
  readonly stamp: number | null;
  readonly towns: readonly Town[];
  readonly sent: readonly number[];
  readonly counter: Counter | null;
  readonly help: ((open: boolean) => void) | null;
  readonly visit: (at: number | null) => void;
}
