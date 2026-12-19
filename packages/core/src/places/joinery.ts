import type { StreetArt } from "./roadside.ts";

export function hatch(g: StreetArt, mid: number, y: number, w: number, h: number) {
  g.arch(mid - w / 2 - 2, y - h - 2, w + 4, h + 2, g.BARK[0]);
  g.arch(mid - w / 2, y - h, w, h, g.DARK);
  for (const x of [mid - w / 2 - 1, mid + w / 2 - 4]) {
    g.planks(x, y - h + 5, 5, h - 5, 10);
    for (const dy of [6, h - 9]) g.rect(x, y - dy, 5, 2, g.IRON[1]);
  }
  g.bar(mid - w / 2 - 3, y - 3, w + 6, 3);
}

export function tackle(g: StreetArt, x: number, y: number, hook: number, bottom: number) {
  const high = hook > x ? x + 5 : x - 5;
  g.line(x + 2, y + 26, hook, y - 7, g.BARK[0], 4);
  g.line(x + 2, y + 26, hook, y - 7, g.BARK[3], 2);
  g.bar(x - 1, y - 10, 6, bottom - y + 10);
  g.line(high, y - 8, hook, y - 8, g.BARK[0], 5);
  g.line(high, y - 8, hook, y - 8, g.BARK[4], 2);
  g.oval(hook + 1, y - 6, 4, 4, g.IRON[1]);
  g.oval(hook + 1, y - 6, 2, 2, g.GOLD[0]);
  g.rect(hook, y - 4, 2, 33, g.BARK[0]);
  g.rect(hook, y - 4, 1, 32, g.EARTH[2]);
  for (const n of [-1, 1]) g.line(hook, y + 26, hook + n * 10, y + 38, g.EARTH[2], 2);
  g.rect(x - 2, y, 8, 3, g.IRON[2]);
  g.rect(x - 2, bottom - 5, 8, 4, g.IRON[2]);
}

export function stack(g: StreetArt, x: number, y: number) {
  g.stones(x, y, 10, 46, 89);
  g.rect(x - 1, y, 12, 4, g.IRON[1]);
  g.rect(x - 1, y, 12, 1, g.STEEL[3]);
  for (const k of [8, 29]) g.rect(x, y + k, 10, 3, g.IRON[2]);
}

export function sack(g: StreetArt, x: number, y: number) {
  g.oval(x, y - 5, 7, 6, g.EARTH[0]);
  g.oval(x - 1, y - 6, 6, 6, g.PAPER[0]);
  g.oval(x - 2, y - 6, 4, 5, g.PAPER[1]);
  g.rect(x - 3, y - 13, 6, 3, g.PAPER[0]);
  g.rect(x - 3, y - 12, 7, 2, g.BARK[2]);
  g.rect(x - 3, y - 15, 5, 3, g.PAPER[2]);
  g.rect(x - 1, y - 7, 1, 5, g.EARTH[2]);
  for (const i of [0, 2]) g.line(x - 3, y - 9 + i, x + 1, y - 7 + i, g.EARTH[2]);
}

export function bread(g: StreetArt, x: number, y: number) {
  g.bar(x, y - 5, 25, 5);
  for (const d of [4, 12, 20]) {
    g.oval(x + d, y - 7, 4, 6, g.BARK[1]);
    g.oval(x + d, y - 8, 3, 5, g.GOLD[0]);
    for (const n of [8, 11]) g.line(x + d - 2, y - n, x + d + 1, y - n - 1, g.GOLD[2]);
  }
  g.rect(x, y - 6, 25, 2, g.BARK[4]);
}
