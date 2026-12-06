/**
 * The Works' keys as the settings menu's Keys tab lists them (`settings.ts`): every action of
 * `keymap.ts`, but the pony trap's only once you are out of your gate on a yard on its site
 * (`figure/out.ts`), and the map's only on a yard on its site (`countryside.ts`). A yard alone has neither,
 * and its Keys tab is as it was.
 */
import type { KeyList, KeyShelf } from "@sequoia-leaf/kit/keyboard.ts";

import { countryside } from "../countryside.ts";
import { out } from "../figure/out.ts";
import { WORKS_KEYS } from "../keymap.ts";

/** Whether a line of the Keys tab is listed now. */
const listed = (id: string): boolean => (id === "trap" ? out() !== null : id !== "map" || countryside() !== null);

export const KEYS_SHOWN: KeyList = {
  shelves: (): KeyShelf[] =>
    WORKS_KEYS.shelves()
      .map((s) => ({ name: s.name, lines: s.lines.filter((l) => listed(l.id)) }))
      .filter((s) => s.lines.length > 0),
  listen: (fn) => WORKS_KEYS.listen(fn),
  get changeable() {
    return WORKS_KEYS.changeable;
  },
  put: (id, nth, bind) => WORKS_KEYS.put(id, nth, bind),
  fits: (id, bind) => WORKS_KEYS.fits(id, bind),
  reset: (id) => WORKS_KEYS.reset(id),
  resetAll: () => WORKS_KEYS.resetAll(),
};
