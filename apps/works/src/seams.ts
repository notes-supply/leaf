/**
 * An outpost's seams as the page tells them (`Land.rich`, the rules' `gatheredAt`): which tiles are seams, and what a
 * gatherer standing on a tile gathers there. A gatherer on a seam tile finishes loads of that many; on the same thing's
 * ordinary bed, single things. The ground marks seam tiles (`art/ground.ts`), a gatherer's card says whether it stands
 * on one (`ui/prints.ts`), and the dock's line says so as one is placed (`ui/dock.ts`).
 */
import { isItem, type Item, type Land, NONE, richness, type Yard } from "@sequoia-leaf/factory";

/** Whether a tile of a land is a seam: its deposit richer than an ordinary bed. */
export const isSeam = (land: Land, i: number): boolean => (land.deposit[i] ?? NONE) !== NONE && richness(land, i) > 1;

/** Each land's seams by thing: how many a load holds there; none for a thing it has no seam of. */
const loadsOf = new WeakMap<Land, ReadonlyMap<number, number>>();
function seamLoads(land: Land): ReadonlyMap<number, number> {
  const had = loadsOf.get(land);
  if (had !== undefined) return had;
  const loads = new Map<number, number>();
  if (land.rich !== undefined)
    for (let i = 0; i < land.deposit.length; i++)
      if (isSeam(land, i)) loads.set(land.deposit[i] ?? NONE, richness(land, i));
  loadsOf.set(land, loads);
  return loads;
}

/** A gatherer's tile as seams go: the thing under it, whether it is a seam, and how many a load of it holds on this land's seams. */
export interface SeamAt {
  readonly thing: Item;
  readonly on: boolean;
  readonly load: number;
}

/** Tile `i` of a land as seams go: none where nothing lies, or the land has no seam of what lies there. */
export function seamAt(land: Land, i: number): SeamAt | null {
  const thing = land.deposit[i] ?? NONE;
  if (!isItem(thing)) return null;
  if (isSeam(land, i)) return { thing, on: true, load: richness(land, i) };
  const load = seamLoads(land).get(thing);
  return load === undefined ? null : { thing, on: false, load };
}

/** A yard's seams of one thing: those on plots it owns (to work now), and all of them on its land. */
export interface SeamCount {
  readonly thing: Item;
  readonly now: number;
  readonly all: number;
}

/** A yard's seams by thing, in the things' order: none on a land with none (a home). */
export function seamCounts(y: Pick<Yard, "land" | "plots">): SeamCount[] {
  const { land } = y;
  const counts = new Map<Item, { now: number; all: number }>();
  for (let i = 0; i < land.deposit.length; i++) {
    if (!isSeam(land, i)) continue;
    const thing = land.deposit[i] ?? NONE;
    if (!isItem(thing)) continue;
    const c = counts.get(thing) ?? { now: 0, all: 0 };
    const plot = land.plots[land.plot[i] ?? -1]?.plot;
    counts.set(thing, { now: c.now + (plot !== undefined && y.plots.includes(plot) ? 1 : 0), all: c.all + 1 });
  }
  return [...counts].toSorted(([a], [b]) => a - b).map(([thing, c]) => ({ thing, now: c.now, all: c.all }));
}
