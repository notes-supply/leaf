import { arrivalOf, buildsOfKind, type Item, itemNamed, LOADING, TOWN_BUILDS } from "@sequoia-leaf/factory";
import type { Town } from "@sequoia-leaf/world";

import { machineMention } from "../ui/refs.ts";
import type { Purpose } from "../ui/relations.ts";

/** A town by its place in the world's list (Offer.town). A dock may have no good yet. */
export const townBuyers: { open(town: number, item?: Item): void } = { open: () => undefined };

const dock = machineMention(LOADING);
export const townPurpose: Purpose = {
  what: `Sell goods from a ${dock.name}.`,
  mentions: [dock],
  next: "",
};

/** The list Leaf sends the yard, including towns reached before choosing a home. Prices in thousandths of a Coin. */
export function buildingGoods(town: Town, tier: number) {
  return buildsOfKind(town.kind).flatMap((name) => {
    const item = itemNamed(name);
    return item === null ? [] : [{ item, each: arrivalOf(item, tier) * TOWN_BUILDS.pays }];
  });
}
