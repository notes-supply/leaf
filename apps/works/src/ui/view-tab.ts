/**
 * The settings menu's View tab, the Works' own (`MenuOf.tabs` in the kit): how the yard is shown on
 * this device. One switch so far: whether the arrows on belts move (`arrows.ts`).
 */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { shelf } from "@sequoia-leaf/kit/keystab.ts";
import { type MenuTab, toggle } from "@sequoia-leaf/kit/menu.ts";

import { arrowsStill, setArrowsStill } from "../arrows.ts";

/** What the switch is called: on, the arrows move. */
const MOVING = "Moving belt arrows";

/** The View tab: under The yard, the belt arrows' switch and what it does. */
export const VIEW_TAB: MenuTab = {
  id: "view",
  name: "View",
  draw: () => {
    const [sw, paint] = toggle(
      MOVING,
      () => !arrowsStill(),
      (moving) => {
        setArrowsStill(!moving);
        paint();
      },
    );
    const words = el(
      "span",
      "k-col k-grow tight",
      {},
      el("span", "k-name", { text: MOVING }),
      el("span", "k-d", { text: "Off, the arrows on belts stand still. Items on belts still move." }),
    );
    return shelf("The yard", [el("li", "k-card k-settings-sound", {}, words, sw)]);
  },
};
