import { type Brush, sound } from "../craft.ts";
import { creature, ground, lane, wave } from "./kind.ts";
const cocoa = "#492937";
const copper = "#ba6841";
function paw(g: Brush, x: number, y: number, far: boolean) {
  const { BARK, INK, PAPER } = g;
  g.rect(x, -6 + y, 4, 5, far ? cocoa : BARK[2]);
  g.rect(x, -2 + y, 5, 2, INK);
  g.rect(x + 3, -2 + y, 2, 1, far ? BARK[3] : PAPER[0]);
}
function actor(g: Brush, n: number, run: boolean, charge: boolean) {
  const { BARK, CORAL, CREAM, GOLD, GREEN, INK, LEAF, PAPER } = g;
  const feet = run || charge ? Math.round(wave(n) * 2) : 0;
  paw(g, -8 + feet, -Math.abs(feet), true);
  paw(g, 4 - feet, -1, true);
  paw(g, -11 - feet, -1, false);
  paw(g, 5 + feet, -Math.abs(feet), false);
  g.translate(0, charge ? 2 : run ? -Math.abs(feet) : n < 4 ? 0 : -1);
  g.line(-10, -10, -16, -13, cocoa, 2);
  g.rect(-17, -15 + (n === 5 ? 1 : 0), 3, 3, copper);
  g.oval(-1, -10, 13, 7, cocoa);
  g.oval(-2, -12, 12, 7, BARK[3]);
  g.rect(-8, -7, 15, 2, BARK[2]);
  // The armour is a tangle of burrs. They stand on end as it paws the ground.
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 4; i++) {
      const x = -10 + i * 5 + (j % 2) * 2,
        y = -17 + j * 4 + Math.floor(Math.abs(x + 1) * 0.23);
      const h = charge ? 7 + (i % 2) : 4;
      for (let k = 0; k < h; k++) {
        const w = Math.min(5, k + 1);
        g.rect(x + Math.floor(k / 3) - 2, y - h + k, w, 1, k < 2 ? GOLD[2] : k === 2 ? GOLD[0] : BARK[4]);
      }
      g.rect(x - 2, y - 1, 5, 3, cocoa);
      g.rect(x - 1, y - 2, 4, 3, j === 2 ? GREEN[1] : GREEN[2]);
      g.rect(x - 1, y - 2, 3, 1, j === 2 ? GREEN[3] : GREEN[4]);
      if (i === 2) g.rect(x, y - 3, 1, 1, LEAF);
    }
  }
  g.translate(charge ? 2 : 0, charge ? 3 : n === 6 ? 1 : 0);
  g.rect(12, -16, 3, 5, BARK[1]);
  g.oval(10, -10, 6, 6, BARK[1]);
  g.rect(6, -14, 8, 7, BARK[3]);
  g.rect(6, -13, 4, 4, copper);
  g.line(5, -12, 3, -17, cocoa, 3);
  g.rect(5, -15, 2, 2, CORAL);
  g.rect(11, -11, 3, 2, INK);
  g.rect(12, -11, 1, 1, charge ? CORAL : CREAM);
  g.rect(11, -7, 8, 4, cocoa);
  g.rect(12, -8, 7, 3, "#d68666");
  g.rect(15, -7, 1, 2, BARK[1]);
  g.rect(18, -7, 1, 2, BARK[1]);
  g.rect(8, -7, 3, 3, PAPER[0]);
  g.rect(8, -9, 2, 4, CREAM);
  g.rect(7, -10, 1, 2, CREAM);
}

export const burr = creature("burr", {
  order: 0,
  name: "Burrback",
  sample: "Burr shell",
  xp: 8,
  hint: "When its bristles rise, dodge sideways.",
  life: 66,
  pace: 44,
  reach: 57,
  recover: 1280,
  attacks: [lane(790, 210, 17, 18)],
  hitRadius: 9,
  height: 25,
  shadow: 0.82,
  idle: 173,
  glow: 0,
  actor,
  find(g) {
    const { BARK, CREAM, GOLD, GREEN } = g;
    g.oval(10, 12, 7, 5, BARK[2]);
    for (let i = 0; i < 5; i++) {
      const x = 4 + i * 3,
        y = 4 + Math.abs(i - 2) * 2;
      g.rect(x - 1, y, 3, 7, GREEN[1]);
      g.rect(x, y, 2, 5, GREEN[3]);
      g.rect(x, y - 1, 1, 3, GOLD[1]);
      g.rect(x - 1, y + 3, 2, 1, GREEN[4]);
    }
    g.rect(6, 14, 7, 1, BARK[4]);
    g.rect(8, 7, 3, 2, CREAM);
  },
  sign(g, light) {
    g.oval(0, 2, 3, 2, light);
    g.rect(-4, -2, 2, 2, light);
    g.rect(-1, -4, 2, 3, light);
    g.rect(2, -2, 2, 2, light);
  },
  warn: sound("kit.leaves", ({ brush, tap }) => {
    for (let i = 0; i < 3; i++) {
      brush(1900 + i * 560, 0.11, 0.105, 0.5, i * 0.11);
      tap(160 + i * 28, 0.125, 0.043, i * 0.11, 0.8);
    }
  }),
  rush: sound("kit.steps", ({ brush, tap }) => {
    brush(1130, 0.31, 0.16, 0.18);
    tap(156, 0.25, 0.085, 0, 0.42);
  }),
  habitat: {
    terrain: "shrubs",
    litter: "twigs",
    tints: ({ GOLD }) => [GOLD[0], GOLD[2], "#98674422"],
    sizes: [6],
    circuit: 2,
  },
  grounds: [ground(0, "Briar Hollow", 45, -67), ground(2, "Red Cut", 156, -52, true)],
});
