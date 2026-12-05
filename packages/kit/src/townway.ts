/**
 * Back to town in the settings menu (`menu.ts`): one way out of every game that is the same in each,
 * under every tab, beside whatever way out the game draws of its own. It is there only while the
 * page is in the town's frame (`inTown`), so the town's own menu has none, and nor has a game opened
 * alone.
 */
import { el, icon } from "./dom.ts";
import { inTown, leave } from "./shell.ts";

/**
 * Back to town, or null where the page is not in the town. A press puts the menu away (`close`) and
 * goes: the way the game goes back to town (`go`, such as the Works putting its till in the purse
 * first), or else the kit's own.
 */
export function townWay(close: () => void, go?: () => void): HTMLElement | null {
  if (!inTown()) return null;
  const out = el(
    "button",
    "k-btn wood",
    {
      type: "button",
      onclick: () => {
        close();
        if (go) go();
        else leave();
      },
    },
    icon("back"),
    "Back to town",
  );
  return el("div", "k-settings-out", {}, out);
}
