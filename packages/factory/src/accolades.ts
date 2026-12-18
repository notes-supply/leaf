import type { AccoladeId } from "@sequoia-leaf/core";

import { CHARGED, ROCKET_OF } from "./launch.ts";
import { yardsOf } from "./outposts.ts";
import { condition, flowAtFull, STATES } from "./status.ts";
import {
  ALL_ITEMS,
  isLoad,
  isMaker,
  isRaw,
  type Item,
  loadHolds,
  locked,
  makersOf,
  NONE,
  REACTOR,
  TIMES_MOST,
  UNPACKER,
} from "./tables.ts";
import { floorPace } from "./wire.ts";
import { type Counts, counts, holderOf, type Yard } from "./yard.ts";

const loads = ALL_ITEMS.flatMap((n) => {
  const load = loadHolds(n);
  return load ? [{ n, thing: load.thing }] : [];
});

/** The same working pieces and positive outputs as the yard's cards. Power and clocks change
 * how much they make, never which goods. Use the tick's powered lists, never rewire for an award. */
function production(y: Yard) {
  const plots = new Map<number, Counts>();
  const needed = counts();
  function add(w: Yard, i: number, plot: number) {
    // A full outlet stops work. Don't walk a blocked belt just to find out why it stopped.
    const k = w.kind[i] ?? NONE;
    const r = holderOf(w, i);
    const h = w.holders;
    if (k !== REACTOR && k !== UNPACKER && h.out[r] !== NONE && (h.more[r] ?? 0) + 1 >= (TIMES_MOST[k] ?? 1)) return;
    const state = STATES[condition(w, i)];
    if (state !== "working" && state !== "giving") return;
    let made = plots.get(plot);
    if (!made) {
      made = counts();
      plots.set(plot, made);
    }
    flowAtFull(w, i, made, needed);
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
 * on the belt and a rocket launches in an instant (the test rocket even retires). */
export function productionFor(catalogue: readonly Item[]) {
  const goods = catalogue.filter(
    (n) => !isLoad(n) && !ROCKET_OF[n] && (!CHARGED.bars.includes(n) || n === CHARGED.gives),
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
