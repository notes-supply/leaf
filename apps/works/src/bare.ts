/**
 * The interface put away, to look at the yard whole and take a picture of it: H (`bare` in
 * `keymap.ts`), or the eye in the books' column, which a phone has too. Everything over the yard is
 * hidden (`body.bare`, `index.html`), the plates and words over it too, and only the yard's picture
 * shows; it still moves and zooms. Hiding puts away what is in hand and the card, so nothing is aimed
 * or marked on it; while hidden, a press on the yard only moves the view and only the keys that look
 * about do anything (`input.ts`), and no lesson is said, nor taken for having been (`stepLessons`).
 * H again, Escape, or a tap or click on the yard that does not move it brings the interface back. What is hidden takes up the room it did, so the view does not move.
 * It is not kept: the page always opens with the interface.
 */
import { close as closeCards } from "@sequoia-leaf/kit/card.ts";
import { icon } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { WORKS_KEYS } from "./keymap.ts";
import { S } from "./state.ts";
import { setTool } from "./tools.ts";
import { iconButton } from "./ui/parts.ts";

/** The one place it is said whether the interface is put away. */
const put = { away: false };

/** Whether the interface is put away. */
export const isBare = (): boolean => put.away;

/** What hiding the interface asks of the rest of the screen: every press on the yard let go of (`input.ts`), so none goes on acting. */
export const bareHooks: { hidden: () => void } = { hidden: () => {} };

/** The page's body, and what has the keyboard: neither where there is no page, as in most tests. */
function page(): { body: HTMLElement | undefined; focused: Element | null } {
  if (typeof document === "undefined" || typeof HTMLElement === "undefined") return { body: undefined, focused: null };
  return { body: document.body, focused: document.activeElement };
}

/** Puts the interface away, or brings it back. Put away, what was in hand goes, and so do the card and the keyboard's focus. */
export function setBare(away: boolean): void {
  if (put.away === away) return;
  put.away = away;
  const { body, focused } = page();
  if (away) {
    bareHooks.hidden();
    setTool(null);
    closeCards();
    // No lesson is said while hidden (`main.ts` steps them as hidden), and its ring on the yard goes now;
    // so do the brackets of a piece a phone's view was brought to with no card (`pinned.ts`), as a tap does.
    S.nudge = null;
    S.brought = null;
    // Nothing hidden keeps the keyboard: a key goes to the yard, not to a button nobody can see.
    if (focused instanceof HTMLElement) focused.blur();
  }
  body?.classList.toggle("bare", away);
  sfx.tap();
}

/** H: the interface put away, or brought back. */
export function toggleBare(): void {
  setBare(!put.away);
}

/** Brings the interface back if it is put away: says whether it was. */
export function unbare(): boolean {
  if (!put.away) return false;
  setBare(false);
  return true;
}

/** The button in the books' column that puts the interface away, with its key in its tip. */
export function bareButton(): HTMLButtonElement {
  const b = iconButton("wood", icon("hide"), "Hide the interface", toggleBare);
  b.dataset.toggle = "bare";
  tip(
    b,
    () => WORKS_KEYS.titled("Hide the interface", "bare"),
    "Shows the yard alone. Tap or click the yard, or press Escape, to bring it back.",
  );
  return b;
}
