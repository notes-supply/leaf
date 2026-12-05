/**
 * The Grove's plaque of pulls towards a top prize in the pool on show: "Top prize: 34 of 80" over
 * its bar, then what that count means there in a few plain words (`pityHint`); on a banner while
 * others are open too, that the count is theirs as well ("Counted across all banners", which a
 * phone shows too); then, after a lost 50/50 on a banner, who the next top prize is, here and on
 * another banner. An upright screen (a phone) has no room under the count for what it means, so
 * the page's CSS puts that away there; the rules behind the Prizes' "?" say it in full. `pulls.ts`
 * words it, from `RATES`.
 */

import { el } from "@sequoia-leaf/kit/dom.ts";
import { type Counters, RATES } from "@sequoia-leaf/pulls";

import { owedLine, pityHint, pityLine, SHARED, type Showing } from "./pulls.ts";

/** The plaque for the counters `c` of the pool on show: a banner (`b`), or the always-open pool, with `open` banners shown. */
export function pityPlaque(c: Counters, b: Showing | null, open: number): HTMLElement {
  const bar = el("i");
  bar.style.setProperty("--v", `${(c.top / RATES.top.certainAt) * 100}%`);
  const several = open > 1;
  const owed = b ? owedLine(c, b.name, several) : null;
  return el(
    "div",
    "k-plaque grove-pity",
    {},
    el("span", "", {}, "Top prize: ", el("b", "", { text: pityLine(c) })),
    el("div", "k-bar", {}, bar),
    el("div", "k-d grove-pity-how", { text: pityHint(b, open > 0) }),
    b && several ? el("div", "k-read", { text: SHARED }) : null,
    owed ? el("div", "k-read", { text: owed }) : null,
  );
}
