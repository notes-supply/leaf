import type { KeeperJob, Trade } from "./keepers/kind.ts";
import * as trades from "./keepers/list.ts";
import type { Store } from "./places/kind.ts";
import { postGoods, postMarks } from "./post.ts";

export { type KeeperJob, turn } from "./keepers/kind.ts";
export const SHOPS: readonly Trade[] = Object.values(trades).toSorted((a, b) => a.shop - b.shop);
for (const [i, t] of SHOPS.entries()) {
  if (t.shop !== i || t.at <= (SHOPS[i - 1]?.at ?? 0))
    throw Error("Market addresses and marks must be in opening order");
}

export const FULL_STREET = SHOPS[SHOPS.length - 1]?.at ?? 0;

export interface ShopSign {
  readonly town: number;
  readonly shop: number;
}

export interface Work extends ShopSign {
  readonly moves: readonly number[];
}
export function hostedAt(store: Store, floor: number) {
  return SHOPS.find((t) => t.where.some(([place, level]) => place === store && level === floor));
}
export interface Signs {
  readonly earned: readonly ShopSign[];
  readonly hung: ShopSign | null;
}

export const sameSign = (a: ShopSign | null, b: ShopSign | null): boolean =>
  a === b || (a !== null && b !== null && a.town === b.town && a.shop === b.shop);

type Goods = Readonly<Record<string, number>>;
const goods = (xs: Goods = {}) => Object.values(xs).reduce((a, b) => a + b, 0);

interface Deliveries {
  readonly built?: { readonly all: Goods };
  readonly streetCredit?: number;
  readonly orderGoods?: number;
  readonly order: { readonly given: Goods } | null;
}

/** Older boards tell us only the current order. */
const ordered = (board?: Deliveries) => board?.orderGoods ?? goods(board?.order?.given);

/** Goods in the street, including the credit that kept every existing mark at the change. */
const delivered = (board?: Deliveries) => goods(board?.built?.all) + ordered(board) + (board?.streetCredit ?? 0);

/** The same marks open a shop on the map and at its counter. */
export function marksAt(board: Deliveries | undefined, received: number): number {
  return postMarks(received, delivered(board));
}

/** The next mark can be closer than the next shop. */
export function nextMark(board?: Deliveries): number {
  const total = delivered(board);
  return postGoods(postMarks(0, total) + 1) - total;
}

export function shopsAt(marks: number): number {
  let n = 0;
  for (const shop of SHOPS) {
    if (marks < shop.at) break;
    n++;
  }
  return n;
}

/** A player can experiment and start over. Leaf checks the actual presses, never a claimed result. */
export const MOST_MOVES = 96;

export function keeperJob({ town, shop }: ShopSign, moves: readonly number[]): KeeperJob | null {
  const trade = SHOPS[shop];
  if (!trade || !Number.isSafeInteger(town) || town < 0 || moves.length > MOST_MOVES) return null;
  const job = trade.play(town, moves);
  if (!job || !moves.every((m) => Number.isSafeInteger(m) && m >= 0 && m < job.keys.length)) return null;
  return job;
}
