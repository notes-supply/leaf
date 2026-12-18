import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";

export function startLine(y: F.Yard, i: number, recipe: F.Recipe) {
  F.place(y, i, recipe.by, 0);
  y.set[i] = recipe.out;
  recipe.from.forEach((n, a) => {
    for (let count = 0; count < (recipe.need[a] ?? 1); count++) F.put(y.holders, F.holderOf(y, i), n);
  });
}

// One powered line for each repeating recipe. Nothing has reached the depot.
export function fullYard() {
  const raw = F.ALL_ITEMS.filter(F.isRaw);
  const land = bareLand(
    64,
    48,
    raw.map((n, i) => [i + 1, 1, F.itemName(n)]),
    [57, 42],
  );
  const y = F.create({ land, tier: F.TIERS.length });
  raw.forEach((_, i) => F.place(y, F.at(y, i + 1, 1), F.GATHERER, 0));
  let next = 0;
  function space() {
    const i = F.at(y, 3 + (next % 12) * 5, 6 + Math.floor(next / 12) * 5);
    next++;
    return i;
  }
  function supply(kind: F.Kind, n: F.Item) {
    const i = space();
    F.place(y, i, kind, 0);
    F.put(y.holders, F.holderOf(y, i), n);
  }
  const lines = new Map<F.Item, number>();
  for (const recipe of F.RECIPES_N) {
    if (F.ITEM_INFO[recipe.out]?.equipment) continue;
    const i = space();
    startLine(y, i, recipe);
    lines.set(recipe.out, i);
  }
  for (const mix of F.MIXES_N) supply(mix.by, mix.from);
  supply(F.CHARGED.by, F.CHARGED.plain);
  supply(F.REACTOR, F.ROD);
  y.lit.fill(1);
  y.powered = true;
  F.step(y);
  const last = lines.get(F.item("beacon"));
  if (last === undefined) throw new Error("Missing line");
  return { y, last };
}
