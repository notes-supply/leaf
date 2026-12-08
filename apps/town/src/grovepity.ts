import { el } from "@sequoia-leaf/kit/dom.ts";
import { type Counters, RATES } from "@sequoia-leaf/pulls";

import { askButton, FAQ_TITLE } from "./grovefaq.ts";
import { owedLine, pityLine, type Showing } from "./pulls.ts";

export function pityPlaque(c: Counters, b: Showing | null, open: number, ask: () => void): HTMLElement {
  const bar = el("i");
  bar.style.setProperty("--v", `${(c.top / RATES.top.certainAt) * 100}%`);
  const owed = b ? owedLine(c, b.name, open > 1) : null;
  return el(
    "div",
    "k-plaque grove-pity",
    {},
    el("span", "", {}, "Top prize: ", el("b", "", { text: pityLine(c) })),
    el("div", "k-bar", {}, bar),
    askButton("grove-pity-faq", FAQ_TITLE, "faq", ask),
    owed ? el("div", "k-read", { text: owed }) : null,
  );
}
