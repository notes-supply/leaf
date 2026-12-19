import { type Counter, follow, type Trade } from "./kind.ts";

function music(g: Counter, want: readonly number[], done: number) {
  const { INK, PAPER, GREEN, CLAY, LILAC, GOLD } = g;
  g.rect(11, 7, 122, 29, INK);
  g.rect(12, 8, 120, 27, PAPER[2]);
  for (let y = 14; y <= 30; y += 4) g.rect(15, y, 114, 1, PAPER[0]);
  for (const [i, key] of want.entries()) {
    const x = 22 + i * 20;
    const y = 29 - key * 4;
    const ink = i < done ? GREEN[2] : i === done ? CLAY[1] : LILAC[1];
    g.oval(x, y, 4, 3, ink);
    g.rect(x + 2, y - 8, 2, 9, ink);
    g.rect(x + 4, y - 8, 3, 2, ink);
    if (i === done) g.rect(x - 7, 36, 14, 2, GOLD[1]);
  }
}

export const song: Trade = {
  shop: 6,
  at: 13,
  name: "Music shop",
  sign: "Songbird",
  where: [["inn", 2]],
  invitation: "Play a tune",
  words: "The night shift asked us for a tune. Start on my cue.",
  badge: [
    "........yyy..",
    "..UUU...y....",
    ".UwkUU..y....",
    "yywUUu.oy....",
    "..wwUuu....U.",
    "..wwwumuuuUu.",
    "..wwcuuummi..",
    "...cccmumu...",
    "....mmm......",
    "....o.o......",
    ".nnnnnnnnnn..",
  ],
  thanks: "You’re in. Bring your own tin.",
  play(town, moves) {
    const tune = follow(town, ["Do", "Mi", "So", "La"], [0, 1, 2, 1, 3, 0], moves);
    if (!tune) return null;
    return {
      ...tune.progress,
      task: "Play the tune left to right.",
      sound: (s, key) => s.pluck([0, 2, 3, 4][key] ?? 0),
      paint: (g) => music(g, tune.want, tune.done),
    };
  },
};
