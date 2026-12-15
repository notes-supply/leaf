/** The deposits and outgoing carts of a gate you hold. A road to a town always starts at Home. */
import { type Yard, yardAt } from "@sequoia-leaf/factory";

import { type SeamCount, seamCounts } from "../seams.ts";
import type { Ends } from "../sends/ends.ts";
import { endsOf } from "../sends/trip.ts";
import { worldKnown } from "../world-known.ts";

export interface Freight {
  readonly seams: readonly SeamCount[];
  readonly routes: readonly (Ends & { readonly id: number })[];
}

// A new plot or a moved dock changes this card. A load on the road does not.
const known = new WeakMap<Yard, { home: number; yard: number; world: typeof worldKnown.now; freight: Freight }>();

export function freightAt(home: Yard, site: number): Freight | null {
  const y = yardAt(home, site);
  if (!y || y === home) return null;
  const kept = known.get(y);
  if (kept && kept.home === home.rev && kept.yard === y.rev && kept.world === worldKnown.now) return kept.freight;
  const routes = home.routes.flatMap((r) => {
    const ends = r.from === site ? endsOf(home, r) : null;
    return ends ? [{ id: r.id, ...ends }] : [];
  });
  const freight = { seams: seamCounts(y), routes };
  known.set(y, { home: home.rev, yard: y.rev, world: worldKnown.now, freight });
  return freight;
}
