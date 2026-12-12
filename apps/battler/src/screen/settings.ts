import { type Menu, settingsMenu } from "@sequoia-leaf/kit/menu.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { handHooks, letGoHand } from "./hand.ts";
import { RAID_KEYS } from "./keymap.ts";
import { RAID_SOUNDS } from "./sounds.ts";
import { sheetUp } from "./ui/fightsheet.ts";
import { pageOver, showPage } from "./ui/pages.ts";

export function startSettings(scope: Scope, lookBack: () => void): Menu {
  const menu = settingsMenu(
    {
      sounds: [{ name: "The Little Raid", sounds: RAID_SOUNDS }],
      keys: RAID_KEYS,
      page: () => "battler",
      opened: (open) => {
        if (open) letGoHand();
      },
    },
    scope,
  );
  handHooks.paused = () => menu.isOpen;
  scope.on(window, "keydown", (e) => {
    const pressed = RAID_KEYS.of(e);
    if (pressed?.id !== "back" || pressed.again || e.defaultPrevented || menu.isOpen) return;
    if (pageOver()) showPage(null);
    else if (sheetUp() === "again") lookBack();
    else if (!letGoHand()) menu.open();
  });
  return menu;
}
