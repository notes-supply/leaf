import { hatch, tackle } from "../joinery.ts";
import type { Stop, StreetArt } from "../roadside.ts";

function barrel(g: StreetArt, x: number, y: number) {
  g.oval(x, y - 9, 8, 10, g.INK);
  g.rect(x - 6, y - 16, 13, 16, g.BARK[2]);
  g.rect(x - 4, y - 15, 4, 14, g.BARK[4]);
  for (const i of [-5, 0, 4]) g.rect(x + i, y - 15, 1, 14, g.BARK[1]);
  for (const k of [3, 13]) {
    g.rect(x - 7, y - k - 1, 15, 2, g.IRON[1]);
    g.rect(x - 6, y - k - 1, 12, 1, g.IRON[4]);
  }
  g.oval(x, y - 16, 7, 3, g.BARK[4]);
  g.oval(x, y - 16, 5, 2, g.BARK[0]);
  g.rect(x - 3, y - 17, 5, 1, g.WATER[2]);
}

export const saltby: Stop = {
  town: 1,
  name: "Saltby",
  trade: "Wharf",
  hand: "Ada",
  side: -1,
  look: {
    top: "#3a5263",
    trim: "#c57642",
    detail: "scarf",
    sleeves: "short",
    hair: "#542a1f",
    light: "#a35d3b",
    style: "cap",
  },
  story: [
    "You’ve got dry boots. Stand on the coil of rope while I haul this in, would you?",
    "What’s in the net?",
    "Two perch and the same blue glove I threw back on Tuesday.",
  ],
  paint(g) {
    g.planks(2, 98, 108, 11, 45);
    for (const x of [4, 19, 88, 103]) {
      g.bar(x, 85, 5, 25);
      for (const k of [88, 90]) g.rect(x - 1, k, 7, 1, g.PAPER[0]);
    }
    g.planks(8, 49, 56, 50, 24);
    g.roof(4, 25, 64, 23, g.slate, 5);
    g.windowPane(17, 53, 14, 13, true);
    g.windowPane(41, 53, 14, 13, false);
    hatch(g, 37, 100, 26, 24);
    g.bar(4, 70, 64, 4);
    for (const x of [9, 56]) g.bar(x, 73, 4, 25);
    for (let i = 0; i < 11; i++) {
      const x = 10 + i * 5,
        y = 74 + Math.round(Math.sin(i * 0.32) * 4);
      g.rect(x, y, 5, 1, g.EARTH[2]);
      if (i % 2 === 0) g.oval(x + 1, y + 1, 2, 2, i % 4 === 0 ? g.CLAY[1] : g.PAPER[0]);
    }
    tackle(g, 68, 29, 94, 105);
    g.planks(82, 66, 24, 12, 77);
    for (const y of [65, 68]) {
      g.oval(94, y, 6, 2, g.WATER[2]);
      g.rect(87, y - 1, 3, 3, g.STEEL[3]);
      g.rect(97, y, 1, 1, g.INK);
    }
    for (const x of [83, 102]) g.rect(x, 66, 3, 12, g.BARK[0]);
    barrel(g, 14, 108);
    barrel(g, 79, 107);
    g.lamp(54, 83);
  },
  cargo(g) {
    barrel(g, 11, 42);
    barrel(g, 31, 37);
    barrel(g, 26, 46);
  },
};
