/**
 * The Orders panel's switch that has the page hand filled side orders over by itself (`auto.ts`):
 * what it says, and the switch, kept on this device alone. It shows once the yard has side orders.
 * Until the yard has unlocked it (the order clerk, tier 8 research) it shows locked, dimmed as it was
 * left, with what unlocks it, and cannot be turned; what was kept for it stays kept for when it is
 * unlocked, and nothing is handed over meanwhile (`due`).
 */

import { ALL_GOALS, type Goal, GOALS, LAND, unlockedBy } from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { setAutoHandOver } from "../auto.ts";

/** The research that unlocks the switch, as the tables have it: the one goal whose unlocks list it. */
const CLERK: Goal | undefined = ALL_GOALS.find((g) => unlockedBy(g, LAND).some((u) => u.is === "autohand"));
const clerk = CLERK === undefined ? undefined : GOALS[CLERK];

/** What the switch is called, the line under it (its limit), and, locked, what unlocks it. */
export const AUTO_WORDS = {
  name: "Hand over filled orders automatically",
  line: "Only while this page is open, and only on this device.",
  locked: `Unlock it with ${clerk?.title ?? ""}, a tier ${clerk?.tier ?? 0} research.`,
} as const;

/**
 * The switch's row and its line, once the yard has side orders (`board`); `changed` once it is
 * pressed. Not unlocked (`autoOpen`), the switch shows as it was left but cannot be pressed, and the
 * line says what unlocks it.
 */
export function autoHandRows(
  p: { readonly board: boolean; readonly auto: boolean; readonly autoOpen: boolean },
  changed: () => void,
): HTMLElement[] {
  if (!p.board) return [];
  if (!p.autoOpen) {
    const shut = el("button", "k-switch", {
      type: "button",
      role: "switch",
      "aria-label": AUTO_WORDS.name,
      "aria-checked": String(p.auto),
      "aria-disabled": "true",
    });
    return [
      el("div", "k-row auto-hand locked", {}, el("span", "k-grow k-dim", { text: AUTO_WORDS.name }), shut),
      el("div", "k-row k-d", {}, icon("lock"), AUTO_WORDS.locked),
    ];
  }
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
