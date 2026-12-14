/** Land in the yard sheet. Reading a name keeps the list in place. Show me takes
 * the member to the sign on the map, as it does from the other sheet views. */
import { isBare, type Item, ITEM_INFO, type Plot, plotPrice, plotState, type Yard } from "@sequoia-leaf/factory";
import { link, thing } from "@sequoia-leaf/kit/card.ts";
import { amount, el, icon } from "@sequoia-leaf/kit/dom.ts";
import { tilesText } from "@sequoia-leaf/kit/say.ts";

import { layout } from "../layout.ts";
import { innerPoints } from "../shapes.ts";
import { S } from "../state.ts";
import { groundOf } from "./ground.ts";
import { button, shows } from "./parts.ts";
import { itemRef, plotRef, tileRef } from "./refs.ts";

interface Sale {
  readonly plot: Plot;
  readonly name: string;
  readonly price: number;
  readonly tile: number;
  readonly ground: readonly (readonly [Item, number])[];
  readonly stream: number | null;
  readonly bare: boolean;
}

/** The plots for sale, nearest the yard first. Show me goes to the sign, or the middle with no sign. */
export function landForSale(y: Yard): Sale[] {
  const { land } = y;
  const signs = layout(y).signs;
  const plots = groundOf(land);
  return land.plots
    .filter((p) => plotState(y, p.plot).state === "for sale")
    .toSorted((a, b) => a.ring - b.ring || a.plot - b.plot)
    .map((p) => {
      const sign = signs.find((s) => s.plot.plot === p.plot);
      const at = sign ? { x: Math.floor(sign.x / 16), y: Math.floor(sign.y / 16) } : innerPoints(land)[p.plot];
      const ground = plots[p.plot];
      return {
        plot: p.plot,
        name: p.name,
        price: plotPrice(y, p.plot),
        tile: (at?.y ?? p.y) * land.w + (at?.x ?? p.x),
        ground: ground?.ground ?? [],
        stream: ground?.stream ?? null,
        bare: isBare(land, p.plot),
      };
    });
}

const matches = (r: Sale, choice: string): boolean =>
  !choice ||
  choice === plotRef(r.plot) ||
  (choice === "stream" && r.stream !== null) ||
  (choice === "bare" && r.bare) ||
  r.ground.some(([k]) => itemRef(k) === choice);

/** One chooser for a deposit someone needs or a plot they know by name. */
function plotIndex(rows: readonly Sale[], choice: string, change: (choice: string) => void): HTMLElement {
  const names = new Map<string, string>();
  for (const r of rows) {
    for (const [k] of r.ground) names.set(itemRef(k), ITEM_INFO[k]?.name ?? "");
    if (r.stream !== null) names.set("stream", "Stream");
    if (r.bare) names.set("bare", "Bare land");
  }
  const group = (label: string, entries: [string, string][]) =>
    el(
      "optgroup",
      "",
      { label },
      ...entries
        .toSorted((a, b) => a[1].localeCompare(b[1]))
        .map(([value, text]) => el("option", "", { value, text, selected: value === choice })),
    );
  const pick = el(
    "select",
    "k-select",
    {
      "aria-label": "Find a plot",
      onkeydown: (e) => e.stopPropagation(),
      onchange: () => change(pick.value),
    },
    el("option", "", { value: "", text: `All plots (${rows.length})` }),
    group("By resource", [...names]),
    group(
      "By name",
      rows.map((r) => [plotRef(r.plot), r.name]),
    ),
  );
  return el("div", "k-select-box land-index", {}, pick, icon("down"));
}

function listing(r: Sale, goTo: (i: number, card: boolean) => void): HTMLElement {
  const name = el("span", "k-name k-thing-name", { text: r.name });
  link(name, plotRef(r.plot));
  return el(
    "div",
    "land-sale",
    {},
    el(
      "div",
      "k-row land",
      {},
      el("div", "what", {}, name, amount("coin", r.price)),
      button("wood sm", ["Show me"], () => goTo(r.tile, true)),
    ),
    el(
      "div",
      "land-ground",
      {},
      ...r.ground.map(([k, n]) => thing(itemRef(k), { note: tilesText(n) })),
      r.stream !== null ? thing(tileRef(r.stream), { name: "Stream" }) : null,
      r.bare ? el("span", "k-dim", { text: "Bare land" }) : null,
    ),
  );
}

export function landView(host: HTMLElement, goTo: (i: number, card: boolean) => void): () => void {
  const list = el("div", "land-list k-scroll");
  let choice = "";
  return shows(
    () => landForSale(S.world),
    (rows) => {
      if (rows.length === 0) {
        host.replaceChildren(el("p", "k-label", { text: "No land is for sale yet." }));
        return;
      }
      if (!rows.some((r) => matches(r, choice)) || rows.length < 6) choice = "";
      const draw = () => list.replaceChildren(...rows.filter((r) => matches(r, choice)).map((r) => listing(r, goTo)));
      draw();
      if (rows.length < 6) host.replaceChildren(list);
      else
        host.replaceChildren(
          plotIndex(rows, choice, (value) => {
            choice = value;
            draw();
            list.scrollTop = 0;
          }),
          list,
        );
    },
  );
}
