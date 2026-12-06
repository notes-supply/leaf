/**
 * The land for sale on your yard's site, as a list in the yard's sheet ("Land", `views.ts`). On a yard
 * on its site a press on unowned ground walks there (`press.ts`), so this list and the plots' own
 * signs are where land is asked about. Each plot for sale: its name, under it what it costs now, and Show me,
 * which brings it into view with its card (the sheet's own `goTo`). Only on a yard on its site.
 */
import { plotPrice, plotState, type Yard } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";

import { layout } from "../layout.ts";
import { innerPoints } from "../shapes.ts";
import { S } from "../state.ts";
import { button, shows } from "./parts.ts";

/** The plots for sale, nearest the yard first: each its name, its price now, and the tile Show me brings into view (its sign's, else its middle). */
export function landForSale(y: Yard): { name: string; price: number; tile: number }[] {
  const { land } = y;
  const signs = layout(y).signs;
  return land.plots
    .filter((p) => plotState(y, p.plot).state === "for sale")
    .toSorted((a, b) => a.ring - b.ring || a.plot - b.plot)
    .map((p) => {
      const sign = signs.find((s) => s.plot.plot === p.plot);
      const at = sign ? { x: Math.floor(sign.x / 16), y: Math.floor(sign.y / 16) } : innerPoints(land)[p.plot];
      return { name: p.name, price: plotPrice(y, p.plot), tile: (at?.y ?? p.y) * land.w + (at?.x ?? p.x) };
    });
}

/** The Land view: the list, drawn again when it changes; `goTo` brings a tile into view, with its card. */
export function landView(host: HTMLElement, goTo: (i: number, card: boolean) => void): () => void {
  const list = el("div", "land-list");
  host.append(list);
  return shows(
    () => landForSale(S.world).map((p) => ({ name: p.name, price: p.price, tile: p.tile })),
    (rows) => {
      if (rows.length === 0) {
        list.replaceChildren(el("p", "k-label", { text: "No land is for sale yet." }));
        return;
      }
      list.replaceChildren(
        ...rows.map((r) =>
          el(
            "div",
            "k-row land",
            {},
            el(
              "div",
              "what",
              {},
              el("b", "k-name", { text: r.name }),
              el("span", "k-label", { text: coinsText(r.price) }),
            ),
            button("wood sm", ["Show me"], () => goTo(r.tile, true)),
          ),
        ),
      );
    },
  );
}
