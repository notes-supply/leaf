import { type Brush, sound } from "../craft.ts";
import { creature, ground, lane, wave } from "./kind.ts";
const cocoa = "#492937";
const copper = "#ba6841";
const spruce = "#28534b";
const brass = "#ba7942";
function tine(g: Brush, x: number, y: number, near: boolean) {
  const { BARK, GOLD } = g;
  const shade = near ? GOLD[0] : BARK[4];
  g.line(x, y, x - 5, y - 7, shade, 2);
  g.line(x - 5, y - 6, x - 5, y - 12, shade, 2);
  g.line(x - 5, y - 7, x - 10, y - 10, shade, 2);
  g.rect(x - 11, y - 13, 2, 4, shade);
  g.rect(x - 5, y - 14, 1, 4, near ? GOLD[2] : GOLD[0]);
  g.line(x - 2, y - 2, x + 2, y - 8, shade, 2);
  g.rect(x + 3, y - 10, 1, 3, GOLD[2]);
  g.rect(x - 11, y - 14, 1, 3, GOLD[2]);
  if (near) g.rect(x - 4, y - 8, 1, 3, GOLD[2]);
}
function actor(g: Brush, n: number, run: boolean, charge: boolean) {
  const { BARK, CORAL, GOLD, INK, PAPER } = g;
  for (const far of [true, false]) {
    for (const front of [true, false]) {
      const f = run || charge ? Math.round(wave(n + (front === far ? 0 : 4)) * (run ? 5 : 2)) : 0;
      const x = (front ? 6 : -9) + (far ? 2 : 0);
      const y = -Math.max(0, Math.round(f * 0.75));
      const knee = x + (front ? 2 : -2) + Math.round(f / 2);
      const shade = far ? cocoa : "#8f4d36";
      g.line(x, -16, knee, -9, shade, 3);
      g.line(knee, -8, x + f, y - 3, shade, 2);
      g.rect(x + f, y - 5, 2, 2, far ? brass : PAPER[1]);
      g.rect(x + f, y - 2, 3, 2, INK);
    }
  }
  g.translate(0, charge ? 3 : run ? -Math.round(Math.abs(wave(n) * 3)) : n < 4 ? 0 : -1);
  g.line(-8, -14, -15, -19, PAPER[2], 3);
  g.oval(-1, -16, 12, 6, cocoa);
  g.oval(-2, -17, 11, 5, "#a25436");
  g.rect(-8, -21, 14, 3, copper);
  g.rect(-8, -20, 4, 1, GOLD[0]);
  for (const [x, y] of [
    [-9, -18],
    [-7, -16],
    [-6, -19],
    [-3, -17],
    [1, -19],
  ] as const)
    g.rect(x, y, 2, 1, PAPER[1]);
  const x = charge ? 15 : 10,
    y = charge ? -14 : -25;
  g.line(5, -19, x - 2, y, cocoa, 6);
  g.line(6, -19, x - 2, y, copper, 4);
  g.line(8, -14, x + 1, y + 2, PAPER[1], 3);
  tine(g, x + 4, y - 1, false);
  g.oval(x + 1, y, 5, 5, BARK[3]);
  g.rect(x - 2, y - 3, 7, 5, copper);
  g.rect(x + 3, y + 1, 6, 3, PAPER[1]);
  g.rect(x + 7, y, 3, 3, cocoa);
  g.rect(x + 3, y - 2, 2, 2, INK);
  g.rect(x + 3, y - 2, 1, 1, charge ? CORAL : GOLD[2]);
  g.line(x, y - 2, x - 6, y - 5, BARK[3], 3);
  g.rect(x - 4, y - 4, 3, 1, "#e69b79");
  tine(g, x - 1, y - 3, true);
  g.rect(x - 2, y + 5, 4, 2, spruce);
  g.rect(x + 1, y + 6, 2, 2, GOLD[1]);
}

export const hart = creature("hart", {
  order: 2,
  name: "Copper hart",
  sample: "Copper tine",
  xp: 18,
  hint: "Watch the antlers dip. Dodge across its path.",
  life: 142,
  pace: 63,
  reach: 108,
  recover: 1110,
  attacks: [lane(680, 240, 19, 32)],
  hitRadius: 9,
  height: 46,
  shadow: 0.82,
  idle: 173,
  glow: 0,
  actor,
  find(g) {
    const { CORAL, CREAM, GOLD } = g;
    for (const [x, y, a, z] of [
      [4, 15, 14, 9],
      [13, 10, 16, 3],
      [8, 12, 8, 4],
      [12, 10, 12, 5],
    ] as const) {
      g.line(x, y, a, z, "#984535", 3);
      g.line(x, y - 1, a, z - 1, CORAL, 2);
      g.rect(a, z - 1, 1, 3, GOLD[2]);
    }
    g.rect(4, 13, 3, 4, GOLD[0]);
    g.rect(4, 13, 2, 2, CREAM);
  },
  sign(g, light) {
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      g.line(0, 1, 3, -2, light, 2);
      g.rect(4, -5, 1, 4, light);
      g.rect(1, -4, 1, 4, light);
      g.restore();
    }
    g.rect(-1, 1, 2, 4, light);
  },
  warn: sound("kit.knocks", ({ brush, tap }) => {
    tap(257, 0.24, 0.086, 0, 1.5);
    tap(382, 0.22, 0.059, 0.16, 0.81);
    for (const at of [0.14, 0.27]) {
      brush(750, 0.1, 0.09, 0.38, at);
      tap(137, 0.1, 0.063, at, 0.53);
    }
  }),
  rush: sound("kit.steps", ({ brush, tap }) => {
    brush(1130, 0.31, 0.16, 0.18);
    tap(102, 0.25, 0.085, 0, 0.42);
  }),
  habitat: {
    terrain: "heather",
    litter: "leaves",
    tints: ({ GOLD }) => ["#d67548", GOLD[2], "#97543327"],
    sizes: [10, 8],
    circuit: 1,
  },
  grounds: [ground(3, "Stag Run", -200, 6), ground(5, "Cinder Heath", -236, 240, true)],
});
