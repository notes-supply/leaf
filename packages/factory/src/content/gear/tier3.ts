import { sound } from "@sequoia-leaf/core/craft.ts";

import { arm, barrel, haft, hit, powder, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";

export const pike = good(
  "pike",
  {
    order: 2,
    name: "Lamp pike",
    many: "lamp pikes",
    detail: "A long, narrow thrust. Keep them at the tip.",
    bench: "clock",
    sample: "hart",
    step: 3,
    study: { tier: 3, cost: { timber: 65 }, needs: ["workshop", "oilpress"] },
    make: { by: "bench", ticks: 20, from: { lantern: 1, pole: 1 } },
  },
  arm(["......Yw", ".....wwY", "....yrY.", "...vr...", "..n..r..", ".n......", "n......."], {
    power: 23,
    reach: 72,
    arc: 0.53,
    wind: 220,
    recover: 410,
    cost: 20,
    hue: "r",
    thrust: true,
    paint: haft((g) => {
      const { BARK, CORAL, CREAM, GOLD, SKY } = g;
      g.rect(-1, -12, 2, 6, GOLD[1]);
      g.rect(-2, -10, 4, 3, CORAL);
      g.rect(0, -13, 1, 5, CREAM);
      g.rect(-2, -7, 4, 2, GOLD[0]);
      g.rect(-3, -6, 3, 2, SKY[4]);
      g.rect(-5, -5, 3, 2, CORAL);
      g.rect(-1, 7, 2, 3, BARK[3]);
    }),
    voice: sound("kit.knocks", ({ brush, tap }) => {
      brush(820, 0.16, 0.12, 3.8);
      tap(541, 0.19, 0.042, 0.037, 1.56);
    }),
  }),
);

export const pistol = good(
  "pistol",
  {
    order: 15,
    name: "Spark pistol",
    many: "spark pistols",
    detail: "A short brass sidearm. Low kick and quick follow-up shots.",
    bench: "garage",
    sample: "bell",
    step: 3,
    study: { tier: 3, cost: { timber: 75 }, needs: ["workshop", "oilpress"] },
    make: { by: "workshop", ticks: 40, from: { ingot: 1, oil: 1, tool: 1 } },
  },
  arm(["....yyS.", "..StSSs.", "nNyyyob.", "bNn..o..", ".nbooo..", ".Nb.....", ".b......"], {
    power: 14,
    reach: 177,
    arc: 0,
    wind: 85,
    recover: 245,
    cost: 11,
    hue: "y",
    muzzle: 8,
    shot: { pattern: volley(), flight: straight(440, 3), impact: hit(), trail: { length: 5, small: true } },
    paint: barrel(8, false, (g) => {
      const { CREAM, GOLD } = g;
      g.rect(-2, -8, 5, 2, GOLD[1]);
      g.rect(-2, -8, 3, 1, CREAM);
      g.rect(3, -2, 1, 4, GOLD[0]);
      g.rect(-2, 2, 2, 2, g.CLAY[2]);
    }),
    voice: powder(),
  }),
);

export const silk = good(
  "silk",
  {
    order: 6,
    name: "Lamplighter",
    many: "lamplighters",
    detail: "Light sleeves give up protection to recover stamina quickly.",
    bench: "tailor",
    sample: "moth",
    step: 3,
    study: { tier: 3, cost: { timber: 55 }, needs: ["oilpress"] },
    make: { by: "bench", ticks: 20, from: { oil: 1, hamper: 1 } },
  },
  jacket("zVpr", { life: 90, recovery: 36 }, { shape: "cloak", scarf: true }),
);

export const skates = good(
  "skates",
  {
    order: 32,
    name: "Lantern skates",
    many: "lantern skates",
    detail: "A quick pair of short steps between swings.",
    bench: "clock",
    sample: "burr",
    step: 3,
    study: { tier: 3, cost: { timber: 60 }, needs: ["workshop", "oilpress"] },
    make: { by: "bench", ticks: 20, from: { lantern: 1, gear: 2 } },
  },
  footwear("uvpy", { distance: 40, cost: 18, cooldown: 638 }, { shape: "skates", blade: true }),
);
