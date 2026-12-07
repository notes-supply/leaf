/**
 * Undo's button at the end of the line over the dock (`dock.ts`): its icon; and where its newest entry
 * is in another of your yards than the one you stand in, what it will undo and where (`undo-where.ts`),
 * on the button beside the icon where there is room (a phone has none, `index.html`), and in its name
 * and tip always.
 */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { WORKS_KEYS } from "../keymap.ts";
import { undo } from "../tools.ts";
import { iconButton, yardIcon } from "./parts.ts";

/** Undo's button, saying what and where when `says` does. */
export function undoButton(says: string | null): HTMLElement {
  const back = iconButton("wood sm undo", yardIcon("undo"), says ?? "Undo", () => {
    undo();
  });
  if (says !== null) {
    back.classList.add("says");
    back.append(el("span", "undo-where", { text: says }));
  }
  tip(back, () => WORKS_KEYS.titled(says ?? "Undo", "undo"));
  return back;
}
