// All of it read from the catalogue of Leaf's view, so a banner before its release opens has nothing to show.
import { isPersonId, nameOf, portrait } from "@sequoia-leaf/figures/sprites.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { featuredOf, type PullsView, type Rarity } from "@sequoia-leaf/pulls";
import { catalogOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { abilityShort, figureIn, traitsOf } from "@sequoia-leaf/raid/content/figures.ts";
import { traitIn } from "@sequoia-leaf/raid/content/traits.ts";

import { dayAndTime, type Odds, rules, type Showing } from "./pulls.ts";

const featuredRarities = (view: Pick<PullsView, "era">, pool: string): Rarity[] => [
  ...new Set(featuredOf(catalogOf(view), pool).map((f) => f.rarity)),
];

export const rulesFor = (view: Pick<PullsView, "era">, b: Showing | null): Odds[] =>
  rules(b?.name ?? null, b ? featuredRarities(view, b.id) : []);

export function bannerHead(view: Pick<PullsView, "era">, open: boolean, b: Showing | null): HTMLElement[] {
  if (!open) return [];
  return [el("div", "k-over", { text: b ? `Until ${dayAndTime(b.until)}` : "Always open" }), ...featuredBlock(view, b)];
}

function featuredBlock(view: Pick<PullsView, "era">, b: Showing | null): HTMLElement[] {
  const all = b ? featuredOf(catalogOf(view), b.id) : [];
  if (!b || all.length === 0) return [];
  const featured = all.filter((f) => !isPersonId(f.id));
  const cat = catalogOf(view);
  const headliner = figureIn(cat, b.headliner);
  return [
    el(
      "div",
      "k-plaque grove-headliner",
      {},
      el(
        "span",
        "k-row",
        {},
        ...traitsOf(cat, b.headliner).map((t) => el("span", "k-chip", { text: traitIn(cat, t).name })),
      ),
      headliner.ability ? el("span", "k-read", { text: abilityShort(cat, b.headliner, 1) }) : null,
    ),
    ...(featured.length === 0
      ? []
      : [
          el(
            "div",
            "grove-featured",
            {},
            el("span", "k-over", { text: "Featured" }),
            el(
              "span",
              "k-row",
              {},
              ...featured.map((f) => {
                const c = portrait(f.id);
                c.setAttribute("role", "img");
                c.setAttribute("aria-label", nameOf(cat, f.id));
                c.title = nameOf(cat, f.id);
                return c;
              }),
            ),
          ),
        ]),
  ];
}
