/**
 * The neighbours' yards held still, as the scene draws them (`scene.ts`): each yard, where its land's
 * corner lies in the country, the moment of the screen's clock it was taken at (its pieces are drawn
 * as they stood then, and nothing of it moves), and its land's own art (its redwoods and undergrowth),
 * made a few trees at a time over the frames after it comes (`neighbours.ts`), none drawn till then.
 */
import type { Yard } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import type { Art } from "../art/index.ts";
import type { Beside } from "../figure/gate.ts";
import { fromCountry } from "../origin.ts";

/** A land's own art. */
export type LandArt = Pick<Art, "trunks" | "under">;

/** A neighbour's yard held still, as the scene draws it. */
export interface StillDrawn {
  readonly yard: Yard;
  /** Its land's corner in the country, in art pixels. */
  readonly at: Pt;
  /** The moment of the screen's clock (`S.t`) it was taken at. */
  readonly t: number;
  /** Its land's own art, once made; null till then. */
  readonly art: LandArt | null;
}

/** The stills to draw this frame. */
const shown: { now: readonly StillDrawn[] } = { now: [] };

/** The stills the scene draws this frame, round the view. */
export const stillsShown = (): readonly StillDrawn[] => shown.now;

/** The stills shown, as what is solid round you sees them (`figure/gate.ts`): each yard, its land's corner in the page; the same list till they change. */
const solid: { for: readonly StillDrawn[]; beside: readonly Beside[] } = { for: [], beside: [] };
export function stillsBeside(): readonly Beside[] {
  if (solid.for !== shown.now)
    Object.assign(solid, {
      for: shown.now,
      beside: shown.now.map((d) => ({ yard: d.yard, at: fromCountry(d.at.x, d.at.y) })),
    });
  return solid.beside;
}

/** Says which stills the scene draws from this frame on. */
export function showStills(now: readonly StillDrawn[]): void {
  shown.now = now;
}
