import { barrowLamp, barrows, booths, passing, PLACES } from "@sequoia-leaf/core/places.ts";
import { beasts } from "@sequoia-leaf/factory/field.ts";

import type { Errand } from "../errands.ts";
import { enterClearing, trailWords } from "../range.ts";
import type { Walk } from "../walk.ts";
import { localOrder } from "./dispatch.ts";
import { shopAddress } from "./houses.ts";
import { activity, type Line, offset, over, route, target } from "./kind.ts";

export function greet(w: Walk, caller: Errand): Line {
  const { who, text, place } = passing(caller.who, w.visit);
  const town = w.streets.residents.get(caller.id)?.home.town;
  if (town !== undefined) {
    const shops = w.streets.shops.filter((l) => l.town === town && w.streets.active(l));
    const shop = shops[caller.offset % shops.length];
    if (shop) {
      const door = PLACES[shop.use];
      const lines = door.directions;
      const tip = lines?.[Math.floor(caller.offset / shops.length) % lines.length];
      if (tip) return { who, text: tip, offers: route("Walk to " + door.name, shopAddress(shop), w.streets) };
    }
  }
  return { who, text, offers: route("Walk to " + PLACES[place].name, place, w.streets) };
}
export const traders = activity({
  stand({ add, streets }, a, foot) {
    if (a.kind === "stall") {
      const booth = booths[a.look];
      const town = streets.towns.find(
        ({ square: q }) => a.x >= q.x && a.x < q.x + q.w && a.y >= q.y && a.y < q.y + q.h,
      );
      if (!booth || !town) return;
      const { names, line, ask, answer } = booth.seller;
      const who = names[town.id % names.length] ?? names[0];
      const need = localOrder(streets, town.id, who);
      add(
        target(foot, {
          action: "stall",
          label: "Talk to " + who,
          priority: 5,
          hit: over(foot, 18, 44, 7),
          trader: {
            who,
            at: offset(foot, booth.angled ? 1 : 0, -10),
            counter: 5,
            light: { ...offset(foot, booth.angled ? 11 : -11, -26), radius: 41 },
          },
          use: () => ({
            who,
            text: line,
            replies: [[ask, () => ({ who, text: answer, offers: [need] })]],
            offers: [need],
          }),
        }),
      );
      return;
    }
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
        trader: {
          who,
          at: offset(foot, seller.offset, 3),
          light: { ...offset(foot, barrowLamp.x, barrowLamp.y), radius: barrowLamp.radius },
        },
        use: () => ({ who, text, offers: route("Walk to " + PLACES[place].name, place, streets) }),
      }),
    );
  },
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
        caption: p.name,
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
