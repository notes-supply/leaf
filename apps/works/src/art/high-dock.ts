/** The materials on the pad and the pieces above it share the same little drawings.
 * Count finished flights, so the two loads in a stage can arrive in either order. */
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";

import { ROWS } from "./items.ts";
import { HULL, IRON, LILAC, PAL, STEEL, TEAL } from "./pal.ts";

export const DOCK_W = 148;
export const DOCK_H = 80;
type Rect = (x: number, y: number, w: number, h: number, colour: string) => void;

const [dark, edge] = HULL;
const [, mid, plate, light] = STEEL;
const [amber] = GOLD;

/** One component from the Works, turned towards the hub on the right wing. */
function fit(r: Rect, rows: readonly string[], x: number, y: number, flip = false): void {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const col = PAL[row.charAt(i)];
      if (col) r(x + (flip ? row.length - 1 - i : i), y + j, 1, 1, col);
    }
  });
}

function horizon(r: Rect): void {
  r(0, 0, DOCK_W, DOCK_H, INK);
  for (let x = 0; x < DOCK_W; x++) {
    const y = 69 + Math.round((x - 40) ** 2 / 650);
    r(x, y, 1, 1, LILAC[3]);
    r(x, y + 1, 1, 2, LILAC[2]);
    r(x, y + 3, 1, 16, LILAC[1]);
    for (let i = 0; i < 2; i++)
      if (Math.sin(x * 0.13 + i * 5) + Math.cos(x * 0.041 + i * 8) > 0.12)
        r(x, y + 5 + i * 6 + Math.round(Math.sin(x * 0.12 + i)), 1, 1 + i, LILAC[2]);
  }
}

/** From the middle out, an I-beam at each joint and two braced spans in between. */
function keel(r: Rect, n: number): void {
  for (const x of [48, 74, 22, 100].slice(0, n)) {
    r(x, 33, 26, 11, IRON[1]);
    r(x, 33, 26, 1, light);
    r(x, 34, 26, 1, mid);
    r(x, 42, 26, 2, mid);
    for (let i = 0; i < 20; i++) r(x + 3 + i, 35 + Math.abs(5 - (i % 10)), 1, 2, i < 10 ? edge : mid);
    for (const dx of [-3, 23]) {
      r(x + dx, 32, 7, 13, dark);
      fit(r, ROWS.girder, x + dx, 35);
      r(x + dx + 2, 33, 3, 1, amber);
      r(x + dx + 2, 43, 3, 1, plate);
    }
  }
}

/** Each wing carries three telegraph keys, one run of lamps between each pair of posts. */
function telegraph(r: Rect, i: number): void {
  const right = i % 2 !== 0;
  const dir = right ? 1 : -1;
  const x = (right ? 109 : 38) + dir * 13 * Math.floor(i / 2);
  const y = 17 + Math.floor(i / 2) * 3;
  r(x - 1, y + 3, 3, 25 - (y - 17), edge);
  r(x, y + 3, 1, 23 - (y - 17), plate);
  r(x - 4, y + 5, 9, 2, mid);
  fit(r, ROWS.telegraph, x - 3, y, right);
  for (let dx = 0; dx < 13; dx++) {
    const drop = Math.round(3 * Math.sin((dx * Math.PI) / 13) - (dx * 3) / 13);
    const at = x - dx * dir;
    r(at, y + 8 + drop, 1, 1, mid);
    if (dx === 3 || dx === 7 || dx === 11) {
      r(at, y + 9 + drop, 1, 2, amber);
      r(at, y + 10 + drop, 1, 1, PAL.w ?? light);
    }
  }
  r(x - 3, 34, 7, 7, edge);
  r(Math.min(x, x - 13 * dir), 37, 13, 3, mid);
  fit(r, ROWS.steelhull, x - 4, 35);
}

/** Dish on a mast of two lattices. */
function dish(r: Rect, i: number): void {
  const right = i % 2 !== 0;
  dockDish(r, right ? 91 : 50, i < 2 ? 20 : 44, right, i < 2);
}

export function dockDish(r: Rect, x: number, y: number, right: boolean, top: boolean): void {
  fit(r, ROWS.lattice, x + 1, y);
  fit(r, ROWS.lattice, x + 1, y + 5);
  r(x, y + 11, 9, 2, mid);
  r(x + 3, y - 5, 3, 6, edge);
  const at = top ? y - 10 : y + 11;
  for (let j = 0; j < 11; j++) {
    const a = right ? x + j - 1 : x + 9 - j;
    const b = at + (top ? 7 - Math.round((j * j) / 14) : Math.round((j * j) / 14));
    r(a, b + 1, 1, 3, mid);
    r(a, b, 1, 2, PAL.c ?? light);
  }
  r(x + 4, at + (top ? 1 : -2), 1, 5, plate);
  r(x + 3, at + (top ? 1 : -3), 3, 2, amber);
}

function hub(r: Rect, lit: boolean): void {
  r(68, 24, 12, 27, edge);
  r(70, 23, 8, 30, mid);
  r(69, 25, 10, 25, light);
  r(69, 47, 10, 4, mid);
  r(69, 29, 10, 2, edge);
  r(67, 32, 14, 12, mid);
  r(66, 34, 16, 8, plate);
  r(67, 33, 14, 2, light);
  r(68, 36, 12, 4, dark);
  for (let i = 0; i < 3; i++) r(69 + i * 4, 37, 2, 2, lit ? TEAL : mid);
  r(69, 43, 10, 2, amber);
  r(71, 51, 6, 2, edge);
}

/** The loading apron, tarmac over varnished sleepers. */
function apron(r: Rect, i: number): void {
  const x = i % 2 === 0 ? 59 - 11 * (i >> 1) : 78 + 11 * (i >> 1);
  r(x, 42, 11, 6, edge);
  r(x, 42, 11, 1, plate);
  fit(r, ROWS.sleeper, x + 1, 44);
  r(x + 1, 44, 7, 1, amber);
  fit(r, ROWS.tarmac, x + 3, 40);
}

/** Winches, crane mast, boom, block and tackle, then the hatch. */
function berth(r: Rect, n: number): void {
  for (const x of [37, 101, 25, 113].slice(0, n)) {
    r(x, 46, 10, 12, edge);
    r(x + 1, 47, 8, 10, dark);
    r(x + 1, 57, 8, 1, mid);
    fit(r, ROWS.turbine, x + 1, 49);
  }
  if (n <= 4) return;
  const h = Math.min(n - 4, 3) * 6;
  r(70, 24 - h, 8, h, mid);
  r(71, 24 - h, 2, h, amber);
  r(75, 24 - h, 2, h, light);
  r(68, 23 - h, 12, 4, edge);
  r(70, 23 - h, 8, 2, plate);
  if (n >= 8) {
    const len = (Math.min(n, 10) - 7) * 17;
    r(61, 3, 17 + len, 5, amber);
    r(62, 3, 15 + len, 1, GOLD[1]);
    r(61, 6, 17 + len, 1, IRON[2]);
    r(60, 2, 8, 8, mid);
    fit(r, ROWS.turbine, 60, 2);
    for (let i = 0; i < len; i++) r(76 + i, 5 + Math.round(i / 14), 1, 1, edge);
    r(75 + len, 3, 4, 6, edge);
    r(76 + len, 3, 2, 4, plate);
  }
  if (n >= 11) {
    r(127, 8, 1, 12, plate);
    r(130, 8, 1, 12, plate);
    r(126, 20, 6, 3, amber);
    r(128, 23, 2, 2, light);
    r(127, 25, 3, 1, light);
  }
  if (n === 12) {
    r(69, 51, 10, 10, mid);
    r(67, 54, 14, 8, edge);
    r(68, 54, 12, 6, plate);
    r(70, 55, 8, 6, dark);
    r(71, 56, 6, 2, TEAL);
    for (let i = 0; i < 4; i++) r(67 + 4 * i, 60, 2, 2, amber);
  }
}

export function draw(r: Rect, plain: number, wire: number, dishes: number, road: number, heavy: number): void {
  horizon(r);
  keel(r, plain);
  for (let i = 0; i < wire; i++) telegraph(r, i);
  for (let i = 0; i < dishes; i++) dish(r, i);
  for (let i = 0; i < road; i++) apron(r, i);
  if (plain) hub(r, wire > 0);
  berth(r, heavy);
}
