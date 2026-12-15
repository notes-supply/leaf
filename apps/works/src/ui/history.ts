/** Two permanent stops. A mouse can look before it clicks. A finger looks with the first tap. */
import type { HistoryDirection } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { WORKS_KEYS } from "../keymap.ts";
import { yardIcon } from "./parts.ts";

export interface HistoryStep {
  /** Short name, for finding the button by what it acts on. */
  readonly name: string;
  /** What pressing the button will do, in the player's direction of travel. */
  readonly action: string;
  readonly where: string;
  readonly price?: string;
  readonly warning?: string;
  readonly tiles?: readonly number[];
}

const labels = { undo: "Undo", redo: "Redo" } as const;

export function historyButtons(
  life: Scope,
  perform: (way: HistoryDirection) => void,
  mark?: (step: HistoryStep | null) => void,
) {
  const panel = el("div", "history-preview k-tip", { role: "status", hidden: true });
  const steps: Record<HistoryDirection, HistoryStep | null> = { undo: null, redo: null };
  let shown: HistoryDirection | null = null;
  let run: Scope | undefined;
  let tap: "look" | "ready" | "applying" | null = null;
  function show(way: HistoryDirection | null, how: "point" | "tap" | "next" = "point") {
    run?.close();
    run = undefined;
    tap = null;
    const step = way && steps[way];
    shown = step ? way : null;
    panel.hidden = !step;
    mark?.(step);
    for (const dir of ["undo", "redo"] as const) buttons[dir].classList.toggle("looking", shown === dir);
    if (!step || !way) return;
    let hint = WORKS_KEYS.titled(labels[way], way);
    if (how !== "point") {
      tap = how === "next" && (step.price || step.warning) ? "look" : "ready";
      hint = `Tap ${labels[way]} ${tap === "look" ? "twice" : how === "tap" ? "again" : "to continue"}`;
      run = life.child();
      run.on(
        window,
        "pointerdown",
        (e) => {
          if (!e.composedPath().includes(buttons[way])) show(null);
        },
        { capture: true },
      );
      run.after(3000, () => show(null), "undo notice");
    }
    panel.replaceChildren(
      el("span", "k-s k-gold", { text: hint }),
      el("span", "", { text: step.action }),
      el("span", "k-s k-dim", { text: step.where }),
    );
    if (step.price) panel.append(el("span", "k-s k-gold", { text: step.price }));
    if (step.warning) panel.append(el("span", "k-s k-coral", { text: step.warning }));
  }

  function button(way: HistoryDirection) {
    const icon = yardIcon(way === "undo" ? "earlier" : "later");
    const word = el("span", "", { text: labels[way] });
    const b = el("button", `history-${way}`, { type: "button", disabled: true }, icon, word);
    let touch = false;
    life.on(b, "pointerenter", (e) => {
      if (e.pointerType === "mouse") show(way);
    });
    life.on(b, "pointerleave", (e) => {
      if (e.pointerType === "mouse" && shown === way) show(null);
    });
    life.on(b, "pointerdown", (e) => {
      touch = e.pointerType !== "mouse";
    });
    life.on(b, "focus", () => {
      if (b.matches(":focus-visible")) show(way);
    });
    life.on(b, "blur", () => {
      if (shown === way) show(null);
    });
    life.on(b, "click", (e) => {
      if (!touch || !e.detail) {
        perform(way);
        return;
      }
      if (tap !== "ready" || shown !== way) {
        b.focus({ preventScroll: true });
        show(way, "tap");
        return;
      }
      tap = "applying";
      perform(way);
      if (tap === "applying") show(null); // Refused or waiting for confirmation.
    });
    return b;
  }

  const buttons = { undo: button("undo"), redo: button("redo") };
  const root = el("div", "history-keys", { role: "group", "aria-label": "History" }, buttons.undo, buttons.redo, panel);
  function set(way: HistoryDirection, step: HistoryStep | null) {
    if (steps[way] === step) return;
    steps[way] = step;
    const b = buttons[way];
    b.disabled = !step;
    const label = labels[way];
    b.setAttribute("aria-label", step?.name ? `${label}: ${step.name}` : label);
    b.setAttribute(
      "aria-description",
      step ? [step.action, step.where, step.price, step.warning].filter(Boolean).join(". ") : `Nothing to ${way}`,
    );
    // Only the step we just took can continue a run. Edits from elsewhere end it.
    if (shown === way) {
      if (tap === "applying") show(way, "next");
      else show(tap ? null : way);
    }
  }
  function key(e: KeyboardEvent) {
    const action = WORKS_KEYS.of(e);
    if (!action || (action.id !== "undo" && action.id !== "redo")) return;
    e.preventDefault();
    if (!action.again && steps[action.id]) perform(action.id);
  }
  return { root, set, key };
}
