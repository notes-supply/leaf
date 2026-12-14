/** A deck's ground belongs to the project, without a claim or a land record in the country.
 * Only the immutable layout is shared. Each member builds their own outpost on it. */
import type { Deck } from "./content/projects.ts";
import { type Land, landOf, YARD_PLOT } from "./land.ts";
import { item, NONE } from "./tables.ts";

const decks = new Map<number, Land>();

export function deckLand(d: Deck): Land {
  const known = decks.get(d.site);
  if (known) return known;
  const { width: w, height: h } = d;
  const deposit = new Uint8Array(w * h).fill(NONE);
  for (const [x, y] of d.spots) deposit[y * w + x] = item(d.gives);
  const land = landOf({
    w,
    h,
    deposit,
    water: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
    plot: new Uint8Array(w * h),
    plots: [{ id: YARD_PLOT, name: d.name, why: d.source, price: 0, ring: 0, step: 0 }],
    depot: [Math.floor(w / 2), Math.floor(h / 2)],
  });
  decks.set(d.site, land);
  return land;
}
