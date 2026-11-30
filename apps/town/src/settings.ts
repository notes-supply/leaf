/** The town's settings menu (`menu.ts` in the kit): the camps' own kinds of sound, the town's keys (`keymap.ts`), and a Guide tab to replay the town tour. */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { type Menu, settingsMenu } from "@sequoia-leaf/kit/menu.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { CAMP_SOUNDS } from "./campsfx.ts";
import { G, hooks } from "./game.ts";
import { flushQueuedGuide, openGuide, queueGuide } from "./guide.ts";
import { TOWN_KEYS } from "./keymap.ts";

/** Makes the town's menu, for as long as `scope` stands; as it opens, the town lets go of what is held (`letGo`). */
export function startSettings(scope: Scope, letGo: () => void): Menu {
  const menu = settingsMenu(
    {
      sounds: [{ name: "The camps", sounds: CAMP_SOUNDS }],
      keys: TOWN_KEYS,
      tabs: [
        {
          id: "guide",
          name: "Guide",
          draw: () => [
            el(
              "div",
              "k-card guide-replay",
              {},
              el(
                "div",
                "k-col k-grow tight",
                {},
                el("b", "", { text: "Town guide" }),
                el("span", "k-d", {
                  text: "Take a quick tour of The Works, The Little Raid, The Grove, The Treasury and the square.",
                }),
              ),
              el("button", "k-btn sm", {
                type: "button",
                text: "Tour town",
                onclick: () => {
                  menu.close();
                  if (G.where === "town") openGuide();
                  else {
                    queueGuide();
                    hooks.go({ to: "town" });
                  }
                },
              }),
            ),
          ],
        },
      ],
      opened: (open) => {
        if (open) letGo();
        else flushQueuedGuide();
      },
    },
    scope,
  );
  return menu;
}
