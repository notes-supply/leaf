/** Street elevations. The middle of the closed door and the gap in the room wall share one hinge. */
import { CREAM, GOLD, GREEN, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import { type Building, shop } from "@sequoia-leaf/world/city";

import { CLAY, IRON, type Sprite } from "../art/pal.ts";
import { PLACES } from "./neighbours.ts";
import { display, hanging } from "./signs.ts";
import { bar, boards, dial, lamp, line, planter, pool, type Ramp, roofOf, windowPane, WOOD } from "./woodwork.ts";

function chimney(g: Ctx, x: number, y: number, h: number): void {
  R(g, x - 1, y - 1, 14, h + 1, WOOD[0]);
  R(g, x, y, 12, h, WOOD[1]);
  for (let i = 0; i < h - 3; i += 4) {
    R(g, x, y + i, 11, 3, CLAY[0]);
    R(g, x, y + i, 7, 3, CLAY[1]);
    R(g, x + ((i / 4) % 2) * 4 + 2, y + i, 1, 3, WOOD[1]);
  }
  R(g, x - 3, y - 4, 18, 6, INK);
  R(g, x - 2, y - 3, 16, 3, CLAY[1]);
  R(g, x - 2, y - 3, 12, 1, CLAY[2]);
}
function gable(g: Ctx, x: number, y: number, r: number, roof: Ramp, clock: boolean, lit: boolean): void {
  const top = y - r;
  for (let j = 0; j <= r; j++) {
    R(g, x - j - 3, top + j, j * 2 + 8, 3, WOOD[2]);
    R(g, x - j, top + j + 2, j * 2 + 1, 3, PAPER[0]);
  }
  for (const side of [-1, 1]) {
    line(g, x - 2, top - 5, x + side * (r + 4) - 2, y - 2, INK, 5);
    line(g, x - 1, top - 4, x + side * (r + 4) - 1, y - 1, roof[side === 1 ? 1 : 3], 3);
    line(g, x, top - 5, x + side * (r + 4), y - 2, roof[2]);
  }
  if (r > 24) {
    for (let i = 5; i < r; i++) {
      R(g, x - i + 2, top + i, 2 * i - 3, 1, i % 4 ? WOOD[3] : WOOD[1]);
    }
    for (const d of [-1, 1]) {
      line(g, x + d * 6, y - 2, x + d * 17, y - 14, WOOD[1], 3);
      R(g, x + d * 16, y - 14, 2, 15, WOOD[1]);
    }
  }
  bar(g, x - 2, top + 2, 5, r);
  bar(g, x - r, y, r * 2 + 1, 5);
  if (clock) dial(g, x, y - 11);
  else windowPane(g, x - 7, y - 11, 14, 11, lit);
}
function awning(g: Ctx, x: number, y: number, w: number, c: Ramp): void {
  R(g, x - 1, y + 5, w + 2, 12, "#260e214f");
  for (let j = 0; j < 12; j++) {
    const cut = Math.floor((11 - j) / 3);
    R(g, x + cut - 1, y + j, w - 2 * cut + 2, 2, INK);
    for (let k = cut; k < w - cut; k++) {
      const i = Math.floor(k / 7);
      const bright = j < 3 || (j === 9 && k % 7);
      R(g, x + k, y + j, 1, 1, i % 2 ? (bright ? CREAM : PAPER[1]) : bright ? c[3] : c[2]);
    }
  }
  for (let i = 0; i < w; i += 7) {
    R(g, x + i, y + 12, Math.min(w - i, 7), 3, WOOD[0]);
    R(g, x + i + 1, y + 11, Math.min(w - i - 1, 5), 3, i % 2 ? PAPER[0] : c[1]);
  }
}
function sign(g: Ctx, x: number, y: number, text: string, colour: Ramp): void {
  const r = Math.ceil(widthOf(g, text) / 2) + 9;
  for (const [d, c] of [
    [0, INK],
    [1, WOOD[3]],
    [2, GOLD[0]],
    [3, colour[0]],
    [4, colour[1]],
  ] as const) {
    R(g, x - r + d, y + d, 2 * r - 2 * d, 16 - 2 * d, c);
    R(g, x - r + 3 + d, y - 2 + d, 2 * r - 2 * d - 6, 20 - 2 * d, c);
  }
  for (const s of [-1, 1]) R(g, x + s * (r - 5) - 1, y + 7, 2, 2, GOLD[2]);
  write(g, text, x, y + 3, { align: "center", colour: CREAM });
}
function doorway(g: Ctx, x: number, y: number, trade: boolean): void {
  const r = trade ? 13 : 9;
  for (let i = 0; i <= r; i++) {
    const dy = Math.round(0.65 * Math.sqrt(r * r - i * i));
    for (const s of [-1, 1]) {
      R(g, x + s * i, y - 27 - dy, 1, 27 + dy, WOOD[0]);
      R(g, x + s * i, y - 26 - dy, 1, 2, WOOD[4]);
    }
  }
  R(g, x - r + 1, y - 26, 2 * r - 1, 25, INK);
  R(g, x - r + 2, y - 24, 2 * r - 3, 23, WOOD[2]);
  for (let i = 4; i < 2 * r - 2; i += 4) R(g, x - r + i, y - 24, 1, 23, WOOD[1]);
  R(g, x - r + 3, y - 22, r * 2 - 5, 8, GOLD[1]);
  R(g, x - r + 3, y - 20, r * 2 - 5, 4, GOLD[2]);
  R(g, x - r + 3, y - 18, r * 2 - 5, 1, WOOD[1]);
  R(g, x, y - 24, 1, 23, INK);
  for (const s of [-1, 1]) {
    R(g, x + s * 3 - 1, y - 9, 2, 3, GOLD[1]);
    R(g, x + s * (r - 3) - 2, y - 4, 4, 2, IRON[0]);
  }
  R(g, x - r - 3, y - 1, r * 2 + 7, 4, WOOD[0]);
  R(g, x - r - 3, y - 1, r * 2 + 7, 2, PAPER[0]);
  R(g, x - r - 5, y + 3, r * 2 + 11, 3, WOOD[1]);
  R(g, x - r - 5, y + 3, r * 2 + 11, 1, PAPER[0]);
}
export function front(l: Building): Sprite {
  const traded = shop(l),
    roof = roofOf(l),
    rand = rng(101 + l.look * 331);
  const w = l.w * 16,
    mid = w / 2;
  const storey = traded ? 31 : 26;
  const wall = (traded ? 47 : 35) + (l.floors - 1) * storey;
  const h = wall + (traded ? 61 : 39);
  const { c, g } = makeCanvas(w + 48, h + 16);
  g.translate(24, 0);
  const top = h - wall;
  R(g, 3, h - 6, w + 3, 14, "#170b2433");
  R(g, -1, h - 6, w + 2, 10, "#170b244d");
  R(g, 0, top, w, wall, INK);
  R(g, 2, top, w - 4, wall - 2, WOOD[1]);
  // Raised plaster bays with dark oak kneebraces on the upper floors.
  const bays = Math.floor((w - 8) / 31);
  for (let floor = 1; floor < l.floors; floor++) {
    const y = top + (floor - 1) * storey;
    for (let i = 0; i < bays; i++) {
      const x = Math.round(2 + (i * (w - 4)) / bays),
        right = Math.round(2 + ((i + 1) * (w - 4)) / bays);
      R(g, x, y, right - x, storey, i % 3 ? PAPER[0] : "#b58a62");
      R(g, x, y, right - x, 5, "#5b2b3c70");
      bar(g, x - 2, y, 5, storey);
      line(g, x + 1, y + storey - 4, x + 12, y + storey - 15, WOOD[1], 2);
      line(g, right - 13, y + storey - 15, right - 3, y + storey - 4, WOOD[1], 2);
      const cx = Math.floor((x + right) / 2);
      windowPane(g, cx - 7, y + 6, 15, 14, rand() > 0.31);
      if (rand() > 0.55) planter(g, cx - 8, y + 21, 18);
    }
    bar(g, w - 5, y, 5, storey);
    bar(g, -2, y + storey - 4, w + 4, 6);
    R(g, 0, y + storey + 2, w, 4, "#240f2677");
  }
  const shopHeight = traded ? 44 : 32;
  boards(g, 3, h - shopHeight, w - 6, shopHeight - 5, 4);
  for (let x = 2; x < w - 2; x += 11) {
    R(g, x, h - 5, Math.min(w - 2 - x, 10), 4, IRON[3]);
    R(g, x, h - 5, Math.min(w - 2 - x, 10), 1, IRON[4]);
  }
  for (const x of [1, mid - 20, mid + 16, w - 6]) bar(g, x, h - shopHeight, 5, shopHeight - 3);
  for (const i of [0, 1]) {
    const x = i ? mid + 26 : 9,
      span = mid - 34;
    if (traded) {
      windowPane(g, x + 3, h - 30, span - 6, 21, true);
      awning(g, x - 1, h - 43, span + 2, roof);
      display(g, x + 4, h - 15, span - 8, l.use);
      if (i === 1) planter(g, x + 8, h - 8, span - 17);
      else {
        for (const p of [x + 4, x + span - 21]) planter(g, p, h - 7, 17);
        bar(g, x + 15, h - 8, span - 30, 4);
      }
      if (l.use === "kitchen" || l.use === "bakery") {
        for (let dx = 6; dx < span - 8; dx += 11) ell(g, x + dx + 2, h - 12, 5, 2, WOOD[3]);
      }
    } else {
      windowPane(g, x + Math.floor(span / 2) - 7, h - 22, 14, 13, rand() > 0.35);
    }
  }
  if (traded) {
    R(g, mid - 13, h + 3, 26, 10, WOOD[1]);
    R(g, mid - 12, h + 3, 24, 9, roof[2]);
    for (const d of [-1, 1]) R(g, mid + d * 10, h + 4, 1, 7, GOLD[0]);
    R(g, mid - 10, h + 10, 20, 1, GOLD[0]);
  }
  doorway(g, mid, h, traded);
  if (traded) {
    hanging(g, -6, h - 49, l.use, roof);
    sign(g, mid, h - 52, PLACES[l.use].name.toUpperCase(), roof);
    for (const dx of [-21, 21]) lamp(g, mid + dx, h - 22);
    pool(g, mid, h + 1, 29);
  }
  const high = traded ? 35 : 22;
  const slope = traded ? 15 : 10;
  chimney(g, Math.floor(w * 0.15), top - high - 13, high + 11);
  if (l.use === "mill" || l.use === "inn") chimney(g, w - 31, top - high - 9, high + 6);
  for (let j = 0; j < high; j++) {
    const cut = Math.floor(((high - j) * slope) / high);
    R(g, cut - 5, top - high + j, w - 2 * cut + 10, 5, INK);
  }
  shingles(g, -3, top - high + 1, w + 6, high + 1, (row) => Math.floor(((high - row) * slope) / high), roof, l.look);
  bar(g, -5, top + 1, w + 10, 5);
  R(g, slope - 4, top - high - 2, w - 2 * slope + 8, 4, roof[0]);
  R(g, slope - 4, top - high - 2, w - 2 * slope + 8, 1, roof[3]);
  R(g, 1, top + 6, w - 2, 3, "#1b0e2048");
  if (traded || l.use === "tower") {
    gable(g, mid, top + 6, traded ? 33 : 24, roof, l.use === "clock" || l.use === "tower", true);
    if (w > 160) for (const d of [-1, 1]) gable(g, mid + d * 65, top + 1, 18, roof, false, d === 1);
    if (l.use === "garden")
      for (let j = 0; j < 6; j++) ell(g, mid + 36 + j * 3, top + 3 + j, 6, 3, GREEN[j % 2 ? 1 : 2]);
  } else if (l.w >= 8) gable(g, Math.round(w * (l.look % 2 ? 0.31 : 0.68)), top + 4, 21, roof, false, rand() > 0.4);
  return { c, ax: mid + 24, ay: h };
}
