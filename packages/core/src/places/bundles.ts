import type { Brush } from "../craft.ts";

export type Bundle = (g: Brush) => void;

export const carton =
  (sash: (g: Brush) => string): Bundle =>
  (g) => {
    const { BARK, GOLD, PAPER } = g;
    g.rect(-5, -6, 10, 7, BARK[0]);
    g.rect(-4, -5, 8, 5, PAPER[0]);
    g.rect(-4, -4, 8, 4, GOLD[0]);
    g.rect(-4, -3, 8, 1, BARK[2]);
    g.rect(-1, -6, 2, 6, sash(g));
    g.rect(-2, -7, 4, 1, sash(g));
  };
export const bookBag: Bundle = (g) => {
  const { BARK, PAPER, GOLD } = g;
  for (const [x, y, tone] of [
    [-4, -6, g.SKY[2]],
    [-3, -3, g.CORAL],
  ] as const) {
    g.rect(x - 1, y - 1, 10, 5, BARK[0]);
    g.rect(x, y, 8, 3, tone);
    g.rect(x + 1, y + 1, 7, 1, PAPER[1]);
    g.rect(x + 5, y + 2, 1, 2, GOLD[1]);
  }
};
export const crock: Bundle = (g) => {
  const { INK, SKY, CREAM } = g;
  g.oval(0, -3, 4, 4, INK);
  g.oval(0, -3, 3, 3, SKY[4]);
  g.rect(-2, -8, 5, 3, INK);
  g.rect(-2, -7, 5, 1, SKY[5]);
  g.rect(-2, -4, 2, 1, CREAM);
  g.rect(-2, -1, 5, 1, SKY[2]);
};
export const roll: Bundle = (g) => {
  const { PAPER, INK, CREAM, CORAL } = g;
  g.line(-4, -2, 2, -9, INK, 4);
  g.line(-3, -2, 3, -9, PAPER[0], 3);
  g.line(-3, -2, 3, -9, CREAM);
  g.line(0, -6, 2, -4, CORAL);
  g.rect(-4, -1, 1, 1, PAPER[1]);
};
export const basket =
  (fill: Bundle): Bundle =>
  (g) => {
    const { GOLD, BARK } = g;
    fill(g);
    g.rect(-5, -4, 10, 2, BARK[0]);
    g.rect(-4, -3, 8, 5, BARK[0]);
    g.rect(-4, -3, 8, 1, GOLD[1]);
    g.rect(-3, -2, 6, 3, BARK[3]);
    for (const x of [-3, -1, 1]) g.rect(x, -2, 1, 2, GOLD[0]);
  };
export const greens = basket((g) => {
  for (const x of [-4, 0, 3]) {
    g.oval(x, x === 0 ? -8 : -6, 2, 3, g.GREEN[0]);
    g.rect(x - 1, x === 0 ? -10 : -8, 2, 4, g.GREEN[3]);
    g.rect(x, x === 0 ? -10 : -8, 1, 2, g.LEAF);
  }
});
export const loaves = basket((g) => {
  for (const x of [-3, 1]) {
    const y = x < 0 ? -10 : -8;
    g.rect(x - 1, y - 1, 5, 8, g.BARK[0]);
    g.rect(x, y, 3, 6, g.GOLD[1]);
    for (let i = 0; i < 2; i++) g.rect(x, y + 1 + i * 3, 2, 1, g.PAPER[2]);
  }
});
