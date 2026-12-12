import { portrait } from "@sequoia-leaf/figures/sprites.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { roomOf, type RunView } from "@sequoia-leaf/raid";

import { glyph } from "../art/icons.ts";
import { watchable } from "../screen.ts";
import { S, type Slot } from "../state.ts";
import { figPic, pic } from "./cards.ts";
import { courseName } from "./endless.ts";
import { ruleRow } from "./rulecards.ts";
import { backLines, bossOfWing } from "./wilds.ts";

const BACK: { up: boolean } = { up: false };
export const wildsLaid = (): RunView | null => (S.laid.endless?.way.course.id === "wilds" ? S.laid.endless : null);
export const backUp = (): boolean => BACK.up && wildsLaid() !== null;
export const showBack = (up: boolean): void => {
  BACK.up = up;
};

export interface BackAsks {
  carryOn: (slot: Slot) => void;
  watch: (slot: Slot) => void;
  redraw: () => void;
}

export function backCard(go: BackAsks, run: RunView): HTMLElement {
  const lines = backLines(run, (run.way.figures.pool === "own" ? S.apart.deepest : S.almanac.deepest).wilds);
  const boss = bossOfWing(run.room);
  const { named } = roomOf(run);
  const back = (): void => {
    showBack(false);
    go.redraw();
  };
  return el(
    "section",
    "k-card mode back",
    { "aria-label": courseName("wilds") },
    el(
      "div",
      "mode-head",
      {},
      boss.kind ? figPic(portrait(boss.kind)) : null,
      el(
        "div",
        "k-col tight",
        {},
        el("h2", "k-title big", { text: courseName("wilds") }),
        el(
          "div",
          "k-info-stats listed",
          {},
          ...lines.facts.map(([label, value]) =>
            el("span", "k-info-stat", {}, el("span", "k-label", { text: label }), el("b", "", { text: value })),
          ),
        ),
      ),
    ),
    el(
      "div",
      "mode-opts k-col",
      {},
      ...(named.length > 0 ? named.map((rule) => ruleRow(rule, "k-d")) : [el("p", "k-d", { text: lines.rule })]),
    ),
    el(
      "div",
      "k-row back-foot",
      {},
      el("button", "k-btn wood", { type: "button", id: "back-front", onclick: back }, icon("back"), "Back"),
      watchable(run)
        ? el(
            "button",
            "k-btn blue",
            { type: "button", id: "back-watch", onclick: () => go.watch("endless") },
            pic(glyph("play")),
            "Watch it again",
          )
        : null,
      el(
        "button",
        "k-btn",
        { type: "button", id: "back-carry", onclick: () => go.carryOn("endless") },
        pic(glyph("play")),
        "Carry on",
      ),
    ),
  );
}
