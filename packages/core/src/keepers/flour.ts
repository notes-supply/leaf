import { type Counter, type Trade, uses } from "./kind.ts";

const thief = [
  ".y.......y.",
  ".yy.....yy.",
  ".yryyyyyry.",
  ".yyyyyyyyy.",
  ".ykyyyyyky.",
  ".yyywwwyyy.",
  ".yywwrwwyy.",
  "..wwwwwww..",
  ".yywwwwwyy.",
];

function scales(g: Counter, total: number, want: number, on: readonly boolean[]) {
  const { BARK, INK, GOLD, LEAF, CREAM, PAPER } = g;
  const tilt = Math.max(-6, Math.min(6, total - want));
  g.oval(72, 41, 16, 2, BARK[0]);
  g.rect(69, 9, 6, 29, INK);
  g.rect(70, 5, 4, 33, GOLD[0]);
  g.rect(71, 6, 1, 32, GOLD[2]);
  g.rect(61, 36, 22, 5, INK);
  g.rect(62, 37, 20, 2, GOLD[1]);
  for (let d = -37; d <= 37; d++) {
    const y = 12 + Math.round((tilt * d) / 37);
    g.rect(72 + d, y - 1, 1, 5, INK);
    g.rect(72 + d, y, 1, 3, BARK[4]);
    g.rect(72 + d, y, 1, 1, GOLD[2]);
  }
  g.oval(72, 13, 5, 5, INK);
  g.oval(72, 13, 4, 4, GOLD[0]);
  g.oval(72, 12, 3, 3, tilt ? GOLD[1] : LEAF);
  g.rect(71, 11, 2, 1, CREAM);
  for (const d of [-1, 1]) {
    const x = 72 + d * 37;
    const y = 31 + d * tilt;
    for (let k = 0; k < 18; k++) {
      g.rect(x - k, y - 17 + k, 1, 1, GOLD[1]);
      g.rect(x + k, y - 17 + k, 1, 1, GOLD[1]);
    }
    if (d === -1) {
      g.oval(x, y - 1, 14, 5, PAPER[1]);
      g.oval(x, y - 4, 9, 5, PAPER[2]);
      g.oval(x - 1, y - 7, 5, 3, CREAM);
    } else {
      let left = x - on.filter(Boolean).length * 3;
      for (const [i, picked] of on.entries()) {
        if (!picked) continue;
        const h = 4 + 2 * i;
        g.rect(left, y - h, 5, h, GOLD[0]);
        g.rect(left + 1, y - h, 2, h, GOLD[1]);
        g.rect(left + 1, y - h - 2, 3, 2, GOLD[2]);
        left += 6;
      }
    }
    g.rect(x - 19, y, 38, 3, INK);
    g.rect(x - 18, y + 1, 36, 1, GOLD[2]);
    g.rect(x - 14, y + 2, 28, 2, GOLD[0]);
  }
  if (total > want) g.icon(thief, 50, 28, { outline: true });
}

export const flour: Trade = {
  shop: 1,
  at: 3,
  name: "Bakery",
  sign: "Golden loaf",
  where: [
    ["bakery", 1],
    ["ferry", 1],
  ],
  invitation: "Weigh the flour",
  words: "A cat slept on my scales. Can you check this batch for me?",
  badge: [
    "...w..c..w...",
    "....c..w..c..",
    "......c......",
    "...oo.oo.oo..",
    "..yYYoyYoyYo.",
    ".YYwYYyYYyYYo",
    "yYyYYyyyyyyyo",
    "ycyyyyyyyyyoo",
    "oyyyoooooooon",
    ".ooooooooonn.",
  ],
  thanks: "Just right. I’ll put the pie on a higher shelf.",
  play(town, moves) {
    const weights = [1, 2, 4, 8];
    const want = 9 + (town % 6);
    const on = weights.map((_, i) => uses(moves, i) % 2 !== 0);
    const total = weights.reduce((sum, w, i) => sum + (on[i] ? w : 0), 0);
    return {
      task: `Weigh ${want} oz of flour.`,
      keys: weights.map((w, i) => ({ label: `${w} oz`, down: on[i] ?? false, cycle: 2 })),
      status: `${total} oz${total > want ? "  ·  A paw on the scales" : ""}`,
      solved: total === want,
      sound: (s) => s.clank(),
      paint: (g) => scales(g, total, want, on),
    };
  },
};
