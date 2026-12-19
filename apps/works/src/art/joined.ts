import { BARK, GOLD, INK, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import type { KindPage } from "../kinds/kind.ts";
import { TILE } from "./belts.ts";
import { ironClad, stones } from "./machines.ts";

export const RAISE = 3;
export const SIDE = 7;
const WALL = 10;
const ROOF = 7;
export const RISE = RAISE + WALL + ROOF;
const SILL = ROOF + WALL;

export interface Hall {
  readonly back: HTMLCanvasElement;
  readonly front: HTMLCanvasElement;
}

export interface HallOf {
  readonly w: number;
  readonly h: number;
  readonly seed: number;
  readonly grade: number;
  readonly lit: boolean;
  readonly open: Uint8Array;
}

type Holds = "window" | "pair" | "door" | "louvre" | "board";
const HOLDS: readonly Holds[] = ["window", "pair", "louvre", "window", "board", "pair"];

function shaded(g: Ctx, x: number, y: number, w: number, h: number, a: number): void {
  g.globalAlpha = a;
  R(g, x, y, w, h, INK);
  g.globalAlpha = 1;
}

function window(g: Ctx, x: number, y: number, lit: boolean): void {
  R(g, x - 1, y - 1, 7, 7, BARK[0]);
  R(g, x, y, 5, 5, lit ? GOLD[1] : SKY[1]);
  R(g, x, y, 5, 1, lit ? GOLD[2] : SKY[2]);
  R(g, x + 2, y, 1, 5, BARK[0]);
  R(g, x - 1, y + 5, 7, 1, STONE[2]);
}

function door(g: Ctx, x: number): void {
  R(g, x - 1, ROOF + 2, 8, SILL - ROOF - 2, BARK[0]);
  R(g, x, ROOF + 3, 6, SILL - ROOF - 3, BARK[2]);
  R(g, x + 3, ROOF + 3, 1, SILL - ROOF - 3, BARK[1]);
  R(g, x, ROOF + 3, 6, 1, BARK[3]);
  R(g, x + 4, ROOF + 6, 1, 1, GOLD[1]);
}

function louvre(g: Ctx, x: number, lit: boolean): void {
  R(g, x - 1, ROOF + 2, 9, 5, BARK[0]);
  for (let k = 0; k < 2; k++) {
    R(g, x, ROOF + 3 + k * 2, 7, 1, BARK[3]);
    if (lit) R(g, x + 1 + k * 3, ROOF + 4 + k * 2, 2, 1, GOLD[0]);
  }
}

function board(g: Ctx, x: number, seed: number): void {
  R(g, x, ROOF + 2, 7, 5, BARK[0]);
  R(g, x + 1, ROOF + 3, 5, 3, BARK[3]);
  R(g, x + 1 + Math.floor(hash(seed, 3, 9) * 3), ROOF + 3, 2, 2, STONE[3]);
}

function chute(g: Ctx, x: number): void {
  R(g, x - 3, SILL - 3, 6, 3, INK);
  R(g, x - 2, SILL - 2, 4, 2, BARK[0]);
  R(g, x - 3, SILL - 4, 6, 1, STONE[3]);
}

function bays(w: number, seed: number): number[] {
  if (w <= 3) return [0, w];
  const at = [0];
  let x = 0;
  for (let k = 0; x < w; k++) {
    x += 2 + Math.floor(hash(seed, k, 5) * 3);
    if (w - x < 2) x = w;
    at.push(x);
  }
  return at;
}

function roof(g: Ctx, W: number, [lit, shade]: readonly [string, string], seed: number): void {
  for (let r = 0; r < ROOF; r++) {
    const inset = 2 - Math.floor((r * 4) / (ROOF - 1));
    R(g, inset - 1, r, W - inset * 2 + 2, 1, INK);
    if (r === 0 || r === ROOF - 1) continue;
    R(g, inset, r, W - inset * 2, 1, r === 1 ? lit : shade);
  }
  for (let r = 2, course = 0; r < ROOF - 1; course++) {
    const tall = r + 2 < ROOF - 1 && hash(seed, course, 11) > 0.4 ? 2 : 1;
    let x = 1 - Math.floor(hash(seed, course, 12) * 4);
    while (x < W) {
      const wide = 3 + Math.floor(hash(x, course, seed) * 4);
      const pick = hash(x, course, seed + 1);
      const x0 = Math.max(0, x);
      const x1 = Math.min(W, x + wide - 1);
      if (x1 > x0) {
        R(g, x0, r, x1 - x0, tall, pick > 0.78 ? lit : shade);
        if (pick < 0.12) shaded(g, x0, r, x1 - x0, tall, 0.3);
      }
      if (x1 < W && x1 >= 0) shaded(g, x1, r, 1, tall, 0.45);
      x += wide;
    }
    r += tall;
  }
  shaded(g, -2, ROOF - 2, W + 4, 1, 0.25);
}

function vent(g: Ctx, x: number, [lit, shade]: readonly [string, string], on: boolean): void {
  R(g, x - 3, 0, 7, 4, INK);
  R(g, x - 2, 1, 5, 1, lit);
  R(g, x - 2, 2, 5, 1, shade);
  R(g, x - 1, 2, 1, 1, on ? GOLD[1] : INK);
  R(g, x + 1, 2, 1, 1, on ? GOLD[1] : INK);
}

function back(page: KindPage, o: HallOf): HTMLCanvasElement {
  const { w, h, seed, lit } = o;
  const W = w * TILE;
  const { c, g } = makeCanvas(W + SIDE * 2, h * TILE + RISE);
  g.translate(SIDE, 0);
  const tiles: readonly [string, string] = page.map ?? [STONE[2], STONE[0]];
  const front = RISE + h * TILE - RAISE;

  R(g, 0, SILL, W, front - SILL, BARK[1]);
  R(g, 0, SILL, W, 1, BARK[0]);
  R(g, 0, SILL, 1, front - SILL, BARK[3]);
  R(g, W - 1, SILL, 1, front - SILL, BARK[0]);
  stones(g, 0, front, W, RAISE, w * 31 + h + seed);
  R(g, 0, front, W, 1, STONE[3]);
  R(g, -1, SILL, 1, front - SILL + RAISE, INK);
  R(g, W, SILL, 1, front - SILL + RAISE, INK);
  R(g, 0, front + RAISE - 1, W, 1, INK);

  R(g, 0, ROOF, W, WALL, BARK[2]);
  stones(g, 0, SILL - 3, W, 3, seed + 7);
  R(g, 0, SILL - 3, W, 1, STONE[2]);
  const posts = bays(w, seed);
  const doorAt = Math.floor(hash(seed, 1, 6) * (posts.length - 1));
  for (let p = 0; p + 1 < posts.length; p++) {
    const x0 = (posts[p] ?? 0) * TILE;
    const x1 = (posts[p + 1] ?? w) * TILE;
    const room = x1 - x0;
    const holds: Holds =
      w === 1
        ? "window"
        : w <= 3
          ? w === 3
            ? "door"
            : "window"
          : p === doorAt
            ? "door"
            : (HOLDS[Math.floor(hash(seed, p, 7) * HOLDS.length)] ?? "window");
    const at = x0 + 4 + Math.floor(hash(seed, p, 8) * Math.max(1, room - 16));
    if (holds === "door") door(g, at);
    else if (holds === "louvre") louvre(g, at, lit);
    else if (holds === "board") board(g, at, seed + p);
    else {
      window(g, at, ROOF + 2, lit);
      if (holds === "pair" && room >= 32) window(g, at + 10, ROOF + 2, lit);
    }
  }
  for (let x = 0; x < w; x++) if (!o.open[x]) chute(g, x * TILE + 8);
  for (const p of posts) {
    const x = Math.min(W - 2, Math.max(0, p * TILE - 1));
    R(g, x, ROOF, 2, WALL, BARK[0]);
    R(g, x, ROOF, 1, WALL, BARK[1]);
  }
  shaded(g, 0, ROOF, W, 1, 0.5);
  shaded(g, 0, ROOF + 1, W, 1, 0.25);
  for (let x = 0; x < w; x++) {
    if (!o.open[x]) continue;
    const x0 = x * TILE + 2;
    g.clearRect(x0, ROOF + 2, TILE - 4, SILL - ROOF - 2);
    R(g, x0 - 1, ROOF + 1, 1, SILL - ROOF - 1, INK);
    R(g, x0, ROOF + 1, 1, SILL - ROOF - 1, BARK[0]);
    R(g, x0 + TILE - 4, ROOF + 1, 1, SILL - ROOF - 1, BARK[0]);
    R(g, x0 + TILE - 3, ROOF + 1, 1, SILL - ROOF - 1, INK);
    R(g, x0 - 1, ROOF + 1, TILE - 2, 1, BARK[0]);
  }

  roof(g, W, tiles, seed);
  const vents = 1 + Math.floor(w / 7);
  for (let k = 0; k < vents && w >= 2; k++) {
    const at = Math.floor(((k + 0.25 + hash(seed, k, 13) * 0.5) * w) / vents);
    vent(g, at * TILE + 4 + Math.floor(hash(seed, k, 14) * 8), tiles, lit);
  }
  ironClad(g, o.grade);
  return c;
}

function lantern(g: Ctx, x: number, y: number, lit: boolean): void {
  R(g, x, y, 4, 1, INK);
  R(g, x, y + 1, 1, 2, INK);
  R(g, x - 2, y + 3, 5, 6, INK);
  R(g, x - 1, y + 4, 3, 4, lit ? GOLD[2] : SKY[1]);
  R(g, x - 1, y + 4, 3, 1, lit ? GOLD[3] : SKY[2]);
}

function frame(o: HallOf): HTMLCanvasElement {
  const { w, h, lit } = o;
  const W = w * TILE;
  const { c, g } = makeCanvas(W + SIDE * 2, h * TILE + RISE);
  g.translate(SIDE, 0);
  const front = RISE + h * TILE - RAISE;
  const plate = front - WALL;
  for (const x of [-1, W - 2]) {
    if (w > 1) {
      R(g, x, ROOF, 3, plate - ROOF, INK);
      R(g, x + 1, ROOF, 1, plate - ROOF, BARK[2]);
    }
    R(g, x, plate, 3, front + RAISE - plate, INK);
    R(g, x + 1, plate + 1, 1, front + RAISE - plate - 2, BARK[3]);
    R(g, x + 1, plate, 1, 1, BARK[4]);
  }
  lantern(g, -4, plate + 1, lit);
  ironClad(g, o.grade);
  return c;
}

const halls = new WeakMap<KindPage, Map<string, Hall>>();

export function joinedHall(page: KindPage, o: HallOf): Hall {
  let known = halls.get(page);
  if (!known) halls.set(page, (known = new Map()));
  const key = `${o.w}x${o.h}:${o.seed}:${o.grade}:${o.lit ? 1 : 0}:${o.open.join("")}`;
  const had = known.get(key);
  if (had) return had;
  if (known.size > 96) known.clear();
  const hall = { back: back(page, o), front: frame(o) };
  known.set(key, hall);
  return hall;
}
