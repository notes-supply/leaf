import { BARK, GOLD, INK, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { hash, makeCanvas, type Ctx } from "@sequoia-leaf/kit/util.ts";

import type { KindPage } from "../kinds/kind.ts";
import { TILE } from "./belts.ts";
import { ironClad, stones } from "./machines.ts";

export const RAISE = 3;
const WALL = 12;
const EAVE = 5;
export const RISE = RAISE + WALL + EAVE;

export interface Hall {
  readonly back: HTMLCanvasElement;
  readonly front: HTMLCanvasElement;
}

const halls = new WeakMap<KindPage, Map<number, Hall>>();

function vent(g: Ctx, x: number, roof: string, shade: string, lit: boolean): void {
  R(g, x - 4, 0, 9, 4, INK);
  R(g, x - 3, 0, 7, 1, roof);
  R(g, x - 3, 1, 7, 2, shade);
  for (const dx of [-2, 0, 2]) R(g, x + dx, 1, 1, 2, lit ? GOLD[1] : INK);
}

function window(g: Ctx, x: number, y: number, lit: boolean): void {
  R(g, x - 1, y - 1, 7, 7, BARK[0]);
  R(g, x, y, 5, 5, lit ? GOLD[1] : SKY[1]);
  R(g, x, y, 5, 1, lit ? GOLD[2] : SKY[2]);
  R(g, x + 2, y, 1, 5, BARK[0]);
  R(g, x - 1, y + 5, 7, 1, STONE[2]);
}

function door(g: Ctx, x: number, top: number, foot: number): void {
  R(g, x - 1, top - 1, 8, foot - top + 1, BARK[0]);
  R(g, x, top, 6, foot - top, BARK[2]);
  R(g, x + 3, top, 1, foot - top, BARK[1]);
  R(g, x, top, 6, 1, BARK[3]);
  R(g, x + 4, top + 4, 1, 1, GOLD[1]);
}

function chute(g: Ctx, x: number, foot: number): void {
  R(g, x - 4, foot - 4, 8, 4, INK);
  R(g, x - 3, foot - 3, 6, 3, BARK[0]);
  R(g, x - 4, foot - 5, 8, 1, STONE[3]);
}

function bays(w: number): number[] {
  const span = w <= 3 ? w : w % 3 === 0 ? 3 : 2;
  const at: number[] = [];
  for (let x = 0; x <= w; x += span) at.push(x);
  if (at.at(-1) !== w) at.push(w);
  return at;
}

export function joinedHall(page: KindPage, w: number, h: number, grade: number, lit: boolean): Hall {
  let known = halls.get(page);
  if (!known) halls.set(page, (known = new Map()));
  const key = ((w * 4096 + h) * 4 + grade) * 2 + (lit ? 1 : 0);
  const had = known.get(key);
  if (had) return had;
  const W = w * TILE;
  const { c, g } = makeCanvas(W + 2, h * TILE + RISE);
  const [roof, shade] = page.map ?? [STONE[2], STONE[0]];
  const trim = page.dot ?? GOLD[1];
  const back = EAVE + WALL;
  const front = RISE + h * TILE - RAISE;

  R(g, 1, back, W, front - back, BARK[1]);
  R(g, 1, back, W, 1, BARK[0]);
  R(g, 1, back, 1, front - back, BARK[3]);
  R(g, W, back, 1, front - back, BARK[0]);
  stones(g, 1, front, W, RAISE, w * 31 + h);
  R(g, 1, front, W, 1, STONE[3]);
  R(g, 0, back, 1, front - back + RAISE, INK);
  R(g, W + 1, back, 1, front - back + RAISE, INK);
  R(g, 1, front + RAISE - 1, W, 1, INK);

  R(g, 1, EAVE, W, WALL, BARK[2]);
  R(g, 1, EAVE, W, 2, BARK[3]);
  stones(g, 1, back - 4, W, 4, w * 7 + h * 3);
  R(g, 1, back - 4, W, 1, STONE[2]);
  const posts = bays(w);
  for (let p = 0; p + 1 < posts.length; p++) {
    const x0 = 1 + (posts[p] ?? 0) * TILE;
    const x1 = 1 + (posts[p + 1] ?? w) * TILE;
    const mid = (x0 + x1) >> 1;
    if (p === 0 && w >= 3) door(g, x0 + 5, EAVE + 3, back);
    else window(g, mid - 2, EAVE + 3, lit);
  }
  for (let x = 0; x < w; x++) chute(g, 1 + x * TILE + 8, back);
  for (const p of posts) {
    const x = Math.min(W - 1, Math.max(1, 1 + p * TILE - 1));
    R(g, x, EAVE, 2, WALL, BARK[0]);
    R(g, x, EAVE, 1, WALL, BARK[1]);
  }

  R(g, 0, 0, W + 2, EAVE, INK);
  R(g, 1, 1, W, EAVE - 2, roof);
  R(g, 1, EAVE - 2, W, 1, shade);
  R(g, 0, EAVE - 1, W + 2, 1, trim);
  for (let x = 1; x < W; x += 3 + Math.floor(hash(x, w, h) * 4)) R(g, x, 1, 1, 1, shade);
  const vents = w >= 8 ? [Math.round(w * 0.3), Math.round(w * 0.75)] : w >= 2 ? [Math.round(w * 0.62)] : [];
  for (const v of vents) vent(g, 1 + Math.min(w - 1, v) * TILE + 8, roof, shade, lit);

  ironClad(g, grade);
  const hall = { back: c, front: frame(W, h, grade, lit) };
  known.set(key, hall);
  return hall;
}

function lantern(g: Ctx, x: number, y: number, lit: boolean): void {
  R(g, x, y, 1, 2, INK);
  R(g, x - 2, y + 2, 5, 6, INK);
  R(g, x - 1, y + 3, 3, 4, lit ? GOLD[2] : SKY[1]);
  R(g, x - 1, y + 3, 3, 1, lit ? GOLD[3] : SKY[2]);
}

function frame(W: number, h: number, grade: number, lit: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(W + 2, h * TILE + RISE);
  const front = RISE + h * TILE - RAISE;
  const plate = front - WALL;
  for (const x of [0, W - 1]) {
    R(g, x, EAVE, 3, front + RAISE - EAVE, INK);
    R(g, x + 1, EAVE, 1, plate - EAVE, BARK[2]);
    R(g, x + 1, plate, 1, front + RAISE - plate - 1, BARK[3]);
    R(g, x, plate, 3, 2, INK);
    R(g, x + 1, plate, 1, 1, BARK[4]);
  }
  lantern(g, 5, plate + 1, lit);
  R(g, 2, plate + 1, 3, 1, INK);
  ironClad(g, grade);
  return c;
}
