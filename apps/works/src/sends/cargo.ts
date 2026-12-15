/** The things on one route, in the dock, aboard and at the far end. */
import {
  ARRIVED,
  CART_HOLDS,
  isItem,
  type Item,
  NONE,
  ringSize,
  type Route,
  townAsks,
  townBuilds,
  WAITING,
  type Yard,
} from "@sequoia-leaf/factory";

import { cartValue } from "./prices.ts";

export interface Freight {
  readonly item: Item;
  readonly waiting: number;
  readonly aboard: number;
  readonly arrived: number;
}

interface Kept {
  readonly heads: Uint8Array;
  readonly sizes: Uint8Array;
  readonly carts: number;
  tick: number;
  readonly goods: Freight[];
}

const saved = new WeakMap<Route, Kept>();

/** A ring only changes by pushing or shifting. Between handoffs compare the short list of
 * heads and sizes, never all the items on a road every time a card is measured. */
export function freight(r: Route, tick: number): readonly Freight[] {
  const was = saved.get(r);
  if (
    was &&
    tick >= was.tick &&
    tick - was.tick <= 1 &&
    was.carts === r.carts &&
    r.heads.every((v, i) => was.heads[i] === v) &&
    r.sizes.every((v, i) => was.sizes[i] === v)
  ) {
    was.tick = tick;
    return was.goods;
  }
  const by = new Map<Item, { item: Item; waiting: number; aboard: number; arrived: number }>();
  function count(q: number, where: "waiting" | "aboard" | "arrived") {
    const start = r.heads[q] ?? 0;
    for (let n = 0; n < ringSize(r, q); n++) {
      const item = r.rings[q * CART_HOLDS + ((start + n) % CART_HOLDS)] ?? NONE;
      if (!isItem(item)) continue;
      const row = by.get(item) ?? { item, waiting: 0, aboard: 0, arrived: 0 };
      row[where]++;
      by.set(item, row);
    }
  }
  count(WAITING, "waiting");
  for (let q = 1; q <= r.carts; q++) count(q, "aboard");
  count(ARRIVED, "arrived");
  const goods = [...by.values()];
  saved.set(r, { tick, heads: r.heads.slice(), sizes: r.sizes.slice(), carts: r.carts, goods });
  return goods;
}

/** Give today's price once for the goods on the dock and on the road together.
 * Splitting them would use the member's remaining share of the order twice. */
export function selling(home: Yard, town: number, goods: readonly Freight[]) {
  return goods.map(({ item, waiting, aboard }) => ({
    item,
    count: waiting + aboard,
    half: !townAsks(home, town, item) && !townBuilds(home, town, item),
    price: cartValue(home, town, item, waiting + aboard).total,
  }));
}
