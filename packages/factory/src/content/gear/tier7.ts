import { arm, barrel, hit, resonance, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";

export const prism = good(
  "prism",
  {
    order: 19,
    name: "Prism repeater",
    many: "prism repeaters",
    detail: "Three splinters of starlight leave the barrel a beat apart. Lead a moving target.",
    bench: "clock",
    sample: "hart",
    step: 5,
    study: { tier: 7, cost: { star: 3700 }, needs: ["lattices", "clockmaking", "starfolio"] },
    make: { by: "bench", ticks: 20, from: { lattice: 1, clock: 1 } },
  },
  arm(["......Pw", ".....PH.", "....PHO.", "..XPOH..", ".jXHX...", "jHH.P...", "X..X...."], {
    power: 12,
    reach: 235,
    arc: 0,
    wind: 136,
    recover: 626,
    cost: 23,
    hue: "P",
    shot: { pattern: volley(3, 0, 86), flight: straight(428, 3), impact: hit(), trail: { length: 12 } },
    paint: barrel(10, true, (g, rim) => {
      const { CREAM } = g;
      g.rect(-3, -5, 7, 6, g.LILAC[1]);
      g.rect(-2, -9, 5, 7, g.LILAC[2]);
      g.rect(-1, -11, 3, 7, rim);
      g.rect(-1, -10, 1, 6, CREAM);
      for (let i = 0; i < 3; i++) g.rect(-3 + i * 2, -2, 1, 1, rim);
      g.rect(3, -8, 1, 5, g.STEEL[3]);
    }),
    voice: resonance(10),
  }),
);

export const mirror = good(
  "mirror",
  {
    order: 27,
    name: "Mirror cloak",
    many: "mirror cloaks",
    detail: "Star crystal stitched into the collar catches the light.",
    bench: "tailor",
    sample: "bell",
    step: 5,
    study: { tier: 7, cost: { star: 2900 }, needs: ["lattices", "starfolio"] },
    make: { by: "bench", ticks: 20, from: { lattice: 1, glass: 2 } },
  },
  jacket("XHOP", { life: 132, recovery: 30 }, { shape: "cloak", tails: true }),
);

export const skip = good(
  "skip",
  {
    order: 34,
    name: "Signal steps",
    many: "signal steps",
    detail: "A crystal heel kicks you well clear.",
    bench: "tailor",
    sample: "hart",
    step: 5,
    study: { tier: 7, cost: { star: 3350 }, needs: ["lattices", "sleepers", "starfolio"] },
    make: { by: "bench", ticks: 20, from: { lattice: 1, sleeper: 1 } },
  },
  footwear("XHOW", { distance: 61, cost: 21, cooldown: 702 }, { shape: "boots", exhaust: true }),
);
