import { bread, hatch, stack } from "../joinery.ts";
import type { Stop } from "../roadside.ts";

export const wheatley: Stop = {
  town: 6,
  name: "Wheatley",
  trade: "Bakehouse",
  hand: "Alba",
  side: -1,
  look: {
    top: "#79384c",
    trim: "#f8e6bd",
    detail: "apron",
    sleeves: "short",
    hair: "#542a1f",
    light: "#a35d3b",
    style: "short",
  },
  story: [
    "The little rolls go in last. They’re for the drivers waiting outside.",
    "How do you tell them apart?",
    "A pinch of salt for the wharf. Two cuts for the sawmill. The burnt one’s mine.",
  ],
  paint(g) {
    stack(g, 85, 10);
    g.ashlar(5, 50, 67, 58, 8);
    g.roof(0, 21, 79, 31, g.brick, 42);
    g.planks(24, 28, 29, 25, 11);
    g.roof(19, 15, 39, 14, g.plum, 35);
    g.windowPane(32, 34, 13, 12, true);
    g.windowPane(14, 63, 22, 19, true);
    hatch(g, 54, 108, 20, 34);
    for (const x of [7, 41, 64]) g.bar(x, 53, 4, 55);
    g.planter(11, 86, 28);
    g.oval(87, 81, 21, 26, g.CLAY[0]);
    g.stones(65, 85, 45, 22, 32);
    for (let i = 0; i < 4; i++) {
      const w = 12 + i * 4;
      g.rect(87 - w, 61 + 6 * i, w * 2, 5, g.CLAY[1]);
      g.rect(87 - w, 61 + 6 * i, w * 2, 1, g.CLAY[2]);
    }
    g.arch(73, 76, 28, 23, g.BARK[0]);
    g.arch(76, 79, 22, 17, g.INK);
    for (let i = 0; i < 8; i++) {
      const h = (i * 17) % 10;
      g.rect(79 + i * 2, 91 - h, 2, h + 6, g.CLAY[2]);
      g.rect(79 + i * 2, 94 - Math.floor(h / 2), 2, Math.floor(h / 2) + 4, g.GOLD[2]);
    }
    g.bar(69, 97, 37, 4);
    bread(g, 13, 107);
    g.lamp(43, 69);
    g.smoke(90, 9);
    g.glow(87, 90, 34, 0.76);
  },
  cargo(g) {
    g.bar(9, 24, 4, 22);
    g.bar(34, 24, 4, 22);
    bread(g, 11, 44);
    bread(g, 11, 31);
  },
};
