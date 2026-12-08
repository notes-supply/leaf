import { BASE_BOONS } from "../boons.ts";
import type { Rarity } from "../catalog.ts";
import { BASE_FIGURES, type FigureId } from "../figures.ts";
import { BASE_ITEMS } from "../items.ts";
import type { Arrival, Patch } from "../patch.ts";
import { BASE_TRAITS } from "../traits.ts";

const PRIZES: readonly (readonly [Rarity, readonly FigureId[]])[] = [
  ["Leafkin", ["emberkit", "mossmote", "moth", "worm", "finch", "crab7", "barrowgnome"]],
  ["Sapling", ["kettle", "slug", "glorp", "chickaree", "jay", "crab12", "lanterngnome"]],
  ["Sprite", ["leafling", "cindernewt", "drizzlefrog", "rock", "bushgnome", "crab23"]],
  ["Dryad", ["badger", "fogowl", "heron"]],
  ["Druid", ["crab40", "apothecary"]],
  ["Treant", ["greg", "whitefox", "hearthcat"]],
  ["Yggdrasil", ["banner-1"]],
];

function arrivals(): Partial<Record<FigureId, Arrival>> {
  const out: Partial<Record<FigureId, Arrival>> = {};
  for (const [prize, ids] of PRIZES) {
    for (const id of ids) {
      const spec = BASE_FIGURES[id];
      if (!spec) throw new Error(`The base has no figure ${id} to give as a prize`);
      out[id] = { ...spec, prize };
    }
  }
  return out;
}

export const BASE: Patch = {
  release: "base",
  figures: { add: arrivals() },
  traits: { add: BASE_TRAITS },
  items: { add: BASE_ITEMS },
  boons: { add: BASE_BOONS },
};
