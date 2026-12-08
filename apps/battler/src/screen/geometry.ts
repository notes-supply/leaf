import { COLS, HOME_ROWS, ROWS, SEATS } from "@sequoia-leaf/raid/hex.ts";

export const HEX_W = 20;
export const HEX_H = 20;
export const SLOPE = 5;
export const ROW = HEX_H - SLOPE;
export const BOARD_W = COLS * HEX_W + HEX_W / 2;
export const BOARD_H = (ROWS - 1) * ROW + HEX_H;
export const GAP = 10;

export const BENCH_SLOTS = 9;
export const SLOT_W = 20;
export const BENCH_W = BENCH_SLOTS * SLOT_W;
export const BENCH_H = 22;
export const BENCH_X = Math.round((BOARD_W - BENCH_W) / 2);
export const BENCH_Y = BOARD_H + 9;

export interface Pt {
  x: number;
  y: number;
}

export function cellXY(cell: number, gap = 0): Pt {
  const row = Math.floor(cell / COLS);
  const col = cell % COLS;
  return {
    x: col * HEX_W + (row % 2 === 1 ? HEX_W / 2 : 0) + HEX_W / 2,
    y: row * ROW + HEX_H / 2 - (row < HOME_ROWS ? gap : 0),
  };
}
export const seatXY = (seat: number): Pt => cellXY(seat + SEATS);
export const slotXY = (slot: number): Pt => ({
  x: BENCH_X + slot * SLOT_W + SLOT_W / 2,
  y: BENCH_Y + BENCH_H - 8,
});

export function inHex(c: Pt, x: number, y: number): boolean {
  const dx = Math.abs(x - c.x);
  const dy = Math.abs(y - c.y);
  return dx <= HEX_W / 2 && dy <= HEX_H / 2 - (dx * SLOPE) / (HEX_W / 2);
}

export function cellAtPoint(x: number, y: number, gap = 0): number {
  for (let cell = 0; cell < COLS * ROWS; cell++) {
    if (inHex(cellXY(cell, gap), x, y)) return cell;
  }
  return -1;
}
export function seatAtPoint(x: number, y: number): number {
  const cell = cellAtPoint(x, y);
  return cell >= SEATS ? cell - SEATS : -1;
}
export function slotAtPoint(x: number, y: number): number {
  if (y < BENCH_Y - 6 || y >= BENCH_Y + BENCH_H + 2) return -1;
  const slot = Math.floor((x - BENCH_X) / SLOT_W);
  return slot >= 0 && slot < BENCH_SLOTS ? slot : -1;
}

export const HEX_CORNERS: readonly (readonly [number, number])[] = [
  [0, -HEX_H / 2],
  [HEX_W / 2, -HEX_H / 2 + SLOPE],
  [HEX_W / 2, HEX_H / 2 - SLOPE],
  [0, HEX_H / 2],
  [-HEX_W / 2, HEX_H / 2 - SLOPE],
  [-HEX_W / 2, -HEX_H / 2 + SLOPE],
];
