/** The same silk on the sign, over the square and on a rider's print. The cut is
 * local to the town. Its tail follows what has brought in the most marks so far. */
import { POST } from "@sequoia-leaf/core";
import { kiteBook } from "@sequoia-leaf/core/kites.ts";
import type { Town } from "@sequoia-leaf/world";

import type { Board } from "./card.ts";

const cuts = {
  capital: "Owl",
  harbour: "Whale",
  crossing: "Carp",
  hills: "Swallow",
  "wood-edge": "Moth",
} as const;

export interface Kite {
  readonly town: number;
  readonly cut: (typeof cuts)[keyof typeof cuts] | "Fox" | "Hare";
  readonly n: number;
  readonly tail: "Glass" | "Paper" | "Brass";
}

const count = (goods: Readonly<Record<string, number>> = {}) => Object.values(goods).reduce((a, b) => a + b, 0);

export function townKite(town: Town, marks: number, board: Board | undefined, received: number): Kite | null {
  const { last } = kiteBook(marks);
  if (!last) return null;
  const cut = town.kind === "open" ? (town.id % 2 ? "Fox" : "Hare") : cuts[town.kind];
  const orders =
    (board?.orderGoods ?? count(board?.order?.given)) / POST.goodsPerMark + (board?.filled ?? 0) * POST.marksPerOrder;
  const building = count(board?.built?.all) / POST.goodsPerMark;
  const tail = received >= Math.max(orders, building) ? "Paper" : orders >= building ? "Brass" : "Glass";
  return { town: town.id, cut, n: last, tail };
}

export const stowaway = (kite: Kite) => kite.n > 1 && kite.n % 7 === kite.town % 7;
