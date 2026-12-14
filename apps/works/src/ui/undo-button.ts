/** The headquarters' existing button. The yard and the Workshop use historyButtons. */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { WORKS_KEYS } from "../keymap.ts";
import { undo } from "../tools.ts";
import { iconButton, yardIcon } from "./parts.ts";

/** Undo's button, saying what (and where) when `says` does. */
export function undoButton(says: string | null, on: () => void = undo) {
  const name = says === null ? "Undo" : `Undo: ${says}`;
  const back = iconButton("wood sm undo", yardIcon("undo"), name, on);
  if (says !== null) {
    back.classList.add("says");
    back.append(el("span", "undo-where", { text: says }));
  }
  tip(back, () => WORKS_KEYS.titled(name, "undo"));
  return back;
}
