import type { ShopSign } from "@sequoia-leaf/core/keepers.ts";
import type { Yard } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import type { Art } from "../art/index.ts";

/** A land's own art. */
export type LandArt = Pick<Art, "trunks" | "under">;

/** A neighbour's yard held still, as the scene draws it. */
export interface StillDrawn {
  readonly yard: Yard;
  /** The neighbour's own choice of sign on this depot. */
  readonly sign?: ShopSign | null;
  /** Its land's corner in the country, in art pixels. */
  readonly at: Pt;
  /** Its moment of the screen's clock (`S.t`): the moment it was taken while it stands, its own and moving on while it runs. */
  t: number;
  /** How far into its next tick it is drawn, from 0 to 1: none while it stands. */
  lead: number;
  /** Whether it runs (`run.ts`): its pieces move and its machines puff, as your own yard's. */
  runs: boolean;
  /** Its land's own art, once made; null till then. */
  readonly art: LandArt | null;
  /** Leaf's tag for this still (its revision and whose yard on which land): what its ground is laid by. */
  readonly tag: string;
}

export function inSight(
  x: number,
  y: number,
  w: number,
  h: number,
  land: { readonly w: number; readonly h: number },
  reach: number,
): boolean {
  const m = reach + 48;
  return x + w > -m && y + h > -m && x < land.w * 16 + m && y < land.h * 16 + m;
}
