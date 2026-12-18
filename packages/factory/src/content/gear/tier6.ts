import { arm, barrel, hit, ignition, lob, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";
import { strap } from "./strap.ts";

export const pitchgun = good(
  "pitchgun",
  {
    order: 18,
    name: "Cinder gun",
    many: "cinder guns",
    detail: "Pitch bursts in a ring on impact or at the end of its flight.",
    bench: "garage",
    sample: "burr",
    step: 4,
    study: { tier: 6, cost: { spark: 1750 }, needs: ["varnishing", "pipework", "fireworks", "workshop", "sparkfolio"] },
    make: { by: "workshop", ticks: 40, from: { varnish: 1, pipe: 1, firework: 1 } },
  },
  arm([".....rY.", "....Rry.", "...FQy..", "..jjLR..", ".Fyry...", "FFRRi...", "b...i..."], {
    power: 32,
    reach: 173,
    arc: 0,
    wind: 295,
    recover: 603,
    cost: 26,
    hue: "q",
    shot: {
      pattern: volley(),
      flight: lob(186, 5, 13),
      impact: hit(1, { burst: 41 }),
      trail: { length: 17, fire: true },
    },
    paint: barrel(10, false, (g) => {
      const { GOLD } = g;
      g.rect(-4, -6, 9, 5, g.CLAY[1]);
      g.rect(-3, -5, 7, 3, g.CLAY[2]);
      g.rect(-2, -5, 2, 3, GOLD[1]);
      g.rect(-3, -9, 7, 2, g.IRON[4]);
      g.rect(-3, -10, 7, 1, GOLD[2]);
      g.rect(2, -6, 2, 5, g.IRON[1]);
    }),
    voice: ignition(0.38),
  }),
);

export const oilskin = good(
  "oilskin",
  {
    order: 26,
    name: "Oilskin",
    many: "oilskins",
    detail: "Resin seals the seams without weighing you down.",
    bench: "tailor",
    sample: "moth",
    step: 4,
    study: { tier: 6, cost: { spark: 1370 }, needs: ["varnishing", "sparkfolio"] },
    make: { by: "bench", ticks: 20, from: { varnish: 2, hamper: 1 } },
  },
  jacket("bMyY", { life: 116, recovery: 33 }, { shape: "jacket" }),
);

export const grips = good(
  "grips",
  {
    order: 33,
    name: "Road grips",
    many: "road grips",
    detail: "A light tread with an easy recovery.",
    bench: "tailor",
    sample: "burr",
    step: 4,
    study: { tier: 6, cost: { spark: 1250 }, needs: ["tarring", "sparkfolio"] },
    make: { by: "bench", ticks: 20, from: { tarmac: 1, tool: 1 } },
  },
  footwear("Ikjy", { distance: 48, cost: 14, cooldown: 760 }, { shape: "boots", bindings: true }),
);

export const quench = good(
  "quench",
  {
    order: 41,
    name: "Quench belt",
    many: "quench belts",
    detail: "A stoppered canteen from the kiln crew. Recover more breath between swings.",
    bench: "garage",
    sample: "swift",
    step: 4,
    study: { tier: 6, cost: { spark: 1580 }, needs: ["pipework", "varnishing", "sparkfolio"] },
    make: { by: "bench", ticks: 20, from: { pipe: 1, varnish: 1 } },
  },
  strap("RQqY", "flask", { recovery: 6 }),
);
