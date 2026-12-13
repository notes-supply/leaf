/**
 * The neighbours' yards held still, as the scene draws them (`scene.ts`): each yard, where its land's
 * corner lies in the country, its own moment of the screen's clock (the moment it was taken while it
 * stands; moving on, with how far into its next tick it is, while it runs: `run.ts`), and its land's
 * own art (its redwoods and undergrowth), made a few trees at a time over the frames after it comes
 * (`neighbours.ts`), none drawn till then.
 */
import type { ShopSign } from "@sequoia-leaf/core/keepers.ts";
import type { Land, Yard } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import type { Art } from "../art/index.ts";
import type { Beside } from "../figure/gate.ts";
import { fromCountry, origin } from "../origin.ts";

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

/** A free site's land, as the scene draws it (`free.ts`, `bare.ts`): the land, its corner in the country, its own art, and the tag its ground is laid by. */
export interface FreeDrawn {
  readonly land: Land;
  readonly at: Pt;
  readonly art: LandArt;
  readonly tag: string;
}

/** The stills and free sites' lands to draw this frame. */
const shown: { now: readonly StillDrawn[]; frees: readonly FreeDrawn[] } = { now: [], frees: [] };

/** The stills the scene draws this frame, round the view. */
export const stillsShown = (): readonly StillDrawn[] => shown.now;

/** The free sites' lands the scene draws this frame, round the view. */
export const freesShown = (): readonly FreeDrawn[] => shown.frees;

/**
 * The stills shown, as what is solid round you sees them (`figure/gate.ts`): each yard, its land's
 * corner in the page. The same list until the stills change or the page's origin moves (another yard
 * runs, `origin.ts`), when the corners are worked out again where they now lie on the page.
 */
const solid: { for: readonly StillDrawn[]; frees: readonly FreeDrawn[]; at: Pt; beside: readonly Beside[] } = {
  for: [],
  frees: [],
  at: { x: Number.NaN, y: Number.NaN },
  beside: [],
};
export function stillsBeside(): readonly Beside[] {
  const at = origin();
  if (solid.for === shown.now && solid.frees === shown.frees && solid.at.x === at.x && solid.at.y === at.y)
    return solid.beside;
  const beside: Beside[] = [
    ...shown.now.map((d) => ({ yard: d.yard, at: fromCountry(d.at.x, d.at.y) })),
    ...shown.frees.map((d) => ({ land: d.land, at: fromCountry(d.at.x, d.at.y) })),
  ];
  Object.assign(solid, { for: shown.now, frees: shown.frees, at, beside });
  return beside;
}

/**
 * Whether a still's frame is drawn: while its land, grown by the reach of its farthest lamp (`reach`,
 * art pixels) and three tiles for what stands taller than its tile, meets a view `w` by `h` whose
 * corner lies at `x`, `y` of its land. So its light comes and goes with its lamps, never all at once at
 * the land's edge.
 */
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

/** What the scene does as a still is let go (`scene.ts`'s `letStillGo`): what its frame made on the card goes with it. */
export const stillHooks: { gone: (yard: Yard) => void } = { gone: () => {} };

/** Says which stills, and which free sites' lands, the scene draws from this frame on. */
export function showStills(now: readonly StillDrawn[], frees: readonly FreeDrawn[] = []): void {
  shown.now = now;
  shown.frees = frees;
}

/** A still let go (`stills/neighbours.ts`): out of the list shown at once, at whatever rung the view stands, never drawn again from it. */
export function letShownGo(yard: Yard): void {
  if (shown.now.some((d) => d.yard === yard)) shown.now = shown.now.filter((d) => d.yard !== yard);
}
