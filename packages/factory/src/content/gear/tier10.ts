import { arm, barrel, electric, haft, hit, resonance, seek, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";
import { strap } from "./strap.ts";

export const nova = good(
  "nova",
  {
    order: 22,
    name: "Orbit launcher",
    many: "orbit launchers",
    detail: "A pair of guided stars peel apart, then turn towards their quarry.",
    bench: "garage",
    sample: "bell",
    step: 5,
    study: {
      tier: 10,
      cost: { steelfolio: 14200 },
      needs: ["hullplates", "dishes", "rocketfuel", "workshop", "turbines"],
    },
    make: { by: "workshop", ticks: 40, from: { steelhull: 1, dish: 1, fuel: 1 } },
  },
  arm([".....PO.", "...P.H.O", "..X.wOH.", "..HHWO..", ".OWHO...", "H.XO....", ".X.H...."], {
    power: 22,
    reach: 263,
    arc: 0,
    wind: 260,
    recover: 730,
    cost: 26,
    hue: "O",
    shot: {
      pattern: volley(2, 0.86),
      flight: seek(226, 5, 3.85),
      impact: hit(1, { burst: 31 }),
      trail: { length: 19, fire: true },
    },
    paint: barrel(10, true, (g, rim) => {
      const { CREAM } = g;
      g.rect(-4, -6, 9, 5, g.LILAC[1]);
      for (const x of [-4, 1]) {
        g.rect(x, -10, 4, 7, g.LILAC[2]);
        g.rect(x + 1, -12, 2, 6, rim);
        g.rect(x + 1, -10, 1, 3, CREAM);
        g.rect(x, -5, 4, 1, g.STEEL[3]);
      }
      g.rect(-1, -4, 3, 3, g.TEAL);
    }),
    voice: resonance(5),
  }),
);

export const sabre = good(
  "sabre",
  {
    order: 23,
    name: "Phase sabre",
    many: "phase sabres",
    detail: "A broad arc of light. Every third cut releases a wave.",
    bench: "clock",
    sample: "bell",
    step: 5,
    study: { tier: 10, cost: { steelfolio: 13900 }, needs: ["hullplates", "lattices", "turbines"] },
    make: { by: "bench", ticks: 20, from: { steelhull: 1, lattice: 2 } },
  },
  arm([".......w", "......wW", ".....wW.", "..P.wW..", "...wW...", "..*XP...", ".+..P...", "P......."], {
    power: 22,
    reach: 58,
    arc: 1.42,
    wind: 138,
    recover: 313,
    cost: 16,
    hue: "W",
    shot: {
      pattern: volley(),
      flight: straight(284, 10),
      impact: hit(3),
      trail: { shape: "crescent", length: 0 },
      every: 3,
      distance: 187,
    },
    paint: haft((g) => {
      const { CREAM } = g;
      g.rect(-1, -11, 3, 10, g.TEAL);
      g.rect(0, -12, 1, 10, CREAM);
      g.rect(-4, -2, 9, 2, g.STEEL[2]);
      g.rect(-1, -2, 3, 2, g.LILAC[3]);
    }),
    voice: electric(),
  }),
);

export const halo = good(
  "halo",
  {
    order: 30,
    name: "Halo suit",
    many: "halo suits",
    detail: "A powered lining for long exchanges.",
    bench: "tailor",
    sample: "bell",
    step: 5,
    study: { tier: 10, cost: { steelfolio: 10900 }, needs: ["hullplates", "cells", "turbines"] },
    make: { by: "bench", ticks: 20, from: { steelhull: 1, cell: 2 } },
  },
  jacket("XOWw", { life: 148, recovery: 37 }, { shape: "plate", tubing: true }),
);

export const phase = good(
  "phase",
  {
    order: 37,
    name: "Phase treads",
    many: "phase treads",
    detail: "Slip past a charge, then step back into reach.",
    bench: "tailor",
    sample: "moth",
    step: 5,
    study: { tier: 10, cost: { steelfolio: 11300 }, needs: ["hullplates", "dishes", "turbines"] },
    make: { by: "bench", ticks: 20, from: { steelhull: 1, dish: 1 } },
  },
  footwear("=HWw", { distance: 72, cost: 19, cooldown: 603 }, { shape: "power", exhaust: true }),
);

export const aegis = good(
  "aegis",
  {
    order: 43,
    name: "Aegis belt",
    many: "aegis belts",
    detail: "A ring of steel plates floats clear of your coat. Each takes a little of the blow.",
    bench: "tailor",
    sample: "bell",
    step: 5,
    study: { tier: 10, cost: { steelfolio: 12100 }, needs: ["hullplates", "lattices", "turbines"] },
    make: { by: "bench", ticks: 20, from: { lattice: 1, steelhull: 1 } },
  },
  strap("=+^W", "dial", { life: 22, recovery: 2 }),
);
