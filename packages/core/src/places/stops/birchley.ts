import { stack } from "../joinery.ts";
import type { Stop, StreetArt } from "../roadside.ts";

function log(g: StreetArt, x: number, y: number) {
  g.rect(x + 3, y - 5, 26, 10, g.BARK[0]);
  for (let n = 0; n < 3; n++) g.rect(x + 5, y - 4 + n * 3, 23 - (n === 1 ? 4 : 0), 2, n === 0 ? g.BARK[4] : g.BARK[2]);
  g.oval(x, y, 6, 6, g.INK);
  g.oval(x, y, 5, 5, g.EARTH[2]);
  g.oval(x - 1, y - 1, 4, 4, g.PAPER[0]);
  g.oval(x, y, 3, 3, g.EARTH[1]);
  g.oval(x, y, 2, 2, g.PAPER[0]);
  g.rect(x, y, 1, 1, g.BARK[0]);
}
function logs(g: StreetArt, x: number, y: number) {
  for (const [a, b] of [
    [6, -15],
    [0, -5],
    [12, -5],
  ] as const)
    log(g, x + a, y + b);
}

export const birchley: Stop = {
  town: 4,
  mixedWood: true,
  name: "Birchley",
  trade: "Sawmill",
  hand: "Rowan",
  side: 1,
  look: {
    top: "#7f4036",
    trim: "#cc8949",
    detail: "belt",
    sleeves: "short",
    hair: "#542a1f",
    light: "#a35d3b",
    style: "short",
  },
  story: [
    "We cut a plank for every step at the Nightjar. One of them came back.",
    "The squeaky one?",
    "Nell wanted it back by supper. Said nobody had come down for breakfast.",
  ],
  paint(g) {
    stack(g, 85, 11);
    stack(g, 72, 23);
    g.planks(5, 64, 100, 42, 11);
    g.rect(8, 66, 95, 32, g.DARK);
    for (const x of [5, 38, 71]) {
      for (let i = 0; i < 30; i++) {
        const n = Math.round(i * 0.91);
        g.rect(x + i, 34 + n, 2, 29 - n, g.STEEL[1]);
        if (i < 14 && i % 4 !== 0) g.rect(x + i, 41 + n, 2, 20 - n, g.WATER[1]);
      }
      g.line(x, 33, x + 32, 60, g.IRON[0], 5);
      g.line(x, 33, x + 32, 60, g.STEEL[3], 2);
      g.bar(x, 35, 4, 28);
    }
    g.bar(3, 62, 104, 5);
    for (const x of [6, 45, 99]) g.bar(x, 66, 6, 42);
    for (const x of [13, 52]) g.line(x + 9, 66, x, 80, g.BARK[3], 3);
    g.windowPane(20, 71, 16, 13, true);
    g.gear(73, 84, 15, 12, 0, g.STEEL[3], g.IRON[2]);
    g.oval(73, 84, 4, 4, g.IRON[1]);
    g.oval(73, 84, 2, 2, g.GOLD[0]);
    for (const y of [89, 95, 101]) g.bar(41, y, 69, 6);
    logs(g, 6, 106);
    g.lamp(47, 75);
    g.smoke(90, 9);
  },
  cargo(g) {
    logs(g, 6, 43);
  },
};
