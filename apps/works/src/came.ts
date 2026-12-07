/**
 * What the page does as you come to build in another yard of yours (`yours.ts`, `yoursHooks.crossed`):
 * it lets go of what it held of the yard left (all that is in hand, a marked area's tiles with it, as
 * going out of the gate does; a pinned card; a plot being cleared, a redwood being felled; what was
 * brought into view and pointed at). The power plaque is drawn again at once, so the yard's name and its
 * power change in the frame the yard does; the rest of the bar and the dock follow at the next refresh,
 * a quarter of a second at most (a refresh of everything here, with the interface coming in at the
 * gate, held a frame some 50 ms).
 */
import { close as closeCard } from "@sequoia-leaf/kit/card.ts";
import { unask } from "@sequoia-leaf/kit/dom.ts";

import { S } from "./state.ts";
import { setTool } from "./tools.ts";
import { refreshPlaque } from "./ui/hud.ts";

/** You came to build in another yard of yours: what was held of the one left is let go, and its power shown. */
export function cameToBuild(): void {
  setTool(null);
  unask();
  if (S.picked >= 0) closeCard();
  S.clearing.clear();
  S.felling.clear();
  S.brought = null;
  S.hover = null;
  // Its name and its power, in the frame the yard comes to run.
  refreshPlaque();
}
