/**
 * What the history is made under (`history.ts`): its revision and each land its entries were
 * made on. A history kept under another stamp is not read, alike on the page and on Leaf, so what an
 * entry would put back, and what it would cost, are always the rules' and the land's it was made under.
 */
import { fromMacro } from "@sequoia-leaf/core";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts" with { type: "macro" };

import type { Land } from "./land.ts";
import { type Steps, together } from "./steps.ts";
import type { Yard } from "./yard.ts";

/** The version of the Works' rules this was built with: the one the page and Leaf compare, and a design is measured under (`designs.ts`). */
export const RULES = fromMacro("rulesVersions", () => rulesVersions()).works;

// Keep the stamp used by the last Undo-only release. Unrelated edits to the simulation must not
// empty a player's history. Change this when the settings or prices an entry restores become incompatible.
const HISTORY_RULES = "076eb38f07a0e0";

/** Each land's stamp, worked out once. */
const STAMPS = new WeakMap<Land, string>();

/**
 * What a yard's history is made under: the history revision and 32 bits of the land (its size, its
 * ground, water, redwoods and plots, and the depot). A yard read under another has no history.
 */
export function stampOf(land: Land): string {
  return together(stampSteps(land));
}

function* stampSteps(land: Land): Steps<string> {
  const known = STAMPS.get(land);
  if (known !== undefined) return known;
  let h = 0x811c9dc5 | 0;
  const mix = (v: number): void => {
    h = Math.imul(h ^ v, 0x01000193);
  };
  for (const v of [land.w, land.h, ...land.depot]) mix(v);
  for (const a of [land.deposit, land.water, land.ford, land.tree, land.plot]) {
    for (let i = 0; i < a.length; i++) mix(a[i] ?? 0);
    yield;
  }
  for (const p of land.plots) for (const v of [p.plot, p.price, p.x, p.y, p.w, p.h]) mix(v);
  const stamp = `${HISTORY_RULES}.${(h >>> 0).toString(36)}`;
  STAMPS.set(land, stamp);
  return stamp;
}

/**
 * What the player's history is made under (`stampOf`): the home's land's stamp, and for each outpost
 * its site and its land's, so that a history outlives none of the lands its entries were made on.
 * A state of one yard is stamped as its land is.
 */
export function* stampsOf(y: Yard): Steps<string> {
  const stamps = [yield* stampSteps(y.land)];
  for (const o of y.outposts) stamps.push(`${o.site}:${yield* stampSteps(o.land)}`);
  return stamps.join(",");
}
