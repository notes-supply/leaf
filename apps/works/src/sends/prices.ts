/** A cart priced as if it reached the square now. The guild bonus comes later. */
import {
  arrivalOf,
  CART_HOLDS,
  gaveTo,
  type Item,
  loadHolds,
  MILLI,
  TOWN_BUILDS,
  townAsks,
  townBuilds,
  townSells,
  type Yard,
} from "@sequoia-leaf/factory";
import { exact, whole } from "@sequoia-leaf/kit/say.ts";

/** As in deliver, the depot buys the contents of a packed load. All sums stay in thousandths. */
function sale(home: Yard, town: number, item: Item): number {
  const tier = home.open.tier;
  const builds = townBuilds(home, town, item);
  if (!builds && !townAsks(home, town, item)) return townSells(item, tier);
  const load = loadHolds(item);
  const paid = load ? load.n * arrivalOf(load.thing, tier) : arrivalOf(item, tier);
  return builds ? paid + arrivalOf(item, tier) * (TOWN_BUILDS.pays - 1) : paid;
}

/** Only the part up to the member's cap counts for the order. The rest sells on the same cart. */
export function cartValue(home: Yard, town: number, item: Item, count = CART_HOLDS) {
  const order = home.towns.orders[town];
  const left =
    order && (order.want[item] ?? 0) > 0
      ? Math.max(0, (order.cap[item] ?? 0) - (gaveTo(home, town, order.n)[item] ?? 0))
      : 0;
  const ordered = Math.min(count, left);
  const each = sale(home, town, item);
  return { left, ordered, each, total: ordered * MILLI + (count - ordered) * each };
}

export type Sale = ReturnType<typeof cartValue> & {
  readonly item: Item;
  readonly onLine: boolean;
  readonly building: boolean;
};

/** Price what's waiting at the mouth first, including goods the town did not ask for.
 * A good on both lists still has one price for the whole cart. */
export function cartSales(home: Yard, town: number, line: readonly Item[], wants: readonly Item[]): Sale[] {
  const building = home.towns.builds?.[town] ?? [];
  const goods: Sale[] = [];
  for (const item of new Set([...line, ...wants, ...building]))
    goods.push({
      item,
      onLine: line.includes(item),
      building: building.includes(item),
      ...cartValue(home, town, item),
    });
  return goods;
}

/** A fractional price is a price too. coinsText rounds it to a whole Coin. */
export const paid = (milli: number): string => (milli === MILLI ? "1 Coin" : `${exact(milli / MILLI)} Coins`);

/** The same good can earn two prices on one trip when the order fills. */
export function unitPrice({ ordered, each }: ReturnType<typeof cartValue>, count: number): string {
  if (ordered > 0 && ordered < count) return `${whole(ordered)} at ${paid(MILLI)}, then ${paid(each)} each`;
  return `${paid(ordered ? MILLI : each)} each`;
}
