/**
 * The Orders panel's switch that has the page hand filled side orders over by itself (`auto.ts`):
 * what it says, and the switch, kept on this device alone. It shows once the yard has side orders.
 */

import { el } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { setAutoHandOver } from "../auto.ts";

/** What the switch is called, and the line under it: its limit. */
export const AUTO_WORDS = {
  name: "Hand over filled orders automatically",
  line: "Only while this page is open, and only on this device.",
} as const;

/** The switch's row and its line, once the yard has side orders (`board`); `changed` once it is pressed. */
export function autoHandRows(
  p: { readonly board: boolean; readonly auto: boolean },
  changed: () => void,
): HTMLElement[] {
  if (!p.board) return [];
  const press = el("button", "k-switch", {
    type: "button",
    role: "switch",
    "aria-label": AUTO_WORDS.name,
    "aria-checked": String(p.auto),
    onclick: () => {
      setAutoHandOver(!p.auto);
      sfx.tap();
      changed();
    },
  });
  return [
    el("div", "k-row auto-hand", {}, el("span", "k-grow", { text: AUTO_WORDS.name }), press),
    el("div", "k-d", { text: AUTO_WORDS.line }),
  ];
}
