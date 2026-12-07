/**
 * A land's own art (its redwoods and undergrowth), kept by the land: made a few trees at a time over
 * the frames while each has time (`artOf`), for a neighbour's yard held still, a free site's land, and
 * a yard of yours drawn beside the one you build in (`yours.ts`); and kept as the art the page already
 * had (`keepLandArt`) when the yard that ran is drawn beside another, so nothing of it is made again.
 */
import type { Land } from "@sequoia-leaf/factory";

import { landArt } from "../art/index.ts";
import type { LandArt } from "./drawn.ts";

/** A land's own art on its way, kept by the land: a new still of a yard on it is drawn at once. */
interface Making {
  readonly steps: Generator<void, LandArt>;
  art: LandArt | null;
}
const making = new WeakMap<Land, Making>();

/** A land's own art, made a step a tree while the frame has time (`until`): a step taken is never lost; null till it is whole. */
export function artOf(land: Land, until: number): LandArt | null {
  const m = making.get(land) ?? { steps: landArt(land), art: null };
  making.set(land, m);
  while (m.art === null && performance.now() < until) {
    const r = m.steps.next();
    if (r.done) m.art = r.value;
  }
  return m.art;
}

/** A land's own art that the page has made already (the yard that ran, drawn now beside another): kept as it is. */
export function keepLandArt(land: Land, art: LandArt): void {
  const had = making.get(land);
  if (had?.art) return;
  had?.steps.return(art);
  making.set(land, { steps: landArt(land), art });
}
