import { sound } from "@sequoia-leaf/core/craft.ts";

import { arm, barrel, electric, haft, hit, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";

export const hammer = good(
  "hammer",
  {
    order: 3,
    name: "Bell hammer",
    many: "bell hammers",
    detail: "A heavy blow interrupts a wind-up. Time it to break a charge.",
    bench: "garage",
    sample: "bell",
    step: 4,
    study: { tier: 5, cost: { spark: 500 }, needs: ["windings", "sparkfolio"] },
    make: { by: "bench", ticks: 20, from: { coil: 1, tool: 2 } },
  },
  arm(["...yy...", "..yWWy..", ".yWYYWy.", "yWYYWyo.", ".yWWyo..", "..yy.n..", "......n.", ".......b"], {
    power: 34,
    reach: 50,
    arc: 1.52,
    wind: 405,
    recover: 590,
    cost: 29,
    hue: "U",
    stagger: true,
    paint: haft((g) => {
      const { CREAM, GOLD } = g;
      g.rect(-7, -11, 14, 7, g.IRON[1]);
      g.rect(-6, -10, 12, 5, "#30605a");
      g.rect(-6, -11, 11, 1, "#63a793");
      for (const x of [-7, 5]) {
        g.rect(x, -11, 2, 7, GOLD[0]);
        g.rect(x, -11, 2, 2, GOLD[2]);
      }
      g.oval(0, -8, 3, 2, GOLD[0]);
      g.rect(-1, -9, 2, 3, GOLD[2]);
      g.rect(-1, -9, 1, 1, CREAM);
    }),
    voice: sound("kit.knocks", ({ brush, tap, chime }) => {
      brush(430, 0.28, 0.21, 0.33);
      tap(119, 0.28, 0.11, 0, 0.46);
      chime(-18, 0.35, 0.052, 0.1);
    }),
  }),
);

export const arc = good(
  "arc",
  {
    order: 17,
    name: "Arc carbine",
    many: "arc carbines",
    detail: "A copper dart leaps to a second target. Aim for a pair.",
    bench: "clock",
    sample: "moth",
    step: 4,
    study: { tier: 5, cost: { spark: 500 }, needs: ["windings", "pipework", "workshop", "sparkfolio"] },
    make: { by: "workshop", ticks: 40, from: { wire: 2, coil: 1, pipe: 1 } },
  },
  arm(["....W..W", "....y.W.", "...jyy..", "..jWy...", "..Wj.i..", ".iJJ....", "j..b...."], {
    power: 20,
    reach: 193,
    arc: 0,
    wind: 163,
    recover: 337,
    cost: 17,
    hue: "W",
    shot: {
      pattern: volley(),
      flight: straight(354, 4),
      impact: hit(1, { jump: 85 }),
      trail: { length: 12, crackle: true },
    },
    paint: barrel(10, false, (g, rim) => {
      const { CREAM, GOLD } = g;
      for (let i = 0; i < 3; i++) g.rect(-3, -3 - 2 * i, 7, 1, GOLD[1]);
      for (const x of [-3, 2]) {
        g.rect(x, -11, 2, 5, g.IRON[3]);
        g.rect(x, -11, 2, 2, rim);
      }
      g.line(-2, -9, 2, -11, CREAM);
    }),
    voice: electric(),
  }),
);

export const mesh = good(
  "mesh",
  {
    order: 25,
    name: "Copper mesh",
    many: "bolts of copper mesh",
    detail: "Coiled wire gives the hem extra weight.",
    bench: "tailor",
    sample: "hart",
    step: 4,
    study: { tier: 5, cost: { spark: 500 }, needs: ["breaker", "sparkfolio"] },
    make: { by: "bench", ticks: 20, from: { wire: 2, shell: 1 } },
  },
  jacket("Q6Ny", { life: 144, recovery: 22 }, { shape: "plate", studs: true, quilting: true }),
);

export const spur = good(
  "spur",
  {
    order: 10,
    name: "Hart spurs",
    many: "hart spurs",
    detail: "A long dash out of a charge.",
    bench: "garage",
    sample: "hart",
    step: 4,
    study: { tier: 5, cost: { spark: 500 }, needs: ["windings", "sparkfolio"] },
    make: { by: "bench", ticks: 20, from: { coil: 2, gear: 1 } },
  },
  footwear("QRrY", { distance: 66, cost: 24, cooldown: 980 }, { shape: "boots", rowel: true }),
);
