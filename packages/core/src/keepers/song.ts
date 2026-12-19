import { type Counter, follow, type Trade } from "./kind.ts";

const notes = ["Do", "Mi", "So", "La"];

function music(g: Counter, want: readonly number[], done: number) {
  const { INK, PAPER, GREEN, CLAY, LILAC, GOLD, LEAF } = g;
  g.rect(11, 7, 122, 29, INK);
  g.rect(12, 8, 120, 27, PAPER[2]);
  g.rect(12, 35, 120, 11, INK);
  for (let y = 14; y <= 26; y += 3) g.rect(15, y, 114, 1, PAPER[0]);
  for (const [i, key] of want.entries()) {
    const x = 22 + i * 20;
    const y = 26 - key * 3;
    const ink = i < done ? GREEN[2] : i === done ? CLAY[1] : LILAC[1];
    g.oval(x, y, 4, 3, ink);
    g.rect(x + 2, y - 8, 2, 9, ink);
    g.rect(x + 4, y - 8, 3, 2, ink);
    g.label(notes[key] ?? "", x + 1, 36, i === done ? GOLD[2] : i < done ? LEAF : PAPER[2]);
    if (i === done) g.rect(x - 7, 32, 16, 2, GOLD[0]);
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
    const tune = follow(town, notes, [0, 1, 2, 1, 3, 0], moves);
    if (!tune) return null;
    return {
      ...tune.progress,
      onSheet: true,
      task: "Play the tune left to right.",
      sound: (s, key) => s.pluck([0, 2, 3, 4][key] ?? 0),
      paint: (g) => music(g, tune.want, tune.done),
    };
  },
};
