import type { Animation, Brush } from "../craft.ts";

type Ramp = readonly [string, string, string, string];
export interface Interior extends Brush {
  readonly metal: Ramp;
  readonly clay: Ramp;
  readonly iron: readonly [...Ramp, string];
  readonly violet: readonly [...Ramp, string];
  readonly colour: Ramp;
  readonly supper: boolean;
  readonly stage: number;
  rail(x: number, y: number, w: number, h: number): void;
  boards(x: number, y: number, w: number, h: number, wide?: number): void;
  shelves(x: number, y: number, w: number): void;
  clock(x: number, y: number): void;
  lamp(x: number, y: number): void;
  flowers(x: number, y: number, w: number): void;
  light(x: number, y: number, r: number): void;
  animation: Animation;
}
type Paint = (g: Interior, x: number, y: number, w: number, h: number) => void;
export interface Publication {
  id: string;
  resource: string;
  title: string;
  label: string;
}
export interface Fitting {
  print?: Publication;
  draw: Paint;
  interaction?: string;
}
export function furnish(draw: Paint, interaction?: string): Fitting {
  return interaction ? { draw, interaction } : { draw };
}
function meal(g: Interior, x: number, y: number): void {
  g.oval(x + 1, y + 2, 8, 4, g.BARK[1]);
  g.oval(x, y, 8, 4, g.PAPER[1]);
  g.oval(x, y - 1, 6, 3, g.clay[1]);
  g.rect(x - 2, y - 2, 3, 2, g.GOLD[1]);
  g.rect(x + 1, y - 1, 2, 1, g.GREEN[3]);
  g.rect(x + 10, y - 4, 1, 7, g.iron[4]);
}
function bench(g: Interior, x: number, y: number, w: number): void {
  g.rect(x - 2, y + 2, w + 5, 16, "#160d1e65");
  g.rect(x, y, w, 16, g.INK);
  g.boards(x + 1, y + 1, w - 2, 14, 4);
  g.rect(x - 1, y + 6, w + 2, 2, g.BARK[0]);
  g.rect(x - 1, y + 6, w + 2, 1, g.GOLD[0]);
  for (const i of [x, x + w - 5]) g.rail(i, y + 6, 5, 10);
}
function pigeon(g: Interior, x: number, y: number): void {
  g.rect(x - 4, y, 8, 2, g.INK);
  g.oval(x, y - 3, 6, 3, g.metal[1]);
  g.rect(x - 7, y - 4, 9, 3, g.metal[2]);
  g.rect(x + 1, y - 7, 5, 6, g.GREEN[1]);
  g.rect(x + 1, y - 9, 6, 5, g.metal[3]);
  g.rect(x + 5, y - 8, 1, 1, g.INK);
  g.rect(x + 7, y - 6, 2, 1, g.GOLD[1]);
}
export function loaf(g: Brush, x: number, y: number): void {
  g.oval(x, y, 8, 3, g.BARK[1]);
  g.oval(x, y - 2, 7, 4, g.GOLD[0]);
  for (let i = -4; i <= 4; i += 4) g.line(x + i - 1, y - 4, x + i + 1, y - 2, g.PAPER[1], 1);
}
function gear(g: Brush, x: number, y: number, r: number, phase: number): void {
  for (let i = 0; i < 12; i++) {
    const a = phase + (i * Math.PI) / 6;
    const u = Math.round(Math.cos(a) * r),
      v = Math.round(Math.sin(a) * r);
    g.rect(x + u - 2, y + v - 2, 5, 5, g.GOLD[0]);
  }
  g.oval(x, y, r, r, g.BARK[1]);
  g.oval(x, y, r - 2, r - 2, g.GOLD[1]);
  g.oval(x, y, r - 4, r - 4, g.INK);
  for (let i = 0; i < 4; i++) {
    const a = phase + (i * Math.PI) / 2;
    g.line(x, y, x + Math.round(Math.cos(a) * (r - 3)), y + Math.round(Math.sin(a) * (r - 3)), g.GOLD[0]);
  }
  g.oval(x, y, 2, 2, g.PAPER[0]);
  g.rect(x, y, 1, 1, g.BARK[0]);
}
function sack(g: Interior, x: number, y: number): void {
  g.oval(x, y - 5, 8, 8, g.BARK[1]);
  g.oval(x, y - 7, 7, 8, g.PAPER[0]);
  g.oval(x, y - 9, 6, 6, g.PAPER[1]);
  g.rect(x - 4, y - 17, 9, 4, g.PAPER[0]);
  g.rect(x - 5, y - 14, 10, 2, g.BARK[3]);
  g.rect(x - 2, y - 9, 5, 5, g.clay[1]);
}
type Top = (g: Interior, x: number, y: number, w: number) => void;
export const desk = (top: Top) =>
  furnish((g, x, y, w) => {
    bench(g, x, y, w);
    top(g, x + 5, y + 2, w - 10);
  });

function ledger(g: Interior, x: number, y: number) {
  const { BARK, clay, CREAM, PAPER, INK, metal } = g;
  g.rect(x - 1, y - 3, 28, 8, clay[0]);
  for (let i = 0; i < 2; i++) {
    const u = x + i * 13;
    g.rect(u, y - 3, 13, 7, PAPER[0]);
    g.rect(u + 1, y - 5, 11, 8, PAPER[i + 1] ?? CREAM);
    g.rect(u + 2, y - 5, 7 + i, 1, CREAM);
    for (let j = 0; j < 3; j++) g.rect(u + 3, y - 3 + j * 2, 4 + ((i * 3 + j) % 4), 1, j === 2 ? clay[1] : BARK[3]);
  }
  g.rect(x + 11, y + 2, 2, 4, clay[2]);
  const a = x + 34;
  g.rect(a - 4, y - 4, 9, 7, INK);
  g.rect(a - 3, y - 3, 7, 5, metal[0]);
  g.rect(a - 3, y - 2, 2, 3, metal[2]);
  g.rect(a - 2, y - 6, 5, 2, BARK[0]);
  g.line(a + 2, y - 8, a + 9, y - 16, PAPER[0], 3);
  g.line(a, y - 4, a + 11, y - 16, CREAM);
  g.rect(a + 4, y - 12, 2, 4, PAPER[1]);
  g.rect(a + 6, y - 15, 2, 3, PAPER[2]);
  g.rect(a + 7, y - 10, 2, 1, BARK[1]);
}
export const records = desk(ledger);
export const reception = desk((g, x, y, w) => {
  ledger(g, x, y);
  const a = x + w - 6;
  g.rect(a - 7, y + 2, 14, 2, g.INK);
  g.oval(a, y, 6, 3, g.BARK[1]);
  g.oval(a, y - 2, 5, 4, g.GOLD[0]);
  g.rect(a - 4, y - 4, 3, 4, g.GOLD[1]);
  g.rect(a - 3, y - 4, 2, 2, g.CREAM);
  g.rect(a - 1, y - 8, 3, 3, g.BARK[0]);
  g.rect(a - 2, y - 9, 5, 2, g.GOLD[2]);
  g.rect(a - 6, y + 1, 13, 1, g.GOLD[1]);
});
export const cloth = desk((g, x, y, w) => {
  const { INK, clay, PAPER, GREEN, SKY, GOLD, metal } = g;
  for (let i = 0; i < 4; i++) {
    const u = x + i,
      v = y - i * 3;
    const c = [clay[2], PAPER[0], GREEN[2], SKY[4]][i] ?? INK;
    g.rect(u - 1, v - 1, 21, 5, INK);
    g.rect(u, v, 19, 3, c);
    g.rect(u + 1, v, 17, 1, "#fff4c374");
    g.rect(u + 4, v - 1, 2, 4, PAPER[1]);
    g.rect(u + 16, v + 1, 3, 1, "#23132685");
  }
  const a = x + w - 7;
  g.rect(a - 12, y - 8, 6, 9, INK);
  g.rect(a - 11, y - 9, 4, 9, clay[1]);
  g.rect(a - 12, y - 10, 6, 2, PAPER[0]);
  g.rect(a - 10, y - 8, 1, 5, clay[3]);
  for (let i = 0; i < 2; i++) {
    const v = y + 1 - i * 6;
    g.line(a - 6, y - 5 + i * 6, a + 6, v, INK, 2);
    g.line(a - 6, y - 5 + i * 6, a + 5, v, metal[3]);
    g.oval(a + 4, v, 3, 3, g.BARK[0]);
    g.oval(a + 4, v, 2, 2, GOLD[1]);
    g.oval(a + 4, v, 1, 1, g.BARK[2]);
  }
  g.rect(a - 1, y - 3, 2, 2, GOLD[2]);
});
export const candleBench = desk((g, x, y, w) => {
  const { BARK, GOLD, PAPER, CREAM } = g;
  for (let i = 0; i < 6; i++) {
    const a = x + 3 + i * 8,
      v = y - (i % 3) * 3;
    g.rect(a - 3, v - 5, 7, 7, BARK[1]);
    g.oval(a, v - 4, 3, 2, PAPER[0]);
    g.rect(a - 2, v - 5, 5, 6, (i % 2 === 0 ? PAPER : GOLD)[1]);
    g.rect(a - 1, v - 5, 1, 4, CREAM);
    g.rect(a, v - 8, 1, 3, BARK[0]);
    if (i === 2 || i === 3) {
      g.light(a, v - 8, 16);
      g.animation(a - 2, v - 13, 5, 7, 5, 6 + i * 0.3, (b, t) => {
        const dx = (t % 3) - 1;
        b.oval(2, 4, 2, 2, b.CORAL);
        b.line(2, 4, 2 + dx, 1 + (t % 2), b.GOLD[1], 2);
        b.rect(2, 4, 1, 2, b.CREAM);
      });
    }
  }
  g.rect(x - 1, y + 2, w + 2, 2, BARK[1]);
});
export const watch = desk((g, x, y) => {
  g.rect(x + 3, y - 2, 24, 7, g.BARK[1]);
  g.rect(x + 4, y - 2, 22, 6, g.metal[1]);
  g.oval(x + 14, y, 6, 4, g.INK);
  g.oval(x + 14, y, 5, 3, g.GOLD[1]);
  g.oval(x + 14, y, 4, 2, g.PAPER[1]);
  g.line(x + 14, y, x + 16, y - 1, g.iron[0]);
  g.rect(x + 13, y, 2, 1, g.clay[1]);
  g.rect(x + 32, y - 1, 11, 1, g.INK);
  g.rect(x + 38, y - 2, 5, 2, g.clay[3]);
  g.rect(x + 30, y + 1, 3, 2, g.GOLD[1]);
});
export const bed = furnish((g, x, y, w, h) => {
  const { PAPER, BARK, GOLD, CREAM, colour } = g;
  const v = y + h;
  g.rail(x, y - 5, w, h + 4);
  g.rect(x + 2, y - 2, w - 4, h - 1, PAPER[0]);
  g.rect(x + 4, y - 2, w - 8, h - 4, PAPER[1]);
  const pair = w > 39,
    length = pair ? Math.floor((w - 10) / 2) : w - 14;
  for (let i = 0; i < (pair ? 2 : 1); i++) {
    const u = x + (pair ? 4 + i * (length + 2) : 7);
    g.rect(u, y + 1, length, 10, PAPER[0]);
    g.rect(u + 1, y, length - 2, 10, PAPER[1]);
    g.rect(u, y + 1, length, 7, PAPER[1]);
    g.rect(u + 1, y + 1, length - 2, 7, PAPER[2]);
    g.rect(u + 2, y, length - 4, 9, PAPER[2]);
    g.rect(u + 2, y + 1, length - 4, 2, CREAM);
    g.rect(u + 1, y + 5, 3, 1, PAPER[1]);
    g.rect(u + length - 5, y + 7, 2, 1, PAPER[1]);
  }
  g.rect(x + 1, y + 10, w - 2, h - 13, colour[0]);
  g.rect(x + 3, y + 11, w - 6, h - 15, colour[2]);
  const n = Math.floor((w - 7) / 7),
    u0 = x + Math.floor((w - n * 7) / 2);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 3; j++) {
      const bx = u0 + i * 7,
        by = y + 15 + j * 6;
      if ((i + j) % 2 === 0) {
        g.rect(bx, by, 6, 5, colour[1]);
        g.rect(bx + 1, by + 1, 4, 3, colour[3]);
        g.rect(bx + 2, by + 2, 2, 1, PAPER[0]);
      } else {
        g.rect(bx + 1, by + 2, 4, 1, colour[3]);
        g.rect(bx + 2, by + 1, 2, 3, colour[3]);
      }
    }
  g.rect(x + 2, y + 10, w - 4, 4, colour[3]);
  g.rect(x + 2, y + 12, w - 4, 1, PAPER[0]);
  for (let i = 3; i < w - 3; i += 4) g.rect(x + i, y + 10, 1, 3, colour[2]);
  g.rail(x - 1, v - 7, w + 2, 7);
  for (const u of [x + 1, x + w - 2]) {
    for (const z of [y - 4, v - 8]) {
      g.rail(u - 2, z, 5, 10);
      g.oval(u, z, 2, 2, BARK[0]);
      g.oval(u, z - 1, 2, 2, BARK[3]);
      g.rect(u - 1, z - 2, 2, 1, GOLD[1]);
      g.rect(u - 1, z + 2, 3, 1, BARK[4]);
    }
  }
});
export const organ = furnish((g, x, y, w) => {
  for (let i = 0; i < 10; i++) {
    const tall = 23 - Math.abs(5 - i) * 3;
    g.rect(x + i * 4 + 3, y - tall, 4, tall, g.iron[0]);
    g.rect(x + i * 4 + 4, y - tall + 1, 2, tall - 1, g.GOLD[0]);
    g.rect(x + i * 4 + 4, y - tall + 2, 1, tall - 4, g.PAPER[1]);
  }
  bench(g, x, y, w);
  for (let i = 0; i < 19; i++) {
    g.rect(x + 4 + i * 2, y + 2, 2, 7, g.CREAM);
    g.rect(x + 4 + i * 2, y + 2, 1, i % 3 === 0 ? 7 : 4, g.INK);
  }
});
export const loom = furnish((g, x, y, w, h) => {
  const v = y + h;
  g.rect(x + 3, y - 9, w - 6, h + 5, g.BARK[1]);
  for (let i = 5; i < w - 3; i += 2) g.rect(x + i, y - 7, 1, h - 2, g.PAPER[0]);
  g.rect(x + 4, y + 2, w - 8, h - 8, g.violet[2]);
  for (let i = 5; i < h - 8; i += 5) g.rect(x + 4, y + i, w - 8, 2, i % 2 ? g.PAPER[0] : g.SKY[4]);
  for (const u of [x, x + w - 5]) g.rail(u, y - 15, 5, h + 15);
  for (const j of [y - 12, y + 5, v - 8]) g.rail(x - 1, j, w + 2, 5);
});
export const rack = furnish((g, x, y, w, h) => {
  const v = y + h;
  g.rail(x, y - 11, w, 4);
  for (let i = 0; i < 3; i++) {
    const u = x + i * 7;
    g.rect(u, y - 7, 6, 19, g.INK);
    g.rect(u + 1, y - 6, 4, 16, [g.clay[1], g.GOLD[0], g.GREEN[2]][i] ?? g.INK);
    g.rect(u + 2, y - 5, 1, 9, g.PAPER[1]);
  }
  g.rail(x - 1, v - 4, w + 2, 4);
});
export const stove = furnish((g, x, y, w) => {
  bench(g, x, y, w);
  g.rect(x + 1, y - 2, 24, 12, g.iron[1]);
  g.oval(x + 13, y, 11, 7, g.iron[4]);
  g.oval(x + 13, y - 3, 9, 4, g.iron[0]);
  g.oval(x + 13, y - 2, 8, 3, g.clay[1]);
  g.line(x + 13, y - 2, x + 18, y - 12, g.BARK[4], 2);
  meal(g, x + w - 18, y + 4);
  g.animation(x + 6, y - 23, 14, 21, 10, 5, (b, t) => {
    for (let i = 0; i < 3; i++) {
      const n = (t + 3 * i) % 10;
      const a = i * 4 + Math.round(1.5 * Math.sin(n * 0.56));
      b.oval(a + 2, 18 - n * 2, 1 + Math.floor(n / 4), 2, "#f9dfc02c");
      b.rect(a + 2, 18 - n * 2, 1, 2, "#fff4d85c");
    }
  });
});
export const table = furnish((g, x, y, w, h) => {
  const a = x + Math.floor(w / 2);
  for (let j = 0; j < h - 9; j += 20) {
    g.rail(x - 3, y + j, 7, 10);
    g.rail(x + w - 3, y + j + 2, 7, 10);
  }
  g.rail(x, y - 3, w, h + 1);
  g.boards(x + 1, y - 2, w - 2, h - 4);
  g.rect(a - 4, y - 2, 8, h - 4, g.clay[0]);
  if (h > 30) for (let j = 0; j < 3; j++) meal(g, a + (j % 2 ? 5 : -5), y + 5 + j * 16);
  else if (g.supper) meal(g, a, y + 4);
  else g.lamp(a, y + 1);
});
export const bookcase = furnish((g, x, y, w, h) => {
  for (let j = 0; j < h - 8; j += 18) g.shelves(x, y + j - 7, w);
});
export const chart = furnish((g, x, y, w, h) => {
  g.rail(x, y - 1, w, h);
  g.rect(x + 2, y + 1, w - 4, h - 6, g.PAPER[0]);
  g.rect(x + 5, y + 3, w - 10, h - 10, g.PAPER[1]);
  const length = w - 12,
    height = h - 10;
  for (let i = 0; i < length; i++) {
    const mid = y + 3 + Math.floor((0.47 + 0.22 * Math.sin(i / 6)) * height);
    g.rect(x + 6 + i, mid, 1, 2, g.metal[2]);
    if (i % 6 === 0 && height > 10) g.rect(x + 6 + i, mid + 4, 2, 1, g.clay[1]);
    if (i % 11 === 5 && height > 12) g.oval(x + 6 + i, mid - 3, 2, 1, g.GREEN[2]);
  }
  for (const u of [x + 3, x + w - 6]) {
    g.rect(u, y + 2, 3, h - 8, g.PAPER[0]);
    g.rect(u + 1, y + 1, 2, h - 8, g.CREAM);
  }
  if (w > 28) {
    g.oval(x + w - 9, y + 7, 5, 4, g.BARK[0]);
    g.oval(x + w - 9, y + 7, 4, 3, g.GOLD[0]);
    g.oval(x + w - 9, y + 7, 3, 2, g.PAPER[2]);
    g.line(x + w - 11, y + 9, x + w - 7, y + 5, g.clay[1]);
  }
});
const plant = (tree: boolean) =>
  furnish((g, x, y, w, h) => {
    const a = x + Math.floor(w / 2);
    const v = y + h;
    g.rect(x + 2, v - 11, w - 4, 11, g.clay[0]);
    g.rect(x + 3, v - 10, w - 7, 8, g.clay[1]);
    g.rect(x, v - 12, w, 3, g.clay[2]);
    if (!tree) g.flowers(x, v - 12, w);
    else {
      g.rail(a - 2, v - 30, 5, 18);
      for (let i = 0; i < 5; i++) {
        const u = a + Math.round(Math.cos(i * 1.25) * 8),
          z = v - 34 + Math.round(Math.sin(i * 1.25) * 5);
        g.oval(u, z, 8, 7, g.GREEN[0]);
        g.oval(u - 2, z - 2, 6, 4, g.GREEN[2]);
        g.rect(u, z, 3, 4, g.GOLD[1]);
      }
    }
  });
export const pot = plant(false),
  tree = plant(true);
export const seedlings = furnish((g, x, y, w) => {
  bench(g, x, y, w);
  g.flowers(x + 2, y, w - 4);
  for (let i = 10; i < w - 3; i += 12) g.rect(x + i, y - 10, 2, 6, g.PAPER[1]);
});
export const flour = furnish((g, x, y, w, h) => {
  const a = x + Math.floor(w / 2);
  const v = y + h;
  sack(g, a - 4, y + 7);
  sack(g, a + 5, y + 11);
  if (h > 20) {
    sack(g, a - 8, v - 1);
    sack(g, a + 7, v - 2);
  }
});
export const bread = furnish((g, x, y, w) => {
  bench(g, x, y, w);
  for (let i = 0; i < 3; i++) loaf(g, x + 11 + i * 19, y + 3);
});
export const pendulum = furnish((g, x, y, w) => {
  const a = x + Math.floor(w / 2);
  g.rail(x, y - 17, w, 33);
  g.rect(a - 6, y - 7, 13, 20, g.INK);
  g.clock(a, y - 14);
  g.animation(a - 6, y - 1, 13, 15, 12, 8, (b, t) => {
    const dx = Math.round(3 * Math.sin((t * Math.PI) / 6));
    b.line(6, 0, 6 + dx, 8, b.GOLD[0]);
    b.oval(6 + dx, 8, 3, 3, b.GOLD[1]);
    b.rect(5 + dx, 6, 2, 2, b.GOLD[3]);
  });
});
export const gears = furnish((g, x, y, w, h) => {
  const a = x + Math.floor(w / 2);
  g.rail(x, y, w, h);
  g.rect(x + 3, y + 3, w - 6, h - 6, g.iron[1]);
  g.animation(a - 18, y - 6, 36, 37, 12, 6, (b, t) => {
    gear(b, 13, 12, 10, (t * Math.PI) / 24);
    gear(b, 25, 26, 7, (-t * Math.PI) / 24);
  });
});
export const bells = furnish((g, x, y, w, h) => {
  for (let i = 0; i < 3; i++) {
    const u = x + 5 + i * 11;
    g.rect(u, y - 10, 1, 32, g.GOLD[0]);
    g.oval(u, y + 5 + i * 4, 4, 6, g.GOLD[0]);
    g.rect(u - 5, y + 7 + i * 4, 11, 3, g.GOLD[1]);
    g.rect(u - 1, y + 11 + i * 4, 3, 3, g.INK);
  }
  g.rail(x - 2, y - 10, w + 4, 5);
  for (const u of [x - 2, x + w - 3]) g.rail(u, y - 10, 5, h + 10);
}, "bells");
export const roost = furnish((g, x, y, w, h) => {
  g.rail(x, y - 6, w, h + 6);
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 3; i++) {
      const u = x + 3 + i * 15,
        row = y - 3 + j * 16;
      g.rect(u, row, 13, 13, g.INK);
      if ((i + j) % 2 === 0) pigeon(g, u + 6, row + 11);
      else g.oval(u + 6, row + 10, 5, 2, g.PAPER[0]);
    }
});
export const telescope = furnish((g, x, y, w, h) => {
  const a = x + Math.floor(w / 2);
  const v = y + h;
  for (const d of [-1, 1]) g.line(a, y - 6, a + d * 13, v, g.BARK[4], 3);
  g.line(x, y + 1, x + w - 4, y - 16, g.iron[0], 8);
  g.line(x + 2, y + 1, x + w - 3, y - 15, g.GOLD[0], 5);
  g.rect(x + w - 6, y - 19, 7, 13, g.metal[0]);
  g.rect(x + w - 3, y - 18, 3, 10, g.metal[3]);
});
export const stool = furnish((g, x, y, w) => {
  bench(g, x, y, w);
  g.rect(x + 3, y - 2, w - 6, 7, g.colour[2]);
});
export const parcels = furnish((g, x, y, w, h) => {
  const v = y + h;
  for (const j of [v - 32, v - 16]) {
    g.rail(x, j, w, 15);
    g.rect(x + 6, j + 1, 3, 13, g.PAPER[0]);
    g.rect(x + 2, j + 6, w - 4, 2, g.PAPER[0]);
    g.rect(x + 14, j + 2, 6, 5, g.CREAM);
    g.rect(x + 15, j + 3, 4, 1, g.BARK[3]);
    g.rect(x + 16, j + 5, 3, 1, g.PAPER[0]);
    g.oval(x + 7, j + 6, 2, 2, g.clay[1]);
  }
});
export const anvil = furnish((g, x, y, w, h) => {
  const { metal, iron, INK, GOLD, CORAL, CREAM, BARK } = g;
  bench(g, x, y, w);
  const a = x + Math.floor(w / 2),
    v = y + h;
  for (let i = 0; i < 4; i++) {
    const u = x + 4 + i * 4;
    g.rect(u, y - 1 - i, 3, 7 + i, iron[0]);
    g.rect(u, y - 2 - i, 2, 7 + i, metal[1]);
    g.rect(u, y - 2 - i, 2, 1, metal[3]);
  }
  g.rect(a - 10, v - 11, 21, 11, BARK[0]);
  for (let i = 0; i < 5; i++) g.rect(a - 9 + i * 4, v - 9, 3, 8, i % 2 ? BARK[2] : BARK[3]);
  g.rect(a - 10, v - 6, 21, 2, iron[1]);
  g.rect(a - 11, y + 4, 23, 4, iron[0]);
  g.rect(a - 7, y, 14, 6, iron[0]);
  g.rect(a - 6, y, 10, 5, metal[0]);
  g.rect(a - 10, y - 4, 21, 5, INK);
  for (let i = 0; i < 5; i++) g.rect(a + 10, y - 5 + i, 8 - i * 2, 1, metal[1]);
  g.rect(a - 9, y - 4, 19, 3, metal[1]);
  g.rect(a - 11, y - 6, 29, 2, metal[2]);
  g.rect(a - 10, y - 6, 12, 1, metal[3]);
  g.line(a - 15, y - 7, a + 2, y - 8, INK, 2);
  g.line(a - 6, y - 9, a + 5, y - 8, CORAL, 2);
  g.line(a + 2, y - 9, a + 9, y - 7, GOLD[1], 2);
  g.rect(a + 4, y - 8, 4, 1, CREAM);
  g.light(a + 5, y - 8, 17);
  g.line(a + 18, y + 3, x + w - 5, y - 8, BARK[0], 3);
  g.line(a + 18, y + 3, x + w - 5, y - 8, BARK[4]);
  g.rect(x + w - 10, y - 10, 9, 6, iron[0]);
  g.rect(x + w - 9, y - 9, 7, 4, metal[1]);
  g.rect(x + w - 8, y - 9, 5, 1, metal[3]);
});
export const coals = furnish((g, x, y, w, h) => {
  const { metal, iron, GOLD, CORAL } = g;
  g.rect(x, y - 2, w, h + 2, iron[0]);
  g.rect(x + 1, y - 1, w - 2, h, metal[0]);
  g.rect(x + 1, y - 1, w - 2, 2, metal[2]);
  g.rect(x + 3, y + 1, w - 6, h - 6, iron[0]);
  for (let u = 4; u < w - 5; u += 4) {
    g.rect(x + u, y + 3 + (u % 3), 3, 3, GOLD[u % 3] ?? CORAL);
    g.rect(x + u - 1, y + 7, 4, 3, CORAL);
    g.rect(x + u - 1, y + 5, 3, 3, iron[1]);
  }
  g.line(x + 3, y + h - 5, x + w - 3, y + 1, metal[2], 2);
  g.line(x + 6, y + h - 4, x + w - 4, y + 2, metal[1]);
  g.light(x + Math.floor(w / 2), y + 5, 20);
  g.animation(x + 4, y - 12, w - 8, 20, 10, 7, (b, i) => {
    const u = ((i % 5) * 2) % 8;
    b.oval(u + 2, 17, 2, 1, b.GOLD[2]);
    b.rect(3 + Math.round(Math.sin(i)), 16 - i * 2, 1, 1, i < 3 ? b.GOLD[2] : b.CORAL);
    b.rect(9 + Math.round(Math.cos(i)), 19 - i, 1, 1, b.GOLD[1]);
  });
});
export const basket = furnish((g, x, y, w, h) => {
  const { BARK, GOLD, PAPER } = g;
  const a = x + Math.floor(w / 2),
    v = y + h;
  g.rect(x, y, w, h, BARK[0]);
  g.rect(x + 2, y + 2, w - 4, h - 4, g.INK);
  for (const u of [x + 1, x + w - 4]) {
    g.rail(u, y - 18, 4, h + 18);
    g.line(u + 1, y - 15, a, y - 5, PAPER[0]);
  }
  g.rail(x, y - 19, w, 4);
  g.oval(a, y - 16, 4, 4, BARK[0]);
  g.oval(a, y - 16, 3, 3, GOLD[0]);
  g.oval(a, y - 16, 1, 1, g.INK);
  g.rect(a, y - 13, 1, 9, PAPER[1]);
  g.line(a, y - 5, x + 4, y + 1, PAPER[0]);
  g.line(a, y - 5, x + w - 5, y + 1, PAPER[0]);
  loaf(g, a, y + 2);
  for (let row = 0; row < 4; row++) {
    const y0 = v - 14 + 3 * row;
    const inset = 3 + row;
    g.rect(x + inset, y0, w - 2 * inset, 3, BARK[1]);
    for (let i = inset + (row % 2); i < w - inset - 1; i += 3) g.rect(x + i, y0, 2, 2, row % 2 ? GOLD[0] : BARK[4]);
  }
  g.rect(x + 2, v - 14, w - 4, 2, PAPER[0]);
});
export const hatStand = furnish((g, x, y, w, h) => {
  const { BARK, clay, CREAM, INK, PAPER } = g;
  const a = x + Math.floor(w / 2),
    v = y + h;
  g.oval(a, v - 3, 9, 4, INK);
  g.oval(a, v - 4, 8, 3, BARK[2]);
  g.rail(a - 2, y - 15, 5, h + 11);
  g.oval(a, y - 14, 6, 6, BARK[1]);
  g.oval(a, y - 15, 5, 5, PAPER[0]);
  g.oval(a, y - 17, 10, 3, BARK[0]);
  g.oval(a, y - 18, 10, 3, PAPER[0]);
  g.oval(a, y - 22, 5, 4, PAPER[1]);
  g.rect(a - 5, y - 21, 11, 3, clay[1]);
  g.rect(a + 2, y - 22, 3, 3, CREAM);
  g.rail(a - 8, y - 8, 17, 4);
  g.rect(a - 6, y - 6, 4, h - 1, clay[0]);
  g.rect(a - 5, y - 6, 2, h - 2, clay[2]);
  g.rect(a - 6, v - 10, 4, 2, PAPER[1]);
  g.rect(a + 4, y - 7, 3, 9, g.colour[3]);
});
export const starMap = furnish((g, x, y, w, h) => {
  const { PAPER, GOLD, metal } = g;
  const a = x + Math.floor(w / 2),
    v = y + Math.floor(h / 2) - 1;
  g.rail(x, y - 3, w, h + 3);
  g.rect(x + 2, y - 1, w - 4, h - 4, metal[0]);
  g.oval(a, v, 10, 9, g.INK);
  g.oval(a, v, 9, 8, metal[1]);
  g.oval(a, v, 8, 7, g.INK);
  for (let i = 0; i < 3; i++) {
    const u = a + i * 3 - 5,
      b = v + i * 2 - 3;
    g.line(u, b, u + 3, b + 2, metal[2]);
    g.rect(u - 1, b - 1, 2, 2, PAPER[1]);
  }
  g.oval(a + 5, v - 3, 2, 2, GOLD[1]);
  g.oval(a + 6, v - 4, 2, 2, g.INK);
  g.animation(a - 4, v - 7, 9, 8, 6, 2, (b, i) => {
    const r = i === 1 ? 1 : i === 2 ? 2 : 0;
    b.rect(4 - r, 3, r * 2 + 1, 1, b.GOLD[2]);
    b.rect(4, 3 - r, 1, 2 * r + 1, b.CREAM);
  });
});
