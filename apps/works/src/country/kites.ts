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
  readonly tail: "Glass" | "Brass";
}

const count = (goods: Readonly<Record<string, number>> = {}) => Object.values(goods).reduce((a, b) => a + b, 0);

export function townKite(town: Town, marks: number, board: Board | undefined): Kite | null {
  if (!marks) return null;
  const cut = town.kind === "open" ? (town.id % 2 ? "Fox" : "Hare") : cuts[town.kind];
  const orders = board?.orderGoods ?? count(board?.order?.given);
  const building = count(board?.built?.all);
  const tail = orders >= building ? "Brass" : "Glass";
  return { town: town.id, cut, n: marks, tail };
}

export const stowaway = (kite: Kite) => kite.n > 1 && kite.n % 7 === kite.town % 7;
