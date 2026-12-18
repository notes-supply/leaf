import { arm, barrel, electric, hit, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";

export const rail = good(
  "rail",
  {
    order: 21,
    name: "Rail lance",
    many: "rail lances",
    detail: "A tungsten streak through three targets. Holds its line even through a charge.",
    bench: "clock",
    sample: "bell",
    step: 5,
    study: { tier: 9, cost: { steelfolio: 9700 }, needs: ["girders", "windings", "workshop", "turbines"] },
    make: { by: "workshop", ticks: 40, from: { girder: 1, coil: 2, cable: 1 } },
  },
  arm(["......^.", ".....*.^", "....*.*.", "...*.*..", "..+W*...", "..*+....", ".*+.+...", "=..+...."], {
    power: 55,
    reach: 346,
    arc: 0,
    wind: 517,
    recover: 721,
    cost: 32,
    hue: "^",
    recoil: 5,
    muzzle: 13,
    shot: { pattern: volley(), flight: straight(842, 4), impact: hit(3), trail: { length: 38 } },
    paint: barrel(13, true, (g) => {
      for (const x of [-3, 2]) {
        g.rect(x, -13, 2, 13, g.STEEL[1]);
        g.rect(x, -13, 1, 10, g.STEEL[3]);
        g.rect(x, -11, 2, 1, g.TEAL);
      }
      g.rect(-1, -12, 3, 10, g.IRON[1]);
      g.rect(0, -10, 1, 8, g.TEAL);
      g.rect(-2, -2, 5, 2, g.STEEL[2]);
      g.rect(3, -3, 2, 3, g.STEEL[1]);
    }),
    voice: electric(true),
  }),
);

export const plate = good(
  "plate",
  {
    order: 29,
    name: "Forge plate",
    many: "suits of forge plate",
    detail: "The heaviest protection in the Works. Give yourself time to breathe.",
    bench: "tailor",
    sample: "burr",
    step: 5,
    study: { tier: 9, cost: { steelfolio: 8100 }, needs: ["girders", "turbines"] },
    make: { by: "bench", ticks: 20, from: { steel: 2, cable: 1 } },
  },
  jacket("=+*^", { life: 176, recovery: 19 }, { shape: "plate", studs: true, quilting: true }),
);

export const piston = good(
  "piston",
  {
    order: 36,
    name: "Piston greaves",
    many: "piston greaves",
    detail: "A quick push from two tempered steel pistons.",
    bench: "tailor",
    sample: "bell",
    step: 5,
    study: { tier: 9, cost: { steelfolio: 7750 }, needs: ["steel", "pipework", "turbines"] },
    make: { by: "bench", ticks: 20, from: { steel: 2, pipe: 1 } },
  },
  footwear("=+*r", { distance: 53, cost: 19, cooldown: 499 }, { shape: "power", bindings: true }),
);
