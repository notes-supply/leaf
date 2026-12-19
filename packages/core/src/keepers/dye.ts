import { type Counter, type Trade } from "./kind.ts";

function ducks(g: Counter, want: readonly number[], done: number, first: number | null) {
  const { LILAC, GOLD, CLAY, LEAF, GREEN, CREAM, PAPER, INK, WATER } = g;
  const dyes = [
    [LILAC[4], LILAC[3], LILAC[2]],
    [GOLD[2], GOLD[0], CLAY[1]],
    [LEAF, GREEN[4], GREEN[2]],
    [CREAM, PAPER[2], PAPER[0]],
  ] as const;
  for (const [i, mix] of want.entries()) {
    const x = 30 + 42 * i;
    const [P, O, H] = dyes[i < done ? mix : 3] ?? dyes[3];
    g.icon(dye.badge, x - 15, 7, { outline: true, zoom: 2, ink: { P, O, H } });
    g.rect(x - 16, 29, 32, 4, INK);
    g.rect(x - 13, 32, 26, 9, INK);
    g.rect(x - 12, 32, 24, 8, WATER[1]);
    g.rect(x - 11, 32, 3, 7, WATER[2]);
    g.rect(x - 15, 30, 30, 2, i === done && first !== null ? ([CLAY[2], WATER[2], GOLD[1]][first] ?? CREAM) : WATER[3]);
    g.rect(x - 6, 34, 12, 4, dyes[mix]?.[1] ?? CREAM);
    if (i === done) g.sparkle(x - 14, 11);
  }
}

export const dye: Trade = {
  shop: 3,
  at: 7,
  name: "Dye shop",
  sign: "Purple duck",
  where: [["tailor", 1]],
  invitation: "Mix the dyes",
  words: "Cloth’s expensive. We test every bath on a wooden duck.",
  badge: [
    ".......wwww..",
    "......wPPkPP.",
    "......wPPPPyy",
    "......PPPPoyy",
    "w....wPPPP...",
    "PPwwwPPPPP...",
    "PPPOOOPPPOP..",
    ".POHOOOPPOO..",
    "..OOOHHOOO...",
    "...HHHHHH....",
  ],
  thanks: "Just the shades I wanted. Keep the purple one.",
  play(town, moves) {
    const primary = ["Red", "Blue", "Yellow"],
      mixes = ["Purple", "Orange", "Green"];
    const want = [0, 1, 2].map((i) => (town + i) % 3);
    let first: number | null = null,
      done = 0;
    for (const m of moves) {
      const mix = want[done];
      if (mix === undefined || m === 2 - mix || m === first) return null;
      if (first === null) first = m;
      else {
        first = null;
        done++;
      }
    }
    const colour = want[done] ?? 0;
    const next = primary.find((_, i) => i !== first && i !== 2 - colour);
    return {
      task: "Mix 2 colours for each duck.",
      status: `${mixes[colour]}  ·  ${first === null ? "Pick 2" : primary[first] + " + ?"}`,
      hint: `Try ${next}.`,
      keys: primary.map((label, i) => ({ label, down: i === first })),
      solved: done === want.length,
      sound: (s) => s.pop(),
      paint: (g) => ducks(g, want, done, first),
    };
  },
};
