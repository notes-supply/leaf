import { type Counter, follow, type Trade } from "./kind.ts";

function sundae(g: Counter, x: number, stack: readonly number[]) {
  const { LEAF, GREEN, CLAY, SKY, CREAM, PAPER, BARK, INK, GOLD } = g;
  const scoops = [
    [LEAF, GREEN[3]],
    [CLAY[3], SKY[4]],
    [CREAM, PAPER[0]],
    ["#c2835a", BARK[2]],
  ] as const;
  for (let i = 0; i <= 8; i++) {
    g.rect(x - i, 41 - i * 2, i * 2 + 2, 2, INK);
    g.rect(x - i + 1, 41 - i * 2, i * 2, 2, GOLD[0]);
    for (let k = 2; k < 2 * i; k += 4) g.rect(x - i + k, 41 - i * 2, 2, 1, GOLD[2]);
  }
  for (const [i, index] of stack.entries()) {
    const [top, base] = scoops[index] ?? scoops[0];
    const y = 24 - i * 7;
    g.oval(x + 1, y, 10, 7, INK);
    g.oval(x + 1, y, 9, 6, base);
    g.oval(x, y - 1, 8, 5, top);
    g.rect(x - 5, y - 4, 4, 1, CREAM);
    g.rect(x + 3, y - 2, 2, 1, base);
    g.rect(x + 5, y + 1, 2, 1, base);
  }
}

export const cone: Trade = {
  shop: 7,
  at: 15,
  name: "Ice cream",
  sign: "Triple scoop",
  where: [["kitchen", 1]],
  invitation: "Stack a cone",
  words: "The night shift ordered the triple. They’re very particular about the layers.",
  badge: [
    ".....rrr.....",
    "....rqqqr....",
    "...rrrRrrr...",
    "..wwwwwwwww..",
    "..wcwwwwwcc..",
    ".llGGlllllGG.",
    "..GyYYYYyyG..",
    "...yoyyyoy...",
    "...oyyoyyo...",
    "....oyyyo....",
    ".....yoy.....",
    ".....oyo.....",
    "......o......",
  ],
  thanks: "Hold it very, very straight.",
  play(town, moves) {
    const order = follow(town, ["Mint", "Berry", "Cream", "Cocoa"], [1, 0, 3], moves);
    if (!order) return null;
    return {
      ...order.progress,
      task: "Copy the cone, bottom first.",
      sound: (s) => s.pop(),
      paint(g) {
        sundae(g, 40, order.want);
        sundae(g, 104, order.want.slice(0, order.done));
      },
    };
  },
};
