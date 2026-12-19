import { hatch, sack } from "../joinery.ts";
import type { Stop } from "../roadside.ts";

export const windhill: Stop = {
  town: 3,
  mixedWood: true,
  name: "Windhill",
  trade: "Windmill",
  hand: "Marley",
  side: -1,
  look: {
    top: "#455778",
    trim: "#f8e6bd",
    detail: "apron",
    sleeves: "short",
    hair: "#542a1f",
    light: "#a35d3b",
    style: "cap",
  },
  story: [
    "Mind the flour. I was wearing a blue shirt when I came in this morning.",
    "Who gets the first sack?",
    "Fern at First Loaf. I send a sack to Guild City, she sends back a loaf with both ends missing.",
  ],
  paint(g) {
    g.planks(59, 69, 46, 37, 42);
    g.roof(55, 47, 54, 23, g.moss, 24);
    g.windowPane(86, 80, 11, 11, true);
    g.stones(74, 99, 31, 9, 92);
    for (let y = 29; y <= 107; y++) {
      const r = 15 + Math.floor((y - 29) / 7);
      g.rect(44 - r, y, 2 * r, 1, g.EARTH[1]);
      g.rect(46 - r, y, 2 * r - 6, 1, g.PAPER[0]);
      g.rect(51 - r, y, r - 2, 1, g.PAPER[1]);
      if (y % 7 === 0) {
        g.rect(50 - r + (y % 3) * 3, y, 6, 1, g.PAPER[0]);
        g.rect(44 + r - 10, y, 6, 1, g.EARTH[2]);
      }
    }
    g.roof(19, 12, 50, 21, g.brick, 72);
    for (const y of [64, 69]) g.bar(16, y, 57, 4);
    for (let x = 19; x < 73; x += 8) g.rect(x, 61, 2, 11, g.BARK[2]);
    for (const x of [23, 62]) g.line(x, 73, x + (x < 44 ? 7 : -7), 81, g.BARK[1], 3);
    hatch(g, 44, 109, 22, 28);
    sack(g, 21, 108);
    sack(g, 12, 110);
    sack(g, 80, 108);
    g.oval(44, 45, 7, 7, g.BARK[0]);
    g.oval(44, 45, 5, 5, g.GOLD[0]);
    g.lamp(60, 88);
    g.animation(-1, 0, 90, 90, 32, 8, (p, frame) => {
      for (let k = 0; k < 4; k++) {
        const a = Math.PI * (0.16 + 0.5 * (k + frame / 32));
        const dx = Math.cos(a),
          dy = Math.sin(a);
        const at = (d: number, side: number) =>
          [Math.round(44 + d * dx - side * dy), Math.round(44 + d * dy + side * dx)] as const;
        for (let i = 12; i <= 42; i++) {
          const w = i < 18 ? 5 : 8;
          p.line(...at(i, 1), ...at(i, w), i % 5 === 2 ? g.EARTH[2] : i % 5 === 3 ? p.PAPER[0] : p.PAPER[1], 2);
        }
        p.line(...at(0, 0), ...at(43, 0), p.BARK[0], 3);
        p.line(...at(0, 0), ...at(43, 0), p.BARK[4]);
        p.line(...at(17, 8), ...at(42, 8), p.BARK[1]);
      }
      p.oval(45, 45, 6, 6, p.BARK[0]);
      p.oval(45, 45, 4, 4, p.GOLD[0]);
      p.oval(45, 45, 2, 2, g.IRON[1]);
    });
  },
  cargo(g) {
    for (let i = 0; i < 3; i++) sack(g, 13 + i * 11, 33);
    sack(g, 9, 43);
    sack(g, 21, 47);
  },
};
