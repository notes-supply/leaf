import type { RackItem } from "@sequoia-leaf/raid";

import { HELD_BOX, heldPic } from "./art/icons.ts";
import { gpuPic } from "./gpu.ts";

export interface HeldAt {
  item: RackItem;
  x: number;
  y: number;
  w: number;
  h: number;
}

const STEP = HELD_BOX - 1;
const MOST = 3;

export const heldWide = (n: number): number => (n > 0 ? STEP * Math.min(n, MOST) + 1 : 0);

export function heldFrom(items: readonly RackItem[], left: number, top: number): HeldAt[] {
  const x = Math.round(left);
  const y = Math.round(top);
  return items.slice(0, MOST).map((item, i) => ({ item, x: x + i * STEP, y, w: HELD_BOX, h: HELD_BOX }));
}

export const heldRow = (items: readonly RackItem[], x: number, top: number): HeldAt[] =>
  heldFrom(items, Math.round(x - heldWide(items.length) / 2), top);

export function drawHeld(g: CanvasRenderingContext2D, row: readonly HeldAt[], ox: number, oy: number): void {
  for (const at of row) g.drawImage(gpuPic(heldPic(at.item)), ox + at.x, oy + at.y);
}

export function heldAt(row: readonly HeldAt[], x: number, y: number): HeldAt | null {
  for (let i = row.length - 1; i >= 0; i--) {
    const at = row[i];
    if (at && x >= at.x && x < at.x + at.w && y >= at.y && y < at.y + at.h) return at;
  }
  return null;
}

export const heldTop = (y: number, fighting: boolean): number => y + (fighting ? 8 : 2);
