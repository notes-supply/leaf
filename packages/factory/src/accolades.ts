import type { AccoladeId } from "@sequoia-leaf/core";

import { machineRow } from "./joined.ts";
import { fitsOrder } from "./kinds/maker.ts";
import { TROUBLE } from "./kinds/say.ts";
import { CHARGED, ROCKET_OF } from "./launch.ts";
import { yardsOf } from "./outposts.ts";
import { condition, flowAtFull, STATES } from "./status.ts";
import {
  ALL_ITEMS,
  isLoad,
  isMaker,
  isRaw,
  type Item,
  ITEM_INFO,
  loadHolds,
  locked,
  makersOf,
  NONE,
  RECIPE,
  type Recipe,
} from "./tables.ts";
import { floorPace, KIT } from "./wire.ts";
import { type Counts, counts, type Yard } from "./yard.ts";

const loads = ALL_ITEMS.flatMap((n) => {
  const load = loadHolds(n);
  return load ? [{ n, thing: load.thing }] : [];
});

/** A finished batch can be waiting at the outlet or already gone. Between batches the
 * card can guess a different recipe from the parts left over. Count only the one that ran. */
function batch(y: Yard, i: number, r: number): Recipe | null {
  const h = y.holders;
  const set = y.set[i] ?? NONE;
  const out = h.out[r] ?? NONE;
  const last = out !== NONE ? out : (h.last[r] ?? NONE);
  if (last !== NONE) return set === NONE || set === last ? (RECIPE[last] ?? null) : null;

  // A save keeps no last recipe. Work left over with no batch in progress came
  // from a finish. Changing a recipe or abandoning a batch clears that work.
  const recipes = y.wire?.recipes[y.kind[i] ?? NONE] ?? [];
  if (h.also[r] !== NONE) return recipes.find((rec) => rec.also === h.also[r]) ?? null;
  if (!h.work[r]) return null;
  if (set !== NONE) return RECIPE[set] ?? null;
  if (!h.count[r]) return null;
  const copies = y.joined.get(i)?.inputs ?? 1;
  let only: Recipe | null = null;
  for (const rec of recipes) {
    if (!fitsOrder(KIT, y, i, rec, copies)) continue;
    if (only) return null;
    only = rec;
  }
  return only;
}

/** Use the tick's powered lists, never rewire or advance the yard for an award. */
function production(y: Yard) {
  const plots = new Map<number, Counts>();
  const needed = counts();
  function add(w: Yard, i: number, plot: number) {
    const state = STATES[condition(w, i) % TROUBLE];
    if (state === "unpowered") return;
    let previous: Recipe | null = null;
    if (state !== "working" && state !== "giving") {
      const r = machineRow(w, i);
      if (r < 0) return;
      if (isMaker(w.kind[i] ?? NONE)) {
        previous = batch(w, i, r);
        if (!previous) return;
      } else {
        // A finished output, a completed charge or a mix partway round its cycle.
        const h = w.holders;
        if (state !== "blocked" && h.out[r] === NONE && h.last[r] === NONE && !h.mix[r]) return;
      }
    }
    let made = plots.get(plot);
    if (!made) {
      made = counts();
      plots.set(plot, made);
    }
    if (previous) {
      made[previous.out] = 1;
      if (previous.also !== NONE) made[previous.also] = 1;
    } else flowAtFull(w, i, made, needed);
  }
  function read(w: Yard, shell?: number) {
    if (!w.wire) return;
    for (const i of w.wire.work) add(w, i, shell ?? y.land.plot[i] ?? 0);
    for (const i of w.wire.heat.reactors) add(w, i, shell ?? y.land.plot[i] ?? 0);
  }
  read(y);
  for (const f of y.factories.values()) if (floorPace(f) > 0) read(f.floor, y.land.plot[f.tile]);
  for (const made of plots.values()) for (const { n, thing } of loads) if (made[n]) made[thing] = 1;
  return [...plots.values()];
}

/** Compile the recurring goods once per catalogue. A load is its contents, a cell loses bars
 * on the belt when used, gear comes off a bench once and rockets leave the yard. */
export function productionFor(catalogue: readonly Item[]) {
  const goods = catalogue.filter(
    (n) =>
      !isLoad(n) && !ITEM_INFO[n]?.equipment && !ROCKET_OF[n] && (!CHARGED.bars.includes(n) || n === CHARGED.gives),
  );
  const recipes = goods.filter((n) => !isRaw(n) && makersOf(n).length > 0);
  // These goods each need their own working piece, unless a shell contains several or a box gives several.
  const separate = recipes.filter((n) => makersOf(n).every((r) => isMaker(r.by) && r.out === n)).length;
  return (home: Yard, held: readonly string[] = []): AccoladeId[] => {
    if (held.includes("all-on-one-plot") || recipes.some((n) => locked(home.open, { make: n }) !== null)) return [];
    let full = false;
    // A home and an outpost cannot finish each other's catalogue.
    for (const y of yardsOf(home)) {
      if (!y.wire || (!y.factories.size && !y.boxes.size && y.wire.work.length < separate)) continue;
      const plots = production(y);
      if (!goods.every((n) => plots.some((made) => (made[n] ?? 0) > 0))) continue;
      if (plots.some((made) => goods.every((n) => (made[n] ?? 0) > 0))) return ["makes-everything", "all-on-one-plot"];
      full = true;
    }
    return full ? ["makes-everything"] : [];
  };
}

export const productionAwards = productionFor(ALL_ITEMS);
