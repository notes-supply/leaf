import type { Barrow } from "../roadside.ts";

export const may: Barrow = {
  x: 7.625,
  y: -4.75,
  awning: "plum",
  who: "May",
  offset: 16,
  look: {
    top: "#634467",
    trim: "#f5b95e",
    detail: "buttons",
    style: "short",
    sleeves: "short",
    hair: "#542a1f",
    glasses: true,
  },
  place: "books",
  text: "Every book here has a map tucked inside. Finn draws them upstairs at Second Read.",
  display(g) {
    for (let i = 0; i < 12; i++) {
      const x = 14 + i * 3;
      const col = [g.moss, g.brick, g.slate, g.plum][(i * 7) % 4] ?? g.brick;
      const h = 7 + ((i * 3) % 5);
      g.rect(x, 37 - h, 3, h, col[1]);
      g.rect(x, 38 - h, 1, h - 2, col[3]);
      g.rect(x, 35, 2, 1, g.GOLD[1]);
    }
    for (const [a, b] of [
      [12, 45],
      [40, 45],
      [48, 61],
    ] as const)
      for (let j = 0; j < 3; j++) {
        g.rect(a + (j % 2), b - j * 4 - 4, 14, 4, j % 2 ? g.brick[1] : g.moss[1]);
        g.rect(a + 2, b - j * 4 - 3, 11, 2, g.PAPER[1]);
      }
  },
};
