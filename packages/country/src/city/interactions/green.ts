import { addresses } from "@sequoia-leaf/core/places.ts";
import type { Point } from "@sequoia-leaf/world";
import { WEST_GATE } from "@sequoia-leaf/world/city";

import { benches, well } from "../green.ts";
import { activity, offset, over, type Prompt, route, target } from "./kind.ts";

export const greenAt = ([dx, dy]: readonly [number, number]) => ({
  x: WEST_GATE.x * 16 + dx,
  y: WEST_GATE.y * 16 + dy,
});
function seat(at: Point): Prompt {
  return target(at, {
    action: "sit",
    label: "Sit down",
    hit: over(at, 16, 14),
    use: (w, p) => {
      if (w.streets.occupied.has(p)) return { who: "Bench", object: true, text: "Someone’s sitting here." };
      w.streets.occupied.add(p);
      w.seat = p;
      w.body.way = 0;
      return;
    },
  });
}
export const seats = activity({
  prepare({ add }) {
    for (const xy of benches) add(seat(greenAt(xy)));
  },
  stand({ add }, a, foot) {
    if (a.kind === "bench") add(seat(foot));
  },
  moving(w) {
    return w.seat
      ? target(w.seat, {
          action: "rise",
          label: "Stand up",
          glyph: offset(w.seat, 0, -32),
          score: () => -1,
          priority: -3,
          immediate: true,
          hit: over(w.seat, 16, 26),
          use: (v) => v.rise(),
        })
      : null;
  },
});
function spring(at: Point) {
  return target(at, {
    action: "well",
    label: "Listen at the well",
    caption: "Listen",
    use: (w) => ({
      who: "The old well",
      object: true,
      notes: [0],
      text: "A bell sounds far below the water.",
      replies: [
        [
          "Sing into the well",
          () => {
            const tower = addresses.find((s) => s.services?.includes("chimes"));
            return {
              who: "The old well",
              object: true,
              notes: w.visit.tune ? [0, 7, 3, 0] : [0, 7, 3],
              text: w.visit.tune
                ? "Low, high, low, home. The water gives all four notes back."
                : "Three notes come back. There’s a long silence where the fourth should be.",
              offers: tower ? route("Walk to " + tower.name, tower.id, w.streets) : [],
            };
          },
        ],
      ],
    }),
  });
}
export const wells = activity({
  prepare({ add }) {
    add(spring(greenAt(well)));
  },
  stand({ add }, a, foot) {
    if (a.kind === "well") add(spring(foot));
  },
});
