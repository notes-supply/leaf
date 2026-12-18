import { arm, barrel, hit, powder, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";

export const blunderbuss = good(
  "blunderbuss",
  {
    order: 14,
    name: "Twin bore",
    many: "twin bores",
    detail: "Two short barrels throw five pellets. Close the gap to land more than one.",
    bench: "garage",
    sample: "bell",
    step: 3,
    study: { tier: 2, cost: { shell: 9 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { shell: 2, ingot: 2 } },
  },
  arm(["......yy", ".....ySS", "....tsSy", "...sSrQ.", ".NyNSS..", "nBnns...", "b..N....", "...b...."], {
    power: 7,
    reach: 124,
    arc: 0,
    wind: 240,
    recover: 690,
    cost: 25,
    hue: "q",
    recoil: 5,
    muzzle: 9,
    shot: { pattern: volley(5, 0.54), flight: straight(342, 3), impact: hit(), trail: { length: 5, small: true } },
    paint: barrel(8, false, (g) => {
      const { CREAM, GOLD } = g;
      for (const x of [-4, 0]) {
        g.rect(x, -7, 4, 6, g.IRON[3]);
        g.rect(x, -8, 1, 6, g.STEEL[3]);
        g.rect(x + 3, -8, 1, 6, g.IRON[1]);
      }
      g.rect(-5, -9, 10, 2, GOLD[1]);
      g.rect(-3, -9, 3, 1, CREAM);
      g.rect(-1, -4, 1, 5, GOLD[0]);
    }),
    voice: powder(true),
  }),
);

export const glaze = good(
  "glaze",
  {
    order: 24,
    name: "Glaze jacket",
    many: "glaze jackets",
    detail: "Overlapping ceramic discs spread a blow.",
    bench: "tailor",
    sample: "burr",
    step: 3,
    study: { tier: 2, cost: { shell: 8 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { shell: 2, frame: 1 } },
  },
  jacket("muUw", { life: 118, recovery: 24 }, { shape: "jacket", quilting: true }),
);

export const clogs = good(
  "clogs",
  {
    order: 31,
    name: "Barge clogs",
    many: "barge clogs",
    detail: "Take a single long stride over a patch of trouble.",
    bench: "tailor",
    sample: "hart",
    step: 3,
    study: { tier: 2, cost: { shell: 7 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { hamper: 1, frame: 1 } },
  },
  footwear("bNLU", { distance: 54, cost: 22, cooldown: 860 }, { shape: "skates", blade: true }),
);
