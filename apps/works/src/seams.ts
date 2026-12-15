/**
 * An outpost's seams as the page tells them (`Land.rich`, the rules' `gatheredAt`): which tiles are seams, and what a
 * gatherer standing on a tile gathers there. A gatherer on a seam tile finishes loads of that many; on the same thing's
 * ordinary bed, single things. The ground marks seam tiles (`art/ground.ts`), a gatherer's card says whether it stands
 * on one (`ui/prints.ts`), and the dock's line says so as one is placed (`ui/dock.ts`).
 */
import { isItem, type Item, type Land, NONE, type Plot, richness, seamLoad, type Yard } from "@sequoia-leaf/factory";

/** Whether a tile of a land is a seam: its deposit richer than an ordinary bed. */
export const isSeam = (land: Land, i: number): boolean => (land.deposit[i] ?? NONE) !== NONE && richness(land, i) > 1;

/** Survey each land once. Clearing a plot changes which seams can be worked, never the seams themselves. */
interface Seam {
  size: number;
  all: number;
  plots: Map<Plot, number>;
}

const surveyed = new WeakMap<Land, ReadonlyMap<Item, Seam>>();
function seamsOf(land: Land): ReadonlyMap<Item, Seam> {
  const had = surveyed.get(land);
  if (had) return had;
  const seams = new Map<Item, Seam>();
  if (land.rich !== undefined)
    for (let i = 0; i < land.deposit.length; i++) {
      if (!isSeam(land, i)) continue;
      const thing = land.deposit[i] ?? NONE;
      if (!isItem(thing)) continue;
      const seam = seams.get(thing) ?? { size: richness(land, i), all: 0, plots: new Map<Plot, number>() };
      seam.all++;
      const plot = land.plots[land.plot[i] ?? -1]?.plot;
      if (plot !== undefined) seam.plots.set(plot, (seam.plots.get(plot) ?? 0) + 1);
      seams.set(thing, seam);
    }
  surveyed.set(land, seams);
  return seams;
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
  const load = seamsOf(land).get(thing)?.size;
  return load === undefined ? null : { thing, on: false, load };
}

/** A yard's seams of one thing: those on plots it owns (to work now), and all of them on its land. */
export interface SeamCount {
  readonly thing: Item;
  readonly load: Item | null;
  readonly now: number;
  readonly all: number;
}

/** A yard's seams by thing, in the things' order: none on a land with none (a home). */
export function seamCounts(y: Pick<Yard, "land" | "plots">): SeamCount[] {
  return [...seamsOf(y.land)]
    .toSorted(([a], [b]) => a - b)
    .map(([thing, seam]) => ({
      thing,
      load: seamLoad(thing, seam.size),
      now: y.plots.reduce((n, plot) => n + (seam.plots.get(plot) ?? 0), 0),
      all: seam.all,
    }));
}
