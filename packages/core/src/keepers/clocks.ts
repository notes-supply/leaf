import { type Counter, type Trade, uses } from "./kind.ts";

const hour = (n: number) => ((n + 11) % 12) + 1;

function clock(g: Counter, x: number, hour: number) {
  const { INK, GOLD, BARK, PAPER, CLAY } = g;
  for (const d of [-10, 10]) {
    g.rect(x + d - 2, 34, 5, 7, INK);
    g.rect(x + d - 1, 34, 3, 6, GOLD[0]);
  }
  g.oval(x, 22, 18, 18, INK);
  g.oval(x, 22, 17, 17, GOLD[0]);
  g.oval(x, 21, 16, 16, GOLD[2]);
  g.oval(x, 22, 15, 15, BARK[1]);
  g.oval(x, 22, 14, 14, PAPER[2]);
  for (let i = 1; i <= 12; i++) {
    const a = (i * Math.PI) / 6;
    const sx = Math.sin(a);
    const sy = -Math.cos(a);
    g.rect(x + Math.round(12 * sx) - 1, 21 + Math.round(12 * sy), 2, 2, i % 3 ? BARK[4] : CLAY[1]);
    if (i === hour) {
      for (let h = 0; h <= 9; h++) g.rect(x + Math.round(h * sx) - 1, 21 + Math.round(h * sy), 2, 2, INK);
    }
  }
  g.rect(x - 1, 21, 3, 3, CLAY[1]);
  g.rect(x - 1, 21, 1, 1, GOLD[2]);
}

export const clocks: Trade = {
  shop: 2,
  at: 5,
  name: "Clock shop",
  sign: "Brass clock",
  where: [
    ["clock", 1],
    ["foundry", 1],
  ],
  invitation: "Set the clocks",
  words: "One loses a minute, one gains it. Let’s start them together.",
  badge: [
    "...yyyyyy...",
    "..yYwwwwYy..",
    ".ywwwwbwwwy.",
    ".ywwwwbwwwy.",
    ".ywwwwbwwwy.",
    ".ywwwwbbbwy.",
    ".ywwwwwwwwy.",
    "..yYwwwwYy..",
    "...oyyyyo...",
    "..oo....oo..",
  ],
  thanks: "Quick, before they disagree.",
  play(town, moves) {
    const want = 3 + 3 * (town % 4),
      both = 3 * uses(moves, 1);
    const left = hour(want + 8 - (town % 3) + both + uses(moves, 0));
    const right = hour(want + 7 + (town % 3) + both + uses(moves, 2));
    return {
      task: `Set both clocks to ${want} o’clock.`,
      status: `Left ${left}  ·  Right ${right}`,
      keys: [
        { label: "Left +1", cycle: 12 },
        { label: "Both +3", cycle: 4 },
        { label: "Right +1", cycle: 12 },
      ],
      night: true,
      solved: left === want && right === want,
      sound: (s) => s.clank(),
      paint(g) {
        clock(g, 40, left);
        clock(g, 104, right);
      },
    };
  },
};
