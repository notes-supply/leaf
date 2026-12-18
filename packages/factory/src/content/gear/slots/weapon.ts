import { sound } from "@sequoia-leaf/core/craft.ts";

import { type Arm, position } from "../kind.ts";

const bare: Arm = {
  power: 9,
  reach: 30,
  arc: 1.04,
  wind: 124,
  recover: 325,
  cost: 12,
  hue: "w",
  paint(g) {
    g.rect(-2, -2, 5, 4, g.BARK[2]);
    g.rect(-2, -2, 4, 2, g.PAPER[0]);
    g.rect(-1, -1, 3, 1, g.PAPER[1]);
  },
  voice: sound("kit.steps", ({ brush }) => brush(660, 0.115, 0.11, 0.44)),
};
export const weapon = position("weapon", 0, "Weapon", "hands", "Bare hands", { weapon: bare });
