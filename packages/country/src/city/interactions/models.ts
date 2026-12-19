import { PLACES } from "@sequoia-leaf/core/places.ts";

import { shopAddress, threshold } from "./houses.ts";
import { activity, distance, type Line, offset, over, route, target } from "./kind.ts";

export const models = activity({
  fitting({ add, streets }, inside, floor, fixture, at) {
    if (fixture.kind.interaction !== "model") return;
    add(
      target(at, {
        action: "inspect",
        label: "Explore the model",
        caption: "Explore",
        inside,
        floor,
        above: offset(at, 0, -fixture.h - 8),
        glyph: offset(at, 0, -fixture.h - 11),
        hit: over(at, fixture.w / 2, fixture.h + 6),
        priority: -2,
        use({ visit }) {
          const stops = streets.shops
            .filter((s) => s !== inside && s.town === inside.town && streets.active(s))
            .map((s) => ({ door: shopAddress(s), place: PLACES[s.use], away: distance(at, threshold(s)) }))
            .toSorted(
              (a, b) => Number(visit.met.has(a.place.host)) - Number(visit.met.has(b.place.host)) || a.away - b.away,
            );
          function stop(i: number): Line {
            const next = stops[i];
            if (!next) return { who: "Model street", object: true, text: "The tiny cart has the street to itself." };
            const { place, door } = next;
            return {
              who: place.name,
              text: place.sign.words,
              notes: [[0, 4, 7, 9, 7, 4][i % 6] ?? 0],
              object: true,
              offers: route("Walk there", door, streets),
              replies: stops.length > 1 ? [["Turn the crank", () => stop((i + 1) % stops.length)]] : [],
            };
          }
          return stop(0);
        },
      }),
    );
  },
});
