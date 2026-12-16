/** Live and planned rates always describe the open machine. Only the optional hourly target
 * estimates how many machines would be needed. */
import {
  copiesFor,
  type Factory,
  type FactoryRates,
  factoryRates,
  type HourlyRate,
  ITEM_INFO,
  yardAt,
} from "@sequoia-leaf/factory";
import { el, pic } from "@sequoia-leaf/kit/dom.ts";
import { exact, num, powerText } from "@sequoia-leaf/kit/say.ts";

import type { Art } from "../art/index.ts";
import { compass, lanesOf } from "../kinds/factory.ts";
import { S } from "../state.ts";
import { openToolBox } from "./code.ts";
import { button, yardIcon } from "./parts.ts";

function connection(f: Factory, lane: ReturnType<typeof lanesOf>[number]) {
  return compass[lane.side] + (f.ports.length > 4 ? " " + (lane.lane + 1) : "");
}

function ratesTable(art: Art, f: Factory, at: FactoryRates): HTMLTableElement {
  const table = el("table", "mill-rates");
  const lanes = lanesOf(f);
  const heading = el(
    "tr",
    "k-dim",
    {},
    el("th", "k-s", { scope: "col", text: at.seconds ? "Last " + at.seconds + "s" : "Counting…" }),
    el("th", "", { scope: "col", text: "Live" }),
    el("th", "k-gold", { scope: "col", text: "Plan" }),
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
  row(el("span", "k-row", {}, yardIcon("bolt"), "Power draw"), powerText(at.draw), powerText(at.plannedDraw));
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
      const port = paths.length === 1 ? paths[0]?.port : undefined;
      const lane = typeof port === "number" ? lanes[port] : undefined;
      const via = port === "depot" ? "Cart stop" : lane && connection(f, lane);
      const name = el(
        "span",
        "k-row",
        {},
        pic(art.item(item)),
        ITEM_INFO[item]?.name,
        via ? el("span", "k-s k-dim", { text: via }) : null,
      );
      row(name, at.seconds ? num(actual) : "—", plan ? exact(plan) : "—");
    }
  }
  flow(true, at.input);
  flow(false, at.output);
  table.append(body);
  return table;
}

/** Outside coordinates, even on a turned building. Idle connections stay on
 * the list so a backed-up opening is easy to find before it moves anything. */
function openings(f: Factory, at: FactoryRates): HTMLElement[] {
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
  for (const r of at.lines) {
    if (r.port !== "depot") continue;
    rows.push(
      el(
        "div",
        "mill-lane",
        {},
        el("span", "k-dim", { text: "Cart stop" }),
        num(r.perHour) + " " + ITEM_INFO[r.item]?.many + "/h to the depot",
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
        exact(r.plan) + " " + ITEM_INFO[r.item]?.many + "/h planned",
      ),
    );
  return rows;
}

export function showFactoryRates(art: Art, id: number): void {
  const find = () => yardAt(S.home, -id)?.inside;
  const first = find();
  if (!first) return;
  openToolBox("Modular Machine rates", (life, close) => {
    let f = first,
      at = factoryRates(f);
    const live = el("div", "say k-s k-dim");
    const table = el("div");
    const detail = el("div", "k-col k-tight k-s");
    const summary = el("summary", "k-s");
    const ports = el("details", "mill-openings", {}, summary, detail);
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
    const result = el("div", "k-s k-gold", { role: "status" });
    const hint = el("div", "k-s k-dim");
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
      if (!lines.length) goal.value = "";
    }
    function refresh() {
      const issues: string[] = [];
      if (!at.connected) issues.push("No yard power");
      else if (at.speed < 100) issues.push("Grid at " + at.speed + "%");
      if (at.clock !== 1) issues.push("Clock at " + num(at.clock * 100) + "%");
      if (at.dark && at.connected) issues.push(at.dark + " out of reach");
      if (at.unset) issues.push(at.unset + " awaiting a recipe");
      live.textContent = issues.join(" · ");
      table.replaceChildren(ratesTable(art, f, at));
      const rows = openings(f, at);
      summary.textContent = at.lines.some((l) => l.port === "depot") ? "Wall openings and Cart stops" : "Wall openings";
      ports.hidden = !rows.length;
      detail.replaceChildren(...rows);
      aim();
      hint.textContent =
        !at.input.length && !at.output.length
          ? "Run a belt through a wall to count deliveries. Set a recipe to plan a line."
          : "Plan assumes the same clocks, enough power and clear belts." +
            (at.internal.length ? " Parts used inside cancel out." : "");
    }
    function aim() {
      const rate = output()?.plan ?? 0;
      const n = copiesFor(goal.valueAsNumber, rate);
      const message =
        !goal.value && !goal.validity.badInput
          ? ""
          : n === null
            ? "Enter a positive hourly target."
            : n === 1
              ? "This machine can meet that target at the planned rate."
              : "At the planned rate you need " + num(n) + " machines in total.";
      if (result.textContent !== message) result.textContent = message;
      result.hidden = !message;
    }
    life.on(goal, "input", aim);
    life.on(product, "change", aim);
    life.on(goal, "focus", () => goal.select());
    outputs();
    refresh();
    life.every(1000, () => {
      const now = find();
      if (!now) return close();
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
    return [live, table, hint, target, result, ports, el("div", "k-row end", {}, button("wood sm", ["Close"], close))];
  });
}
