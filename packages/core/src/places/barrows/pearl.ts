import type { Barrow } from "../roadside.ts";

export const pearl: Barrow = {
  x: -11.25,
  y: -2.5,
  awning: "moss",
  who: "Pearl",
  offset: -16,
  look: { top: "#3b7340", trim: "#e6cf9c", detail: "apron", style: "short", sleeves: "short", hair: "#8a4a30" },
  place: "garden",
  text: "Those are winter pears. Rue keeps the tree under glass up the hill.",
  display(g) {
    for (const [x, y] of [
      [17, 44],
      [44, 41],
      [54, 59],
      [6, 59],
    ] as const) {
      g.rect(x - 4, y - 8, 8, 9, g.CLAY[0]);
      g.rect(x - 2, y - 7, 5, 7, g.CLAY[1]);
      g.rect(x - 5, y - 9, 10, 3, g.GOLD[0]);
      g.fern(x, y - 9, 11, x * 7);
      for (const d of [-3, 2]) g.oval(x + d, y - 16 + d, 2, 2, d < 0 ? g.GOLD[2] : g.PAPER[2]);
    }
    g.planter(29, 44, 27);
  },
};
