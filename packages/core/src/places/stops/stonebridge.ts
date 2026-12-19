import { hatch, tackle } from "../joinery.ts";
import type { Stop } from "../roadside.ts";

export const stonebridge: Stop = {
  town: 2,
  name: "Stonebridge",
  trade: "Mason's yard",
  hand: "Otis",
  side: 1,
  look: {
    top: "#60443a",
    trim: "#f5b95e",
    detail: "belt",
    sleeves: "short",
    hair: "#542a1f",
    light: "#a35d3b",
    style: "short",
  },
  story: [
    "Rest your hand on that block. You can feel the chisel before you hear it.",
    "Where’s the stone going?",
    "Guild hall. See the tiny leaf under the arch next time you go in? My mum carved the first one.",
  ],
  paint(g) {
    g.ashlar(6, 62, 47, 44, 12);
    for (const x of [4, 41]) g.stones(x, 44, 15, 64, x + 22);
    for (const x of [2, 39]) g.ashlar(x, 40, 19, 6, 29);
    g.arch(13, 49, 35, 57, g.STONE[0]);
    g.arch(16, 52, 29, 54, g.STONE[2]);
    g.arch(20, 56, 21, 50, g.DARK);
    g.rect(27, 48, 7, 11, g.PAPER[1]);
    g.ashlar(58, 56, 46, 51, 81);
    g.roof(53, 35, 55, 21, g.plum, 77);
    g.windowPane(82, 63, 15, 18, true);
    hatch(g, 70, 108, 18, 30);
    tackle(g, 56, 28, 30, 106);
    g.stones(19, 65, 24, 16, 25);
    g.rect(20, 65, 23, 2, g.STONE[3]);
    for (const x of [22, 36]) g.rect(x, 64, 2, 17, g.BARK[1]);
    for (const y of [97, 103]) g.stones(4, y, 31, 6, y);
    g.stones(85, 92, 24, 16, 80);
    g.lamp(49, 77);
  },
  cargo(g) {
    for (const y of [35, 24]) g.stones(4, y, 39, 11, y);
    g.stones(11, 13, 22, 12, 93);
    for (const x of [14, 29]) g.rect(x, 13, 2, 33, g.BARK[1]);
  },
};
