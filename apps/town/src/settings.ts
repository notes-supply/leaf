import { el } from "@sequoia-leaf/kit/dom.ts";
import { type Menu, settingsMenu } from "@sequoia-leaf/kit/menu.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { CAMP_SOUNDS } from "./campsfx.ts";
import { crittersOpen } from "./critters/screen.ts";
import { CRITTER_SOUNDS } from "./critters/sound.ts";
import { callGuide } from "./guide.ts";
import { TOWN_KEYS } from "./keymap.ts";
import { REPLIES } from "./tour.ts";

export function startSettings(scope: Scope, letGo: () => void): Menu {
  const menu = settingsMenu(
    {
      sounds: [
        { name: "The camps", sounds: CAMP_SOUNDS },
        { name: "Critters", sounds: CRITTER_SOUNDS },
      ],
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
                el("span", "k-d", { text: "Sootpaw walks you round the town." }),
              ),
              el("button", "k-btn sm", {
                type: "button",
                text: REPLIES.start,
                onclick: () => {
                  menu.close();
                  callGuide();
                },
              }),
            ),
          ],
        },
      ],
      page: () => (crittersOpen() ? "critters" : "town"),
      opened: (open) => {
        if (open) letGo();
      },
    },
    scope,
  );
  return menu;
}
