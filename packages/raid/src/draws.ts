import { pick, shuffled, type Stream, weighted } from "@sequoia-leaf/core";

import { available, catalogOf } from "./content/catalog.ts";
import { type FigureId, TIERS } from "./content/figures.ts";
import type { Era } from "./content/releases.ts";
import { ECONOMY } from "./content/rooms.ts";
import type { Way } from "./content/ways.ts";
import { type Holding, stallOdds, stallPool } from "./own.ts";

type Drawing = Stream & Holding & { readonly era: Era; readonly way: Way; readonly level: number };

export const starters = (run: Stream & { readonly era: Era }): FigureId[] =>
  shuffled(run, available(catalogOf(run), { for: "starter" })).slice(0, ECONOMY.starters);

export function drawOffer(run: Drawing): FigureId | null {
  const tier = TIERS[weighted(run, stallOdds(run))];
  const pool = tier === undefined ? [] : stallPool(run, tier);
  return pool.length > 0 ? pick(run, pool) : null;
}
