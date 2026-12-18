import { sound } from "@sequoia-leaf/core/craft.ts";

import { arm, haft, hit, lob, stringRelease, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";

export const mallet = good(
  "mallet",
  {
    order: 0,
    name: "Yard mallet",
    many: "yard mallets",
    detail: "Sweep an arc in front of you. A solid blow for very little metal.",
    bench: "garage",
    sample: "burr",
    step: 2,
    study: { tier: 0, cost: { plank: 4 }, needs: ["ingots"] },
    make: { by: "bench", ticks: 20, from: { plank: 2, ingot: 1 } },
  },
  arm(["..aN....", ".aNNn...", "aNyn....", "NnnN....", ".b..N...", ".....N..", "......b."], {
    power: 18,
    reach: 44,
    arc: 1.27,
    wind: 170,
    recover: 360,
    cost: 17,
    hue: "y",
    paint: haft((g) => {
      const { BARK, GOLD, PAPER } = g;
      g.rect(-5, -10, 10, 5, BARK[2]);
      g.rect(-5, -10, 10, 2, BARK[4]);
      g.rect(-3, -10, 4, 1, PAPER[0]);
      g.rect(-5, -10, 2, 5, PAPER[0]);
      g.rect(3, -10, 2, 5, PAPER[0]);
      g.rect(-1, -9, 2, 2, GOLD[1]);
    }),
    voice: sound("kit.knocks", ({ brush, tap }) => {
      brush(480, 0.18, 0.18, 2.4);
      tap(132, 0.13, 0.048, 0, 0.7);
    }),
  }),
);

export const sling = good(
  "sling",
  {
    order: 12,
    name: "Stone sling",
    many: "stone slings",
    detail: "A snappy shot from a leather cup. Keep moving between throws.",
    bench: "clock",
    sample: "burr",
    step: 2,
    study: { tier: 0, cost: { plank: 4 }, needs: ["ingots"] },
    make: { by: "bench", ticks: 20, from: { plank: 1, stone: 2 } },
  },
  arm([".bb..bb.", ".aN..aN.", "..N..n..", "..nssn..", "..nwwN..", "...NB...", "...nB...", "...B...."], {
    power: 15,
    reach: 150,
    arc: 0,
    wind: 145,
    recover: 332,
    cost: 13,
    hue: "N",
    muzzle: 0,
    shot: { pattern: volley(), flight: lob(252, 4, 10), impact: hit(), trail: { shape: "pebble", length: 0 } },
    paint: (g) => {
      const { BARK, CREAM, GOLD } = g;
      g.line(-4, -9, 0, 2, BARK[4], 2);
      g.line(4, -9, 0, 2, BARK[3], 2);
      g.rect(-3, -9, 6, 3, BARK[1]);
      g.rect(-2, -10, 4, 3, g.STEEL[2]);
      g.rect(-2, -10, 2, 1, CREAM);
      g.rect(-1, 0, 3, 5, BARK[2]);
      g.rect(-1, 1, 3, 1, GOLD[1]);
    },
    voice: stringRelease(235),
  }),
);

export const canvas = good(
  "canvas",
  {
    order: 4,
    name: "Canvas coat",
    many: "canvas coats",
    detail: "A sturdy first coat, with room to breathe.",
    bench: "tailor",
    sample: "burr",
    step: 2,
    study: { tier: 0, cost: { plank: 4 }, needs: ["ingots"] },
    make: { by: "bench", ticks: 20, from: { plank: 1, brick: 2 } },
  },
  jacket("bNaw", { life: 100, recovery: 26 }, { shape: "jacket" }),
);

export const work = good(
  "work",
  {
    order: 8,
    name: "Work boots",
    many: "work boots",
    detail: "A short, sure step.",
    bench: "tailor",
    sample: "hart",
    step: 2,
    study: { tier: 0, cost: { plank: 5 }, needs: ["ingots"] },
    make: { by: "bench", ticks: 20, from: { plank: 1, ingot: 2 } },
  },
  footwear("xBNL", { distance: 45, cost: 26, cooldown: 920 }, { shape: "boots" }),
);
