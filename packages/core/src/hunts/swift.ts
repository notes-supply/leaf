import { sound } from "../craft.ts";
import { creature, ground, shot, wave } from "./kind.ts";

const soot = "#44293a",
  slate = "#66505c",
  rust = "#984331",
  copper = "#c86b3f";

export const swift = creature("swift", {
  order: 4,
  name: "Kiln swift",
  sample: "Ember quill",
  xp: 24,
  hint: "Its throat lights twice. Step across each streak as the bird spits a coal.",
  life: 118,
  pace: 56,
  reach: 136,
  recover: 1470,
  attacks: [shot(940, 420, 10, 19), shot(720, 350, 9, 16)],
  hitRadius: 9,
  height: 43,
  shadow: 0.59,
  idle: 89,
  glow: 24,
  actor(g, n, run, charge) {
    const { GOLD, CREAM, PAPER, INK, CORAL } = g;
    const beat = wave(n),
      up = charge ? 6 : Math.round(beat * 11);
    const dip = charge ? 2 : run ? -2 : 0;
    g.translate(0, -21 + Math.round(wave(n - 1) * 2) + dip);
    // Split tail trails behind the body. Wing tips lead on the upstroke
    // and fold back at the elbow on the way down.
    for (const s of [-1, 1]) {
      const x = -19 + s * 2,
        y = 4 + s * (charge ? 7 : 4) + Math.round(wave(n + 2) * 2);
      g.line(-4, 1, x, y, soot, 3);
      g.line(-6, 2, x + 1, y + 1, s < 0 ? rust : slate);
      g.rect(x - 1, y, 3, 2, GOLD[0]);
    }
    function wing(far: boolean) {
      const x = far ? 4 : -3,
        joint = x - (charge ? 1 : 6),
        y = -8 - Math.round(up * 0.52);
      const tip = x - (charge ? 12 : 19),
        end = y - 2 - Math.round(up * 0.66);
      g.line(x, -1, joint, y, soot, 5);
      g.line(joint, y, tip, end, soot, 3);
      for (let i = 0; i < 5; i++) {
        const w = i / 5,
          u = Math.round(tip + (joint - tip) * w),
          v = Math.round(end + (y - end) * w);
        const b = 2 + i + Math.round((1 - w) * (charge ? 0 : 3));
        g.line(u, v, u - 2, v + b, far ? soot : slate, 3);
        g.rect(u - 2, v + b, 3, 2, far ? rust : copper);
        if (!far) g.rect(u - 1, v + b, 1, 1, GOLD[1]);
      }
      g.line(x, -1, joint, y, far ? slate : rust, 3);
      g.line(joint, y, tip, end, far ? rust : copper);
    }
    wing(true);
    g.oval(-1, 1, 10, 6, soot);
    g.oval(2, 2, 7, 5, rust);
    g.oval(4, 3, 5, 4, copper);
    g.oval(7, -3, 6, 6, soot);
    g.line(6, -6, 1, -11, soot, 2);
    g.line(9, -6, 6, -11, rust, 2);
    g.rect(6, -5, 6, 2, charge ? GOLD[2] : PAPER[0]);
    g.rect(9, -5, 2, 2, INK);
    g.rect(11, -2, 5, 2, GOLD[0]);
    g.rect(14, -1, 2, 2, GOLD[1]);
    g.oval(7, 2, charge ? 6 : 4, charge ? 5 : 3, charge ? CORAL : GOLD[0]);
    g.oval(8, 2, charge ? 4 : 2, charge ? 4 : 2, GOLD[1]);
    if (charge) {
      g.rect(7, 0, 3, 4, CREAM);
      for (let i = 0; i < 3; i++) {
        const k = (i * 3 + n) % 8;
        g.rect(11 + k, 2 - k + i * 3, 1 + (i % 2), 2, k < 5 ? GOLD[2] : CORAL);
      }
    }
    wing(false);
  },
  find(g) {
    g.line(4, 16, 14, 4, soot, 3);
    for (let i = 0; i < 7; i++) {
      const x = 8 + i,
        y = 12 - i;
      g.line(x, y, x - 1, y - 4, i < 4 ? rust : copper, 2);
      g.line(x + 1, y + 1, x + 4, y, i % 2 ? copper : g.CORAL, 2);
    }
    g.line(4, 16, 15, 4, g.GOLD[2]);
    g.rect(13, 2, 2, 2, g.CREAM);
  },
  sign(g, ink) {
    for (const side of [-1, 1]) {
      g.line(0, 0, side * 5, -3, ink, 2);
      g.line(0, 1, side * 2, 4, ink);
    }
    g.rect(0, -2, 2, 4, ink);
  },
  warn: sound("kit.notes", ({ tap, chime, brush }) => {
    brush(480, 0.42, 0.065, 2.1);
    tap(660, 0.18, 0.045, 0, 1.64);
    chime(12, 0.17, 0.036, 0.21);
    tap(940, 0.26, 0.045, 0.36, 0.72);
  }),
  rush: sound("kit.sparkles", ({ tap, brush }) => {
    brush(3900, 0.18, 0.115, 0.26);
    tap(1160, 0.17, 0.055, 0, 0.35);
    brush(1100, 0.21, 0.049, 0.3, 0.07);
  }),
  habitat: {
    terrain: "heather",
    litter: "motes",
    tints: ({ GOLD }) => [copper, GOLD[2], "#90412832"],
    sizes: [12, 10],
    circuit: 4,
  },
  grounds: [ground(6, "Kiln Rise", 142, 105)],
});
