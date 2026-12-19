import { type Counter, type Trade, uses } from "./kind.ts";

function print(g: Counter, rolls: readonly number[]) {
  const { INK, BARK, CLAY, GOLD, GREEN, LEAF } = g;
  g.rect(15, 8, 40, 31, INK);
  g.rect(16, 9, 38, 29, BARK[3]);
  g.stamp(17, 10);
  g.oval(35, 8, 4, 4, CLAY[0]);
  g.oval(35, 7, 3, 3, CLAY[2]);
  g.rect(34, 6, 2, 1, CLAY[3]);
  g.icon(["....y...", "....Yy..", "yyyyYYy.", "YYYYYwwY", "ooooYYy.", "....Yy..", "....o..."], 63, 20);
  g.rect(78, 4, 54, 38, INK);
  g.rect(79, 5, 52, 35, BARK[3]);
  g.rect(80, 5, 50, 1, GOLD[0]);
  g.rect(80, 7, 50, 31, BARK[0]);
  for (const x of [81, 127]) {
    g.rect(x, 12, 2, 21, GOLD[0]);
    g.rect(x, 13, 1, 19, GOLD[2]);
  }
  for (const [i, roll] of rolls.entries()) {
    const x = 85 + 14 * i;
    const dy = roll * 9;
    g.rect(x - 1, 8, 14, 29, INK);
    g.stamp(x, 9, i * 12, dy, 12, 27 - dy);
    if (dy) g.stamp(x, 36 - dy, i * 12, 0, 12, dy);
    g.rect(x + 2, 38, 8, 3, roll ? GOLD[0] : GREEN[3]);
    g.rect(x + 3, 38, 6, 1, roll ? GOLD[2] : LEAF);
  }
}

export const press: Trade = {
  shop: 0,
  at: 1,
  name: "Print shop",
  sign: "Sealed letter",
  where: [
    ["books", 1],
    ["exchange", 1],
  ],
  invitation: "Run the press",
  words: "The last tram took our stamps with it. Can you print a fresh sheet?",
  badge: [
    "wwwwwwwwwwwww",
    "cwwwwwwwwwwwc",
    "wcwwwwwwwwwcw",
    "wwccwwwwwccww",
    "wwwwcrrrcwwww",
    "wwwcrRqrRcwww",
    "wwcwrRrrRwcww",
    "wcwwwRRRwwwcw",
    "cwwwwwwwwwwwc",
    "ccccccccccccc",
  ],
  thanks: "Nice and sharp. Here, take the first impression.",
  play(town, moves) {
    const rolls = [0, 1, 2].map((i) => (1 + (((town >> i) ^ i) & 1) + uses(moves, i)) % 3);
    return {
      task: "Match the stamp on the left.",
      keys: ["Left", "Middle", "Right"].map((label) => ({ label, cycle: 3 })),
      status: rolls.map((r) => (r ? "Turn" : "Set")).join("  ·  "),
      solved: rolls.every((r) => r === 0),
      sound: (s) => s.paper(),
      paint: (g) => print(g, rolls),
    };
  },
};
