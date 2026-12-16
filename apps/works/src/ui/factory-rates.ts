/** Live is always this floor. Only the plan and the quote change when the
 * player tries a new target. None of the calculator's controls buys a copy. */
import {
  copiesFor,
  copyBudget,
  type Factory,
  type FactoryRates,
  factoryRates,
  type HourlyRate,
  ITEM_INFO,
  NONE,
  shellPrice,
  yardAt,
} from "@sequoia-leaf/factory";
import { el, pic } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, exact, num, powerText } from "@sequoia-leaf/kit/say.ts";

import type { Art } from "../art/index.ts";
import { compass, lanesOf } from "../kinds/factory.ts";
import { S } from "../state.ts";
import { openToolBox } from "./code.ts";
import { button, yardIcon } from "./parts.ts";

function connection(f: Factory, lane: ReturnType<typeof lanesOf>[number]) {
  return compass[lane.side] + (f.ports.length > 4 ? " " + (lane.lane + 1) : "");
}

function ratesTable(art: Art, f: Factory, at: FactoryRates, copies: number): HTMLTableElement {
  const table = el("table", "mill-rates");
  const lanes = lanesOf(f);
  const heading = el(
    "tr",
    "k-dim",
    {},
    el("th", "k-s", { scope: "col", text: at.seconds ? "Last " + at.seconds + "s" : "Counting…" }),
    el("th", "", { scope: "col", text: "Live ×1" }),
    el("th", "k-gold", { scope: "col", text: "Plan ×" + copies }),
  );
  table.append(el("thead", "", {}, heading));
  const body = el("tbody");
  function row(name: HTMLElement, live: string, plan: string) {
    body.append(
      el(
        "tr",
        "",
        {},
        el("th", "", { scope: "row" }, name),
        el("td", "", { text: live }),
        el("td", "k-gold", { text: plan }),
      ),
    );
  }
  row(el("span", "k-row", {}, yardIcon("bolt"), "Power draw"), powerText(at.draw), powerText(at.plannedDraw * copies));
  if (at.gives) row(el("span", "k-row", {}, yardIcon("bolt"), "Generates"), powerText(at.gives), "—");
  function flow(inward: boolean, lines: HourlyRate[]) {
    if (!lines.length) return;
    body.append(
      el(
        "tr",
        "mill-way",
        {},
        el("th", "k-s k-dim", { colspan: 3, scope: "rowgroup", text: inward ? "In per hour" : "Out per hour" }),
      ),
    );
    for (const { item, actual, plan } of lines) {
      const paths = at.lines.filter((l) => l.item === item && l.inward === inward);
      const lane = paths.length === 1 ? lanes[paths[0]?.port ?? -1] : undefined;
      const name = el(
        "span",
        "k-row",
        {},
        pic(art.item(item)),
        ITEM_INFO[item]?.name,
        lane ? el("span", "k-s k-dim", { text: connection(f, lane) }) : null,
      );
      row(name, at.seconds ? num(actual) : "—", plan ? exact(plan * copies) : "—");
    }
  }
  flow(true, at.input);
  flow(false, at.output);
  table.append(body);
  return table;
}

/** Outside coordinates, even on a turned building. Idle connections stay on
 * the list so a backed-up opening is easy to find before it moves anything. */
function openings(f: Factory, at: FactoryRates, copies: number): HTMLElement[] {
  const rows: HTMLElement[] = [];
  for (const [j, lane] of lanesOf(f).entries()) {
    const lines = at.lines.filter((l) => l.port === j);
    if (!lines.length && !lane.flow) continue;
    const name = connection(f, lane);
    const goods = lines.map((l) => (l.inward ? "In " : "Out ") + num(l.perHour) + " " + ITEM_INFO[l.item]?.many + "/h");
    if (!goods.length) goods.push(lane.flow === "in" ? "In · Idle" : "Out · Idle");
    if (lane.jam) goods.push("Backed up");
    rows.push(
      el(
        "div",
        "mill-lane",
        {},
        el("span", "k-dim", { text: name }),
        el("span", lane.jam ? "k-coral" : "", { text: goods.join(" · ") }),
      ),
    );
  }
  for (const r of at.internal)
    rows.push(
      el(
        "div",
        "mill-lane",
        {},
        el("span", "k-dim", { text: "Used inside" }),
        exact(r.plan * copies) + " " + ITEM_INFO[r.item]?.many + "/h planned",
      ),
    );
  return rows;
}

export function showFactoryRates(art: Art, id: number): void {
  const find = () => yardAt(S.home, -id)?.inside;
  const first = find();
  if (!first) return;
  openToolBox("Factory rates", (life, close) => {
    let f = first,
      at = factoryRates(f),
      budget = copyBudget(f);
    let copies = 1;
    const live = el("div", "say k-s k-dim");
    const table = el("div");
    const detail = el("div", "k-col k-tight k-s");
    const ports = el("details", "mill-openings", {}, el("summary", "k-s", { text: "Wall openings" }), detail);
    const fewer = button("wood sm", ["−"], () => change(copies - 1));
    const more = button("wood sm", ["+"], () => change(copies + 1));
    fewer.setAttribute("aria-label", "One fewer copy");
    more.setAttribute("aria-label", "One more copy");
    const count = el("input", "k-field", {
      type: "number",
      inputmode: "numeric",
      min: 1,
      step: 1,
      "aria-label": "Total copies",
    });
    const stepper = el("div", "mill-stepper", {}, "Copies", fewer, count, more);
    const goal = el("input", "k-field", {
      type: "number",
      inputmode: "decimal",
      min: 0,
      step: "any",
      "aria-label": "Target per hour",
    });
    const product = el("select", "k-field", { "aria-label": "Target item" });
    const fixed = el("span");
    const target = el("label", "mill-target", {}, "Target", goal, fixed, product, "/h");
    const bill = el("div", "mill-bill", { role: "status" });
    const hint = el("div", "k-s k-dim");
    const error = el("div", "say bad", { role: "status" });
    const output = () => at.output.find((o) => o.item === Number(product.value));
    function outputs() {
      const was = product.value;
      const lines = at.output.filter((o) => o.plan > 0);
      product.replaceChildren(...lines.map((o) => el("option", "", { value: o.item, text: ITEM_INFO[o.item]?.many })));
      if (lines.some((o) => String(o.item) === was)) product.value = was;
      product.hidden = lines.length < 2;
      fixed.hidden = !product.hidden;
      fixed.textContent = product.selectedOptions[0]?.text ?? "";
      target.hidden = !lines.length;
      count.max = String(budget.most);
    }
    function refresh() {
      const issues: string[] = [];
      if (!at.connected) issues.push("No yard power");
      else if (at.speed < 100) issues.push("Grid at " + at.speed + "%");
      if (at.clock !== 1) issues.push("Clock at " + num(at.clock * 100) + "%");
      if (at.dark && at.connected) issues.push(at.dark + " out of reach");
      if (at.unset) issues.push(at.unset + " awaiting a recipe");
      live.textContent = issues.join(" · ");
      table.replaceChildren(ratesTable(art, f, at, copies));
      const rows = openings(f, at, copies);
      ports.hidden = !rows.length;
      detail.replaceChildren(...rows);
      fewer.disabled = copies <= 1;
      more.disabled = copies >= budget.most;
      const price = budget.extra(copies);
      const next = shellPrice(f.yard, f.yard.kind[f.tile] ?? NONE);
      bill.textContent =
        copies === 1
          ? "Next shell · " + coinsText(next)
          : price === null
            ? ""
            : copies - 1 + (copies === 2 ? " more copy" : " more copies") + " · " + coinsText(price);
      hint.textContent =
        !at.input.length && !at.output.length
          ? "Run a belt through a wall to count deliveries. Set a recipe to plan a line."
          : "Plan assumes the same clocks, enough power and clear belts." +
            (at.internal.length ? " Parts used inside cancel out." : "");
    }
    function change(next: number, from?: HTMLInputElement) {
      if (!(Number.isSafeInteger(next) && next >= 1 && next <= budget.most)) {
        error.textContent =
          next > budget.most ? "Room for " + budget.most + " in total." : "Choose a whole number of copies.";
        return;
      }
      error.textContent = "";
      copies = next;
      if (from !== count) count.value = String(copies);
      if (from !== goal) goal.value = String(Number(((output()?.plan ?? 0) * copies).toFixed(3)));
      refresh();
    }
    function aim() {
      const next = copiesFor(goal.valueAsNumber, output()?.plan ?? 0);
      if (next === null) error.textContent = "Choose a positive hourly target.";
      else change(next, goal);
    }
    life.on(count, "input", () => change(count.valueAsNumber, count));
    life.on(goal, "input", aim);
    life.on(product, "change", aim);
    for (const field of [count, goal]) life.on(field, "focus", () => field.select());
    outputs();
    change(1);
    life.every(1000, () => {
      const now = find();
      if (!now) return close();
      if (now !== f) budget = copyBudget(now);
      f = now;
      const next = factoryRates(f);
      const changed =
        next.output
          .filter((o) => o.plan)
          .map((o) => o.item)
          .join() !==
        at.output
          .filter((o) => o.plan)
          .map((o) => o.item)
          .join();
      at = next;
      if (changed) outputs();
      refresh();
    });
    return [
      live,
      table,
      stepper,
      target,
      error,
      bill,
      hint,
      ports,
      el("div", "k-row end", {}, button("wood sm", ["Close"], close)),
    ];
  });
}
