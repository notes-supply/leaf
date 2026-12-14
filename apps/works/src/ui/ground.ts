/** The Land list, a plot's card and an item's sources read the same tiles. Buying a plot
 * changes who holds it, never what's in it. Count the ground just once for each land. */
import { isItem, type Item, type Land } from "@sequoia-leaf/factory";

import { isSeam } from "../seams.ts";

interface Ground {
  readonly ground: readonly (readonly [Item, number])[];
  readonly seams: readonly (readonly [Item, number])[];
  readonly stream: number | null;
}

const counted = new WeakMap<Land, readonly Ground[]>();

export function groundOf(land: Land): readonly Ground[] {
  const known = counted.get(land);
  if (known) return known;
  const counts = land.plots.map((): { ground: Map<Item, number>; seams: Map<Item, number>; stream: number | null } => ({
    ground: new Map<Item, number>(),
    seams: new Map<Item, number>(),
    stream: null,
  }));
  land.plot.forEach((p, i) => {
    const at = counts[p];
    if (!at) return;
    if (land.water[i] === 1) at.stream ??= i;
    const k = land.deposit[i];
    if (k === undefined || !isItem(k)) return;
    at.ground.set(k, (at.ground.get(k) ?? 0) + 1);
    if (isSeam(land, i)) at.seams.set(k, (at.seams.get(k) ?? 0) + 1);
  });
  const plots = counts.map(({ ground, seams, stream }) => ({ ground: [...ground], seams: [...seams], stream }));
  counted.set(land, plots);
  return plots;
}
