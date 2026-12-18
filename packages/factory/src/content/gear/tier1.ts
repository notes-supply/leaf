import { sound } from "@sequoia-leaf/core/craft.ts";

import { arm, haft, hit, straight, stringRelease, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";
import { strap } from "./strap.ts";

export const hook = good(
  "hook",
  {
    order: 1,
    name: "Briar hook",
    many: "briar hooks",
    detail: "Quick cuts. Land three in a row to tear through a shell.",
    bench: "garage",
    sample: "hart",
    step: 3,
    study: { tier: 1, cost: { gear: 6 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { tool: 1, brick: 1 } },
  },
  arm(["....ttt.", "...t..w.", "...Un.t.", "..gy....", "..G.....", ".N......", "b......."], {
    power: 12,
    reach: 38,
    arc: 1.04,
    wind: 94,
    recover: 205,
    cost: 12,
    hue: "l",
    third: 10,
    paint: haft((g) => {
      const { CREAM, GOLD, GREEN, LEAF, PAPER, WATER } = g;
      g.rect(-2, -8, 4, 4, GREEN[2]);
      g.rect(-3, -7, 4, 1, LEAF);
      g.line(0, -7, 4, -11, WATER[2], 2);
      g.rect(3, -11, 5, 2, WATER[3]);
      g.rect(6, -10, 2, 4, CREAM);
      g.rect(5, -7, 2, 2, PAPER[1]);
      g.rect(2, -10, 3, 1, CREAM);
      g.rect(-3, -9, 2, 2, GOLD[0]);
    }),
    voice: sound("kit.knocks", ({ brush, tap }) => {
      brush(3450, 0.11, 0.14, 0.27);
      tap(970, 0.096, 0.029, 0, 0.47);
    }),
  }),
);

export const bow = good(
  "bow",
  {
    order: 13,
    name: "Yew bow",
    many: "yew bows",
    detail: "Draw, release, slip away. An arrow carries across a clearing.",
    bench: "clock",
    sample: "hart",
    step: 3,
    study: { tier: 1, cost: { gear: 8 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { frame: 1, plank: 2 } },
  },
  arm([".Nn.....", ".a.Nn...", "..a..N..", "..a..n..", "...ayn..", "....aN..", ".....N..", "......b."], {
    power: 27,
    reach: 231,
    arc: 0,
    wind: 305,
    recover: 420,
    cost: 21,
    hue: "Y",
    muzzle: 0,
    shot: { pattern: volley(), flight: straight(335, 3), impact: hit(), trail: { shape: "fletching", length: 0 } },
    paint: (g) => {
      const { BARK, CREAM, GOLD, PAPER } = g;
      for (const s of [-1, 1]) {
        g.line(0, -4, 7 * s, -3, BARK[3], 2);
        g.line(7 * s, -3, 11 * s, 2, BARK[4], 2);
        g.line(11 * s, 2, 0, 5, PAPER[1]);
        g.rect(10 * s, 0, 2, 2, GOLD[0]);
      }
      g.rect(-2, -5, 5, 3, BARK[1]);
      g.rect(0, -9, 1, 16, PAPER[1]);
      g.rect(-1, -10, 3, 2, g.STEEL[3]);
      g.rect(0, -11, 1, 1, CREAM);
      g.rect(-1, 3, 3, 3, g.CLAY[2]);
    },
    voice: stringRelease(417, true),
  }),
);

export const shell = good(
  "shell",
  {
    order: 5,
    name: "Burr coat",
    many: "burr coats",
    detail: "Thick wood scales. More health, slower recovery.",
    bench: "tailor",
    sample: "burr",
    step: 3,
    study: { tier: 1, cost: { gear: 7 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { frame: 1, brick: 2 } },
  },
  jacket("dgGy", { life: 134, recovery: 18 }, { shape: "plate", studs: true }),
);

export const reed = good(
  "reed",
  {
    order: 9,
    name: "Reed shoes",
    many: "reed shoes",
    detail: "Slip aside for very little stamina.",
    bench: "tailor",
    sample: "hart",
    step: 3,
    study: { tier: 1, cost: { gear: 5 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { tool: 1, plank: 2 } },
  },
  footwear("dgGl", { distance: 43, cost: 15, cooldown: 820 }, { shape: "boots", feather: true }),
);

export const pouch = good(
  "pouch",
  {
    order: 39,
    name: "Tool belt",
    many: "tool belts",
    detail: "A loop for each tool. You can step aside without having to catch them.",
    bench: "tailor",
    sample: "burr",
    step: 3,
    study: { tier: 1, cost: { gear: 5 }, needs: [] },
    make: { by: "bench", ticks: 20, from: { plank: 2, tool: 1 } },
  },
  strap("bBNY", "twin", { cost: -3 }),
);
