import { type Counter, type Trade } from "./kind.ts";

function lamp(g: Counter, x: number, lit: boolean) {
  const { GOLD, INK, LILAC, CREAM } = g;
  if (lit) {
    g.alpha(0.13);
    g.oval(x, 25, 13, 17, GOLD[1]);
    g.alpha(1);
  }
  g.rect(x - 1, 1, 2, 12, GOLD[0]);
  g.rect(x - 4, 10, 8, 4, GOLD[1]);
  g.rect(x - 8, 14, 16, 21, INK);
  g.rect(x - 9, 14, 18, 3, GOLD[0]);
  g.rect(x - 7, 14, 14, 1, GOLD[2]);
  g.rect(x - 5, 17, 10, 14, lit ? GOLD[1] : LILAC[1]);
  g.rect(x - 4, 19, 3, 10, lit ? GOLD[2] : LILAC[2]);
  g.rect(x - 8, 32, 16, 2, GOLD[0]);
  if (lit) {
    g.oval(x, 26, 3, 4, CREAM);
    g.rect(x, 21, 1, 5, CREAM);
  }
}

export const lamps: Trade = {
  shop: 5,
  at: 11,
  name: "Lamp shop",
  sign: "Last light",
  where: [["loft", 2]],
  invitation: "Light the way",
  words: "I keep the lamps burning until the last cart’s over the ridge.",
  badge: [
    ".....yy.....",
    "....y..y....",
    "....y..y....",
    "...oooooo...",
    "..yyyyyyyy..",
    ".oooyyyyooo.",
    "...oYwwYo...",
    "...oYwwYo...",
    "...oyYYyo...",
    "...oryyro...",
    "..ooyyyyoo..",
    "..nnnnnnnn..",
  ],
  thanks: "There it is, on the bend. All the way home now.",
  play(town, moves) {
    const switches = [town % 5, (town + 1) % 5, (town + 3) % 5, ...moves];
    const lights = [0, 1, 2, 3, 4].map((i) => switches.filter((m) => Math.abs(m - i) <= 1).length % 2 === 0);
    return {
      task: "Light all 5 lamps.",
      status: "Each switch flips its neighbours too.",
      keys: lights.map((down, i) => ({ label: String(i + 1), down, cycle: 2 })),
      night: true,
      solved: lights.every(Boolean),
      sound: (s) => s.clank(),
      paint: (g) => lights.forEach((lit, i) => lamp(g, 20 + i * 26, lit)),
    };
  },
};
