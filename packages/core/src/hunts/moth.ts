import { type Brush, sound } from "../craft.ts";
import { creature, ground, pool, wave } from "./kind.ts";
const cocoa = "#492937";
const copper = "#ba6841";
const plum = "#743e59";
function actor(g: Brush, n: number, run: boolean, charge: boolean) {
  const { CORAL, CREAM, GOLD, INK, PAPER, SKY } = g;
  const spread = charge ? 8 + Math.round(wave(n) * 2) : 15 + Math.round(wave(n) * 5);
  g.translate(0, Math.round(wave(n + 2) * (run ? 3 : 2)) - 19);
  for (const sign of [-1, 1]) {
    g.save();
    g.scale(sign, 1);
    const w = spread - 4;
    // Two pairs of silk wings fold separately, the long tails one beat behind.
    for (let y = 0; y < 13; y++) {
      const edge = 2 + Math.round(w * Math.sin((y + 1) * 0.21));
      g.rect(2, y, edge, 1, y < 10 ? SKY[1] : cocoa);
      if (y < 9) g.rect(1, y, Math.max(1, edge - 2), 1, plum);
    }
    const tail = Math.round(spread * 0.52);
    g.line(tail, 8, tail + Math.round(wave(n - 1) * 3), 15, copper, 2);
    g.rect(tail + Math.round(wave(n - 1) * 3), 14, 2, 3, GOLD[1]);
    g.oval(tail, 6, 2, 3, SKY[1]);
    g.rect(tail - 1, 5, 2, 2, CORAL);
    for (let y = 0; y < 16; y++) {
      const side = Math.round(spread * (0.78 + 0.22 * Math.sin(y * 0.31)));
      const start = Math.max(2, Math.round((14 - y) * spread * 0.06));
      const l = Math.max(1, side - start - (y > 9 ? 2 * (y - 9) : 0));
      g.rect(start, y - 13, l, 1, SKY[1]);
      if (l > 2) g.rect(start, y - 13, l - 2, 1, y < 3 ? CORAL : "#ad5559");
      if (l > 5 && y > 5) g.rect(start, y - 13, l - 5, 1, plum);
    }
    const eye = Math.round(spread * 0.67);
    g.oval(eye, -6, Math.max(2, Math.floor(w * 0.28)), 4, SKY[0]);
    g.oval(eye, -6, Math.max(1, Math.floor(w * 0.17)), 2, GOLD[1]);
    g.rect(eye - 1, -7, 2, 2, CREAM);
    g.line(1, -2, 6, -13, PAPER[0]);
    g.rect(5, -13, 2, 2, GOLD[2]);
    g.restore();
  }
  g.oval(0, 2, 4, 7, cocoa);
  g.rect(-2, -3, 4, 10, charge ? CREAM : GOLD[0]);
  g.rect(-2, 1, 4, 4, GOLD[2]);
  g.rect(0, 1, 1, 3, CREAM);
  g.oval(0, -4, 4, 3, PAPER[0]);
  g.rect(-3, -5, 6, 2, INK);
  g.rect(-2, -5, 1, 2, CREAM);
  g.rect(1, -5, 1, 2, CREAM);
}

export const moth = creature("moth", {
  order: 1,
  name: "Lamp moth",
  sample: "Lamp silk",
  xp: 12,
  hint: "When the wings fold, step out of the pool of light.",
  life: 91,
  pace: 39,
  reach: 114,
  recover: 1000,
  attacks: [pool(1060, 36, 21)],
  hitRadius: 9,
  height: 36,
  shadow: 0.54,
  idle: 85,
  glow: 29,
  actor,
  find(g) {
    const { CORAL, CREAM, GOLD, SKY } = g;
    g.rect(6, 5, 8, 11, SKY[2]);
    for (const y of [3, 14]) {
      g.rect(4, y, 12, 3, GOLD[0]);
      g.rect(5, y, 9, 1, GOLD[2]);
    }
    for (let i = 0; i < 3; i++) g.line(5, 8 + i * 3, 14, 6 + i * 3, i === 1 ? CREAM : SKY[4], 2);
    g.rect(14, 10, 2, 5, CORAL);
    g.rect(15, 14, 3, 1, CORAL);
  },
  sign(g, light) {
    g.rect(-1, -3, 2, 7, light);
    for (const i of [-5, 2]) {
      g.rect(i, -4, 3, 4, light);
      g.rect(i, 1, 3, 2, light);
    }
  },
  warn: sound("kit.notes", ({ chime, brush }) => {
    for (const [i, n] of [2, 5, 9, 14].entries()) {
      chime(n, 0.26, 0.043, 0.142 * i);
      brush(2300, 0.17, 0.052, 1.7, 0.142 * i);
    }
  }),
  rush: sound("kit.sparkles", ({ brush, tap }) => {
    brush(3100, 0.31, 0.108, 0.16);
    tap(1350, 0.23, 0.036, 0, 0.19);
  }),
  habitat: {
    terrain: "reeds",
    litter: "motes",
    tints: ({ PAPER }) => ["#c08294", PAPER[2], "#70527b26"],
    sizes: [10, 8],
    circuit: 0,
  },
  grounds: [ground(1, "Lampfen", 44, -148)],
});
