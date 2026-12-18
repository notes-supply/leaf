import { type Brush, sound } from "../craft.ts";
import { creature, ground, ring, wave } from "./kind.ts";
const cocoa = "#492937";
const spruce = "#28534b";
const brass = "#ba7942";
function actor(g: Brush, n: number, run: boolean, charge: boolean) {
  const { BARK, CREAM, GOLD, INK, WATER } = g;
  const step = Math.round(wave(n) * (run ? 3 : 1)),
    glow = charge ? CREAM : GOLD[1];
  for (const side of [-1, 1]) {
    g.save();
    g.scale(side, 1);
    const y = side * step,
      x = 14 + step * side;
    g.line(8, -18, x, -9 + y, BARK[2], 5);
    g.line(x + 2, -9 + y, x + 4, -4 + Math.min(y, 0), brass, 3);
    g.oval(x + 2, -9 + y, 4, 4, INK);
    g.oval(x + 2, -9 + y, 3, 3, spruce);
    g.rect(x + 1, -10 + y, 2, 2, WATER[3]);
    g.rect(x + 2, -4 + Math.min(y, 0), 7, 4, cocoa);
    g.rect(x + 3, -4 + Math.min(y, 0), 5, 2, brass);
    g.restore();
  }
  g.translate(0, (charge ? -3 : 0) + Math.round(wave(n * 2)));
  const swing = Math.round(wave(n) * (charge ? 6 : 2));
  g.line(0, -13, swing, -6, INK, 2);
  g.oval(swing, -5, 4, 3, brass);
  g.rect(swing - 2, -7, 4, 2, GOLD[2]);
  g.rect(-2, -35, 4, 7, brass);
  for (const x of [-4, 4]) {
    g.oval(x, -37, 5, 4, GOLD[0]);
    g.oval(x, -37, 3, 2, INK);
  }
  g.oval(0, -24, 11, 8, cocoa);
  g.rect(-11, -24, 22, 10, cocoa);
  g.oval(0, -25, 10, 6, "#387066");
  g.rect(-10, -25, 20, 10, spruce);
  g.rect(-8, -29, 14, 1, "#69a18a");
  g.rect(-8, -27, 4, 8, "#39766b");
  g.rect(-12, -27, 24, 2, brass);
  g.rect(-9, -27, 9, 1, GOLD[2]);
  g.rect(-8, -23, 16, 6, INK);
  for (const eye of [-5, 3]) {
    g.rect(eye, -22, 3, 4, GOLD[0]);
    g.rect(eye, -22, 2, 3, glow);
  }
  for (let j = 0; j < 4; j++) g.rect(-11 - j, -16 + j, 22 + j * 2, 2, j < 2 ? spruce : brass);
  g.rect(-16, -12, 32, 4, cocoa);
  g.rect(-16, -12, 32, 2, GOLD[0]);
  g.rect(-13, -12, 14, 1, GOLD[2]);
  for (let x = -12; x <= 12; x += 6) g.rect(x, -15, 2, 2, glow);
  g.rect(0, -16, 2, 4, glow);
}

export const bell = creature("bell", {
  order: 3,
  name: "Bellwether",
  sample: "Bell heart",
  xp: 34,
  hint: "Dodge the first ring. Get close for the second.",
  life: 216,
  pace: 49,
  reach: 76,
  recover: 1570,
  attacks: [ring(1010, 0, 63, 25), ring(680, 48, 110, 25)],
  hitRadius: 13,
  height: 44,
  shadow: 1.1,
  idle: 173,
  glow: 29,
  actor,
  find(g) {
    const { CREAM, GOLD, SKY, WATER } = g;
    g.oval(10, 10, 7, 7, WATER[1]);
    g.oval(10, 10, 6, 6, WATER[3]);
    g.oval(10, 10, 5, 5, GOLD[0]);
    g.oval(10, 9, 3, 3, GOLD[2]);
    g.rect(9, 7, 2, 4, CREAM);
    g.rect(4, 10, 3, 2, SKY[4]);
    g.rect(14, 7, 2, 2, CREAM);
    g.rect(8, 15, 4, 2, GOLD[1]);
  },
  sign(g, light) {
    g.rect(-3, -3, 6, 6, light);
    g.rect(-1, -5, 2, 2, light);
    g.rect(-4, 2, 8, 1, light);
    g.rect(-1, 4, 2, 1, light);
  },
  warn: sound("kit.notes", ({ chime }) => {
    chime(-14, 0.85, 0.132);
    chime(-7, 0.59, 0.056, 0.09);
  }),
  rush: sound("kit.notes", ({ chime, brush }) => {
    chime(-19, 0.89, 0.147);
    chime(-7, 0.74, 0.075);
    brush(500, 0.39, 0.09, 0.35);
  }),
  habitat: {
    terrain: "ruins",
    litter: "stones",
    tints: ({ WATER }) => [WATER[2], WATER[3], "#284c5645"],
    sizes: [13, 10],
    circuit: 3,
  },
  grounds: [ground(4, "The Broken Bell", -134, -201)],
});
