/**
 * What a finger is told with a tool in hand, which it cannot hover (`dock.ts`). Aimed, a second tap or
 * the gold button does it. Just done (`Hand.done`: a finger's Build or Remove), the line says so and
 * where the next goes, the tool still in hand for it. Where the cross beside the line puts the tool away
 * (nothing left in hand by `cancel`), it says so in words: a phone has no Escape.
 */
import { BELT, type Kind, TUNNEL } from "@sequoia-leaf/factory";
import { icon } from "@sequoia-leaf/kit/dom.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { step } from "../hand.ts";
import { WORKS_KEYS } from "../keymap.ts";
import { S } from "../state.ts";
import { cancel } from "../tools.ts";
import { button, iconButton } from "./parts.ts";

/** Whether the hand has just done what it holds: a finger's Build or Remove. */
const justDone = (): boolean => (S.hand.is === "build" || S.hand.is === "remove") && S.hand.done === true;

/** Where the next goes, after one is built: a line of belt starts somewhere, a tunnel goes in somewhere, anything else goes. */
const NEXT: Readonly<Record<number, string>> = {
  [BELT]: "Tap where the next line starts.",
  [TUNNEL]: "Tap where the next goes in.",
};

/** A finger's line just after a kind called `name` was built, whatever the kind says otherwise; none where nothing was just built. */
export const builtLine = (kind: Kind, name: string): string | null =>
  !S.aim && justDone() ? `${name} built. ${NEXT[kind] ?? "Tap where the next goes."}` : null;

/** A finger's line with Remove in hand (`remove`) or a kind called `name`: aimed, done, or where to tap. */
export function fingerLine(remove: boolean, name: string, aimed = !!S.aim, done = justDone()): string {
  if (aimed) return remove ? "Tap again, or Remove." : "Tap again, or Build.";
  if (done && remove) return "Removed. Tap the next piece to remove.";
  return remove ? "Tap a piece to remove it." : `${name}: tap where it goes.`;
}

/** Whether the cross, pressed by a finger, leaves nothing in hand: what `cancel` does to the hand (`back`). */
export const putsAway = (): boolean =>
  S.tool !== null && S.finger && step(S.hand, { do: "back", finger: true }).is === "idle";

/** The cross that puts back what is in hand (`cancel`): in words, "Put away", where for a finger it leaves nothing in hand (`away`). */
export function awayButton(away: boolean, on: () => void = cancel): HTMLElement {
  const b = away
    ? button("wood sm away", [icon("close"), "Put away"], on)
    : iconButton("wood sm", icon("close"), "Cancel", on);
  tip(b, () => WORKS_KEYS.titled(away ? "Put away" : "Cancel", "back"));
  return b;
}
