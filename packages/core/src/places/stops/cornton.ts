import { hatch, sack } from "../joinery.ts";
import type { Stop } from "../roadside.ts";

export const cornton: Stop = {
  town: 5,
  name: "Cornton",
  trade: "Granary",
  hand: "Ira",
  side: 1,
  look: {
    top: "#62653e",
    trim: "#f5b95e",
    detail: "scarf",
    sleeves: "short",
    hair: "#8a4a30",
    light: "#a35d3b",
    style: "short",
  },
  story: [
    "Put your ear to the boards. Sounds like rain, doesn’t it?",
    "Is it leaking?",
    "That’s the grain settling. When it goes quiet we’ve got room for another cart.",
  ],
  paint(g) {
    for (const [x, y] of [
      [5, 34],
      [66, 20],
    ] as const) {
      for (let i = 0; i < 40; i++) {
        const n = Math.abs(i - 16);
        g.rect(x + i, y, 1, 108 - y, n > 17 ? g.EARTH[0] : i % 4 === 0 ? g.BARK[1] : n < 9 ? g.BARK[4] : g.BARK[3]);
      }
      for (let j = y + 10; j < 103; j += 16) {
        g.rect(x - 1, j, 42, 3, g.IRON[1]);
        g.rect(x, j, 35, 1, g.STEEL[2]);
      }
      for (let i = 0; i <= 19; i++) {
        const r = Math.ceil(i * 1.17);
        g.rect(x + 20 - r, y - 16 + i, 2 * r + 1, 1, g.CLAY[0]);
        g.rect(x + 20 - r, y - 16 + i, r + 6, 1, g.CLAY[1]);
        if (i % 3 === 0) g.rect(x + 20 - r, y - 16 + i, r + 6, 1, g.BARK[2]);
      }
      g.bar(x + 15, y - 16, 11, 3);
    }
    g.planks(34, 41, 44, 65, 58);
    g.roof(28, 21, 56, 22, g.moss, 36);
    g.windowPane(47, 48, 18, 14, true);
    hatch(g, 56, 109, 30, 34);
    for (const x of [18, 85]) {
      g.planks(x, 75, 11, 32, x);
      for (const dy of [0, 7, 14, 21, 28]) g.rect(x, 75 + dy, 11, 2, g.BARK[0]);
    }
    sack(g, 14, 109);
    sack(g, 23, 107);
    sack(g, 94, 108);
    g.lamp(73, 79);
  },
  cargo(g) {
    for (let i = 0; i < 2; i++) sack(g, 13 + i * 11, 33);
    for (let i = 0; i < 12; i++) {
      const x = 31 + ((i * 7) % 13);
      const y = 12 + ((i * 13) % 11);
      g.line(x, y, 37, 44, g.EARTH[2]);
      g.oval(x, y, 2, 4, g.GOLD[0]);
    }
    g.rect(31, 27, 13, 2, g.BARK[2]);
    sack(g, 9, 43);
    sack(g, 21, 47);
  },
};
