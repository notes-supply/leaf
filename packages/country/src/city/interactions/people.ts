import { barrows, isBench, type Neighbour, passing, PLACES } from "@sequoia-leaf/core/places.ts";
import { beasts } from "@sequoia-leaf/factory/field.ts";

import { enterClearing, trailWords } from "../range.ts";
import type { Walk } from "../walk.ts";
import { activity, type Line, offset, over, route, target } from "./kind.ts";

export function greet(w: Walk, id: Neighbour): Line {
  const { who, text, place } = passing(id, w.visit);
  return { who, text, offers: route("Walk to " + PLACES[place].name, place, w.streets) };
}
export const traders = activity({
  stand({ add, streets }, a, foot) {
    if (a.kind !== "pavilion") return;
    const seller = barrows[a.look];
    if (!seller) return;
    const { who, text, place } = seller;
    add(
      target(foot, {
        action: "stall",
        label: "Talk to " + who,
        priority: 5,
        hit: over(foot, 32, 62, 9),
        trader: { who, at: offset(foot, seller.offset, 3), light: 55 },
        use: () => ({ who, text, offers: route("Walk to " + PLACES[place].name, place, streets) }),
      }),
    );
  },
});

export const sample = activity({
  offer: ({ bench }, _, words) =>
    bench && !words.offers?.some((o) => o.preview)
      ? { label: "Show samples", link: { id: "samples", value: bench } }
      : undefined,
  service: { id: "samples", open: ({ value }, pages) => (isBench(value) ? () => pages.pack(value) : null) },
});
export const service = activity({
  offer: ({ services }) =>
    services?.includes("trails") ? { label: "Hunting trails", link: { id: "trails" } } : undefined,
  service: {
    id: "trails",
    open: ({ value }, pages) => {
      const trail = beasts.find((id) => id === value);
      return () => pages.pack(trail ?? "trails");
    },
  },
});
export const trails = activity({
  clearing({ add }, p) {
    add(
      target(p.post, {
        action: "trail",
        label: "Read the " + p.name.replace(/^The /, "") + " sign",
        use: () => ({
          who: p.name,
          object: true,
          text: trailWords(p),
          offers: [
            { label: p.danger ? "Enter open PvP" : "Enter clearing", select: (w) => w.go(enterClearing(p)) },
            { label: "Hunting trails", link: { id: "trails", value: p.beast } },
          ],
        }),
      }),
    );
  },
});
