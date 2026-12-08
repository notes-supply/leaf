import { portrait } from "@sequoia-leaf/figures/sprites.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { type Release, scope } from "@sequoia-leaf/kit/scope.ts";
import { type RaidNote, ROOM_RULES, type RuleId } from "@sequoia-leaf/raid";

import { ruleIcon } from "../art/icons.ts";
import { ruleShown } from "../closed.ts";
import { onChange, S } from "../state.ts";
import { pic } from "./cards.ts";
import { lineGone } from "./says.ts";
import { bossOfWing, ruleSaid, shiftedLine } from "./wilds.ts";

export const ruleCard = (rule: RuleId): HTMLElement[] => [
  el("span", "art", {}, pic(ruleIcon(rule), 3)),
  el("b", "k-gold", { text: ROOM_RULES[rule].name }),
  el("p", "k-d", { text: ROOM_RULES[rule].text }),
];

export const ruleRow = (rule: RuleId, cls = ""): HTMLElement =>
  el("div", `rule-said ${cls}`.trim(), {}, pic(ruleIcon(rule)), el("span", "", { text: ruleSaid(rule) }));

export function bossAhead(room: number): HTMLElement {
  const boss = bossOfWing(room);
  return el(
    "div",
    "k-plaque ahead",
    {},
    boss.kind ? pic(portrait(boss.kind), 2) : null,
    el(
      "div",
      "k-col tight",
      {},
      el("span", "k-dim", { text: `Boss in room ${boss.room}` }),
      el("b", "", { text: boss.name }),
    ),
  );
}

export function ruleSign(): HTMLElement {
  const sign = el("div", "k-plaque", { id: "rule", hidden: true });
  onChange(() => {
    const shown = S.run && S.screen.at === "fight" ? ruleShown(S.run) : null;
    sign.hidden = shown === null;
    const named = shown?.named.join() ?? "";
    if (shown && sign.dataset.named !== named) {
      sign.dataset.named = named;
      sign.replaceChildren(...shown.named.map((rule) => ruleRow(rule)));
    }
    placeRule();
    showShifted();
  });
  return sign;
}
export function placeRule(): void {
  const sign = document.getElementById("rule");
  const up = sign !== null && !sign.hidden;
  document.body.toggleAttribute("data-rule", up);
  if (up) document.body.style.setProperty("--rule-band", `${sign.offsetHeight}px`);
}

const SAID_MS = 2200;
const lines = scope();
const SHIFTED: { waiting: string | null; line: HTMLElement | null; gone: Release | null } = {
  waiting: null,
  line: null,
  gone: null,
};
function dropShifted(): void {
  SHIFTED.gone?.();
  if (SHIFTED.line) lineGone(SHIFTED.line);
  SHIFTED.line = null;
  SHIFTED.gone = null;
}
function showShifted(): void {
  if (S.screen.at === "fight") {
    SHIFTED.waiting = null;
    dropShifted();
    return;
  }
  const text = SHIFTED.waiting;
  const says = document.getElementById("says");
  if (S.screen.at !== "plan" || text === null || !says) return;
  SHIFTED.waiting = null;
  dropShifted();
  const line = el("div", "k-toast shifted", { text });
  says.append(line);
  SHIFTED.line = line;
  SHIFTED.gone = lines.after(SAID_MS, dropShifted);
}

export function sayShifted(notes: readonly RaidNote[]): void {
  const text = S.run ? shiftedLine(notes, S.run) : null;
  if (text === null) return;
  SHIFTED.waiting = text;
  showShifted();
}
