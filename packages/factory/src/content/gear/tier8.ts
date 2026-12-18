import { arm, barrel, hit, ignition, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";
import { strap } from "./strap.ts";

export const plasma = good(
  "plasma",
  {
    order: 20,
    name: "Plasma driver",
    many: "plasma drivers",
    detail: "A slow ball of plasma cuts through the whole pack and blooms on the far side.",
    bench: "garage",
    sample: "bell",
    step: 5,
    study: { tier: 8, cost: { star: 7200 }, needs: ["cells", "hulls", "bulbs", "workshop", "starfolio"] },
    make: { by: "workshop", ticks: 40, from: { cell: 2, hull: 1, bulb: 1 } },
  },
  arm(["....11..", "...1.21.", "...121..", "..2WW3..", ".3212...", "j2W3....", "3..3...."], {
    power: 31,
    reach: 205,
    arc: 0,
    wind: 340,
    recover: 671,
    cost: 28,
    hue: "1",
    shot: {
      pattern: volley(),
      flight: straight(164, 9),
      impact: hit(3, { burst: 52 }),
      trail: { length: 18, fire: true },
    },
    paint: barrel(10, true, (g, rim) => {
      const { CREAM } = g;
      g.oval(0, -6, 5, 5, g.STEEL[0]);
      g.oval(0, -6, 4, 4, g.TEAL);
      g.oval(0, -6, 3, 3, g.IRON[2]);
      g.rect(-1, -8, 3, 5, rim);
      g.rect(-1, -8, 1, 3, CREAM);
      g.rect(-3, -11, 7, 1, g.STEEL[3]);
    }),
    voice: ignition(2.45),
  }),
);

export const flight = good(
  "flight",
  {
    order: 28,
    name: "Flight suit",
    many: "flight suits",
    detail: "A pressure shell with a slow, steady recovery.",
    bench: "tailor",
    sample: "moth",
    step: 5,
    study: { tier: 8, cost: { star: 6350 }, needs: ["cells", "hulls", "starfolio"] },
    make: { by: "bench", ticks: 20, from: { hull: 1, cell: 1 } },
  },
  jacket("321w", { life: 155, recovery: 23 }, { shape: "jacket", tubing: true }),
);

export const jets = good(
  "jets",
  {
    order: 35,
    name: "Jet boots",
    many: "jet boots",
    detail: "A long burst of thrust. Keep enough breath for landing.",
    bench: "garage",
    sample: "moth",
    step: 5,
    study: { tier: 8, cost: { star: 5300 }, needs: ["rocketfuel", "cells", "starfolio"] },
    make: { by: "bench", ticks: 20, from: { fuel: 1, cell: 1 } },
  },
  footwear("32W1", { distance: 81, cost: 29, cooldown: 950 }, { shape: "power", exhaust: true }),
);

export const thruster = good(
  "thruster",
  {
    order: 42,
    name: "Impulse belt",
    many: "impulse belts",
    detail: "Pulse jets fire at takeoff for a longer step. They soften the landing, too.",
    bench: "garage",
    sample: "swift",
    step: 5,
    study: { tier: 8, cost: { star: 6100 }, needs: ["hulls", "rocketfuel", "starfolio"] },
    make: { by: "bench", ticks: 20, from: { fuel: 1, hull: 1 } },
  },
  strap("32W1", "twin", { distance: 13, cost: -2 }),
);
