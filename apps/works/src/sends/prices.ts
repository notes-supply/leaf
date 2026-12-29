import {
  arrivalOf,
  CART_HOLDS,
  type Item,
  MILLI,
  TOWN_BUILDS,
  townBuilds,
  townSells,
  type Yard,
} from "@sequoia-leaf/factory";
import { exact } from "@sequoia-leaf/kit/say.ts";

export function cartValue(home: Yard, town: number, item: Item, count = CART_HOLDS) {
  const each = townBuilds(home, town, item)
    ? arrivalOf(item, home.open.tier) * TOWN_BUILDS.pays
    : townSells(item, home.open.tier);
  return { each, total: count * each };
}

export type Sale = ReturnType<typeof cartValue> & {
  readonly item: Item;
  readonly onLine: boolean;
};

export function cartSales(home: Yard, town: number, line: readonly Item[]): Sale[] {
  const building = home.towns.builds?.[town] ?? [];
  const goods: Sale[] = [];
  for (const item of new Set([...line, ...building]))
    goods.push({
      item,
      onLine: line.includes(item),
      ...cartValue(home, town, item),
    });
  return goods;
}

/** A fractional price is a price too. coinsText rounds it to a whole Coin. */
export const paid = (milli: number): string => (milli === MILLI ? "1 Coin" : `${exact(milli / MILLI)} Coins`);
