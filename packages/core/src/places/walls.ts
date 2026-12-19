import type { Brush } from "../craft.ts";
import { loaf } from "./furniture.ts";

type Ramp = readonly [string, string, string, string];
export type Loop = (g: Brush, frame: number) => void;

export type StillLife = (x: number, y: number, w: number, h: number, n: number, hz: number, draw: Loop) => void;
export interface Wall extends Brush {
  readonly w: number;
  readonly mid: number;
  readonly metal: Ramp;
  readonly clay: Ramp;
  readonly window: () => void;
  readonly books: () => void;
  readonly clock: () => void;
  readonly mantle: (x: number, y: number, w: number, h: number) => void;
  readonly plants: (x: number, y: number, w: number) => void;
  readonly light: (x: number, y: number, r: number) => void;
  readonly animation: StillLife;
}
export interface Bay {
  span: number;
  paint: (g: Wall) => void;
}
export function bay(span: number, paint: Bay["paint"]): Bay {
  return { span, paint };
}

export const casement = bay(3, (g) => g.window());
export const bookcase = bay(4, (g) => g.books());
export const clockFace = bay(5, (g) => g.clock());
export const box = bay(4, (g) => {
  g.window();
  g.plants(2, 26, g.w - 4);
});
export const weights = bay(2, (g) => {
  const { mid, INK, GOLD, BARK } = g;
  g.mantle(1, -2, g.w - 2, 4);
  for (const s of [-1, 1]) {
    const x = mid + 4 * s,
      y = s === -1 ? 18 : 24;
    g.rect(x - 1, 2, 2, y, BARK[0]);
    g.rect(x - 1, 2, 1, y, GOLD[1]);
    g.rect(x - 3, y - 1, 6, 9, INK);
    g.rect(x - 2, y, 4, 7, GOLD[0]);
    g.rect(x - 1, y, 2, 5, GOLD[2]);
    g.rect(x, y + 5, 2, 1, BARK[2]);
  }
});
export const keys = bay(3, (g) => {
  const { w, BARK, GOLD, INK } = g;
  for (let j = 0; j < 3; j++) {
    const y = j * 11;
    g.mantle(1, y, w - 2, 4);
    for (let i = 5; i < w - 3; i += 7) {
      g.rect(i - 1, y + 1, 2, 2, BARK[0]);
      if ((j + 2 * i) % 5 === 0) continue;
      g.oval(i, y + 4, 2, 2, GOLD[1]);
      g.rect(i, y + 4, 1, 1, INK);
      g.rect(i, y + 6, 1, 4, GOLD[0]);
      g.rect(i + 1, y + 8, 2, 1, GOLD[2]);
    }
  }
});
export const hearth = bay(5, (g) => {
  const { mid, BARK, clay, metal, INK } = g;
  const h = Math.min(mid - 1, 19);
  g.rect(mid - h, 0, h * 2, 36, INK);
  for (let i = 0; i < 6; i++) {
    g.rect(mid - h + 1, 1 + i * 6, h * 2 - 2, 5, metal[1]);
    g.rect(mid - h + 1, 1 + i * 6, h * 2 - 2, 1, metal[2]);
    for (let x = mid - h + 5 + (i % 2) * 6; x < mid + h; x += 12) g.rect(x, 1 + i * 6, 1, 5, metal[0]);
  }
  g.mantle(mid - h, 3, h * 2, 5);
  g.rect(mid - 11, 13, 22, 22, BARK[0]);
  g.rect(mid - 10, 15, 20, 19, INK);
  g.mantle(mid - h, 33, 2 * h, 4);
  for (const s of [-1, 1]) {
    g.line(mid - 8, 31, mid + 6, 29 + s * 2, clay[0], 3);
    g.line(mid - 8, 30, mid + 6, 28 + s * 2, BARK[4]);
  }
  g.light(mid, 28, 37);
  g.animation(mid - 10, 13, 20, 20, 6, 7, (b, t) => {
    const { GOLD, CREAM, CORAL } = b;
    for (let i = 0; i < 4; i++) {
      const n = (t + 3 * i) % 6,
        x = i * 4 + 4,
        h = 6 + (i % 3) * 3 + (n < 3 ? n : 6 - n);
      b.oval(x, 14, 3, 4, clay[0]);
      b.oval(x, 14, 2, 3, CORAL);
      b.line(x, 15, x - 1, 18 - h, GOLD[0], 2);
      b.line(x - 1, 17 - h, x + (n % 3) - 2, 15 - h, GOLD[1]);
      b.rect(x, 12 + (i % 2), 2, 5, GOLD[1]);
      b.rect(x, 15, 1, 2, CREAM);
    }
    b.rect(3 + t, 7 - t, 1, 1, GOLD[2]);
    b.rect(16 - (t % 3), 2 + (5 - t), 1, 1, CORAL);
  });
});

export const curtain = bay(4, (g) => {
  const { w, clay, GOLD, INK } = g;
  g.window();
  for (const s of [-1, 1]) {
    const x = s === -1 ? 1 : w - 2;
    for (let i = 0; i < 32; i++) {
      const b = 2 + Math.floor(Math.abs(20 - i) * 0.3);
      g.rect(s === -1 ? x : x - b, i - 1, b + 1, 1, INK);
      g.rect(s === -1 ? x : x - b + 1, i - 1, b, 1, clay[0]);
      g.rect(x - s * Math.floor(b / 2), i - 1, 1, 1, clay[2]);
    }
    g.rect(s === -1 ? x - 1 : x - 4, 17, 6, 2, GOLD[1]);
  }
  g.mantle(0, -4, w, 3);
});
export const night = bay(5, (g) => {
  const { w, mid, BARK, CREAM } = g;
  g.window();
  g.rect(4, -1, w - 8, 24, "#1d22408e");
  for (let i = 0; i < w - 12; i += 5) g.rect(6 + i, ((i * 3) % 19) + 1, 1, 1, CREAM);
  g.line(0, 21, mid, -7, BARK[0], 3);
  g.line(w - 3, 21, mid, -7, BARK[0], 3);
  g.line(0, 22, mid, -6, BARK[3]);
  g.line(w - 1, 22, mid, -6, BARK[3]);
  g.animation(mid - 5, 2, 10, 11, 6, 2, (b, n) => {
    const s = n === 1 ? 2 : n === 2 ? 1 : 0;
    b.rect(5, 4 - s, 1, 1 + s * 2, b.GOLD[2]);
    b.rect(5 - s, 4, 1 + 2 * s, 1, b.CREAM);
  });
});
export const rolls = bay(4, (g) => {
  const { BARK, clay, PAPER, GREEN, SKY, metal, GOLD, INK, w } = g;
  const n = Math.floor((w - 2) / 9),
    d = Math.floor((w - n * 9) / 2);
  for (let i = 0; i < n; i++) {
    const c = [clay[1], GREEN[2], PAPER[0], SKY[4], metal[2], GOLD[0]][i % 6] ?? INK;
    const x = d + i * 9,
      y = (i % 3) * 2;
    g.rect(x, y, 9, 30 - y, INK);
    g.rect(x + 1, y, 7, 30 - y, c);
    g.oval(x + 4, y, 3, 2, PAPER[0]);
    g.oval(x + 4, y, 1, 1, BARK[1]);
    g.rect(x + 2, y + 2, 1, 26 - y, "#fff3cf61");
    g.rect(x + 5, y + 2, 2, 26 - y, "#1a0f1e40");
    g.rect(x + 1, 15, 7, 4, BARK[3]);
    g.rect(x + 2, 16, 5, 2, PAPER[1]);
  }
  g.mantle(0, 29, w, 4);
});
export const copper = bay(3, (g) => {
  const { w, INK, BARK, GOLD, clay } = g;
  g.mantle(0, 0, w, 4);
  for (let x = 7 + Math.floor(((w - 2) % 12) / 2); x < w - 5; x += 12) {
    const y = 14 + (x % 5);
    g.rect(x - 1, 2, 3, y - 3, INK);
    g.rect(x, 3, 1, y - 4, GOLD[0]);
    g.oval(x, y, 6, 6, INK);
    g.oval(x, y, 5, 5, GOLD[0]);
    g.oval(x, y + 1, 4, 4, clay[0]);
    g.oval(x, y, 3, 3, BARK[2]);
    g.rect(x - 3, y - 3, 4, 1, GOLD[2]);
  }
});
export const breads = bay(3, (g) => {
  for (let y = 8; y < 32; y += 11) {
    for (let x = 8 + Math.floor((g.w % 16) / 2); x <= g.w - 8; x += 16) loaf(g, x, y);
    g.mantle(0, y + 1, g.w, 3);
  }
});
export const perch = bay(4, (g) => {
  g.window();
  g.mantle(0, 27, g.w, 4);
  const a = g.metal;
  for (let x = 2; x < g.w - 16; x += 23) {
    g.animation(x, 12, 17, 16, 6, 2.4 + (x % 5) * 0.12, (b, t) => {
      const h = t === 3 ? 3 : t === 4 ? 1 : 0;
      b.rect(7, 12, 1, 3, b.GOLD[0]);
      b.rect(10, 12, 1, 3, b.GOLD[0]);
      b.line(1, 9, 5, 10, a[0], 2);
      b.oval(8, 9, 5, 4, a[0]);
      b.oval(7, 8, 4, 3, a[2]);
      b.line(2, 9, 8, 7, a[1], 2);
      b.rect(10, 4 + h, 4, 6 - h, b.GREEN[1]);
      b.oval(12, 4 + h, 3, 3, a[3]);
      b.rect(13, 3 + h, 1, 1, b.INK);
      b.rect(15, 4 + h, 2, 1, b.GOLD[1]);
    });
  }
});
