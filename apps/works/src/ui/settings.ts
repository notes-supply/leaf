/**
 * The Works' settings menu (`menu.ts` in the kit): the yard's own kinds of sound, the Works' keys
 * (`keymap.ts`, as `keys-shown.ts` lists them), how the yard is shown (`view-tab.ts`), and in the town's frame its Back to town,
 * which goes as the corner's does (`toTown`).
 */
import { type Menu, settingsMenu } from "@sequoia-leaf/kit/menu.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { followArrows } from "../arrows.ts";
import { inputHooks, letGo } from "../input.ts";
import { WORKS_KEYS } from "../keymap.ts";
import { WORKS_SOUNDS } from "../sound.ts";
import { toTown } from "./hud.ts";
import { KEYS_SHOWN } from "./keys-shown.ts";
import { VIEW_TAB } from "./view-tab.ts";

/**
 * Makes the Works' menu, for as long as `scope` stands: Escape with nothing else to put away opens it
 * (`inputHooks`), and while it is up the yard takes no keys, and lets go of the keys and presses held.
 * As a key is put elsewhere, or the keyboard changed, on this page or another, `refresh` draws
 * every line and card that names a key again.
 */
export function startSettings(scope: Scope, refresh: () => void): Menu {
  const menu = settingsMenu(
    {
      sounds: [{ name: "The Works", sounds: WORKS_SOUNDS }],
      keys: KEYS_SHOWN,
      tabs: [VIEW_TAB],
      page: () => "works",
      opened: (open) => {
        if (open) letGo();
      },
      leave: () => {
        toTown();
      },
    },
    scope,
  );
  inputHooks.settings = () => {
    menu.open();
  };
  inputHooks.settingsUp = () => menu.isOpen;
  scope.hold(WORKS_KEYS.listen(refresh));
  // The belts march as the View tab says.
  followArrows();
  return menu;
}
