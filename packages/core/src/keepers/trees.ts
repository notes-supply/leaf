import { type Counter, type Trade } from "./kind.ts";

function tree(g: Counter, x: number, h: number, planted: boolean) {
  const { BARK, INK, GREEN, LEAF, CLAY } = g;
  const top = 29 - h * 6;
  g.rect(x - 2, top + 5, 4, 32 - top, BARK[4]);
  for (let y = top; y <= 30; y++) {
    const half = 1 + Math.floor(((y - top) % 7) / 2) + Math.floor((y - top) / 4);
    g.rect(x - half - 1, y, half * 2 + 2, 1, INK);
    g.rect(x - half, y, half, 1, (y - top) % 7 < 2 ? GREEN[4] : GREEN[3]);
    g.rect(x, y, half, 1, GREEN[1]);
    g.rect(x - half, y, 1, 1, LEAF);
  }
  g.rect(x - 8, 34, 16, 7, INK);
  g.rect(x - 7, 34, 14, 6, planted ? GREEN[1] : CLAY[1]);
  g.rect(x - 6, 34, 2, 6, planted ? GREEN[3] : CLAY[2]);
  g.rect(x - 9, 33, 18, 2, planted ? LEAF : CLAY[3]);
  if (planted) g.sparkle(x + 7, top + 1);
}

export const trees: Trade = {
  shop: 4,
  at: 9,
  name: "Seed shop",
  sign: "Little redwood",
  where: [
    ["garden", 1],
    ["resin", 1],
  ],
  invitation: "Plant saplings",
  words: "That redwood outside the hall once fitted in the palm of my hand.",
  badge: [
    "......l......",
    ".....lGl.....",
    "....lGGGg....",
    "...lGGGGgg...",
    ".....GGg.....",
    "....lGGgg....",
    "...lGGGGgg...",
    "..lGGGGGggg..",
    ".lGGGGGggggg.",
    "....lGGgg....",
    "...lGGGGgg...",
    "..lGGGGgggg..",
    ".....NBn.....",
  ],
  thanks: "Mind the roof in about eighty years.",
  play(town, moves) {
    const heights = [2, 4, 1, 3].map((h) => 1 + ((h + town - 1) % 4));
    if (moves.some((m, i) => heights[m] !== i + 1)) return null;
    const planted = moves.length;
    return {
      task: "Plant the shortest tree first.",
      status: `${planted} / ${heights.length} planted`,
      hint: `Plant ${planted + 1} ft next.`,
      keys: heights.map((h) => ({ label: `${h} ft`, locked: h <= planted })),
      solved: planted === heights.length,
      sound: (s) => s.pop(),
      paint: (g) => heights.forEach((h, i) => tree(g, 24 + i * 32, h, h <= planted)),
    };
  },
};
