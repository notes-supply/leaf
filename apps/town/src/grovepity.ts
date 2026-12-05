/**
 * The Grove's plaque of pulls towards a top prize in the pool on show: "Top prize: 34 of 80", its
 * bar, and a "?" in the same row that opens a few plain questions and answers about top prizes
 * (`grovefaq.ts`); then, after a lost 50/50 on a banner, who the next top prize is, here and on
 * another banner. The "?" is no taller than the count, so it costs the plaque no height. `pulls.ts`
 * words it, from `RATES`.
 */

import { el } from "@sequoia-leaf/kit/dom.ts";
import { type Counters, RATES } from "@sequoia-leaf/pulls";

import { askButton, FAQ_TITLE } from "./grovefaq.ts";
import { owedLine, pityLine, type Showing } from "./pulls.ts";

/**
 * The plaque for the counters `c` of the pool on show: a banner (`b`), or the always-open pool, with
 * `open` banners shown; its "?" calls `ask`.
 */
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
