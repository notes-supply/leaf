import { frontOf } from "@sequoia-leaf/core/places.ts";
import { signOffset } from "@sequoia-leaf/country/city/green.ts";
/** A street acquires layers. Some neighbours keep their cottages, some put steam heat under a
 * brick shell, others build out in steel and glass. The door and the stairs never move. */
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import { type Building, shop } from "@sequoia-leaf/world/city";

import { arch, planks, stones } from "../art/machines.ts";
import { CLAY, HULL, IRON, spr, type Sprite, STEEL, TEAL } from "../art/pal.ts";
import { displayAt, thresholdDoor, wares } from "./shopfront.ts";
import { hanging } from "./signs.ts";
import { dial, line, planter, roofOf } from "./woodwork.ts";

export type Age = 0 | 1 | 2 | 3;
export function ageOf(l: Building, stage: number): Age {
  const kit = frontOf(l.use);
  if (!stage || kit.detached) return 0;
  if (kit.ages) return kit.ages[stage] ?? 0;
  const retained = (l.ward * 11 + l.look * 5) % 9;
  if (retained === 0 && !l.stage) return 0;
  if (stage === 1) return retained > 4 || kit.industrial ? 1 : 0;
  if (retained === 1 || retained === 2) return 1;
  if (stage === 2 || retained === 3) return 2;
  return 3;
}

function glass(g: Ctx, x: number, y: number, w: number, h: number, lit: boolean, age: Age) {
  R(g, x - 1, y - 1, w + 2, h + 2, INK);
  R(g, x, y, w, h, lit ? GOLD[0] : HULL[1]);
  R(g, x + 1, y + 1, w - 2, h - 3, lit ? GOLD[1] : age === 3 ? "#48727e" : STEEL[1]);
  R(g, x + 1, y + 2, w - 2, Math.floor(h * 0.41), lit ? GOLD[2] : age === 3 ? "#759496" : STEEL[2]);
  for (let dx = 2; dx < w - 3; dx += 12) {
    for (let i = 1; i < h - 1; i++) {
      const u = dx + Math.floor((h - i) * 0.46);
      if (u + 2 < w - 1) R(g, x + u, y + i, 2, 1, "#fff5cf38");
    }
    if (dx > 2) R(g, x + dx - 2, y, 1, h, IRON[1]);
  }
  if (age < 3) R(g, x, y + Math.floor(h / 3), w, 1, IRON[2]);
}

function cornice(g: Ctx, x: number, y: number, w: number, age: Age) {
  R(g, x, y, w, 5, IRON[1]);
  R(g, x + 1, y, w - 2, 2, age === 1 ? BARK[4] : age === 2 ? PAPER[0] : HULL[2]);
  R(g, x + 2, y, w - 4, 1, age === 1 ? PAPER[0] : age === 2 ? PAPER[1] : HULL[3]);
}
function facade(g: Ctx, x: number, y: number, w: number, h: number, age: Age, seed: number) {
  const rand = rng(seed);
  if (age === 1) {
    R(g, x, y, w, h, BARK[1]);
    for (let j = 0; j < h; j += 4)
      for (let u = j % 8 === 0 ? -4 : 0; u < w; u += 9) {
        const left = Math.max(0, u);
        R(g, x + left, y + j, Math.min(w, u + 8) - left, Math.min(3, h - j), rand() < 0.45 ? "#924d39" : "#874635");
      }
  } else {
    R(g, x, y, w, h, age === 2 ? "#aa8660" : HULL[2]);
    for (let u = 0; u < w; u += 9) {
      R(g, x + u, y, Math.min(w - u, 8), h, age === 2 ? "#c5a67d" : HULL[3]);
      R(g, x + u, y, 1, h, age === 2 ? PAPER[1] : HULL[4]);
    }
    R(g, x, y, w, 4, "#2117333f");
    R(g, x + w - 5, y, 5, h, "#21173340");
  }
}

export function laterFront(l: Building, age: Age): Sprite {
  const open = shop(l),
    w = l.w * 16,
    mid = w / 2;
  const floors = l.floors;
  const storey = open ? 31 : 24;
  const base = open ? 42 : 30;
  const top = age === 3 ? 52 : age === 2 ? 35 : 28;
  const h = top + base + (floors - 1) * storey;
  const { c, g } = makeCanvas(w + 28, h + 6);
  g.translate(14, 0);
  const accent = roofOf(l);
  facade(g, 3, h - base, w - 6, base - 3, age, l.look);
  stones(g, 2, h - 6, w - 4, 6, l.look + 3);
  const span = mid - (open ? 24 : 16);
  for (const x of [7, w - span - 7]) {
    glass(g, x, h - base + 8, span, base - 16, true, age);
    R(g, x - 2, h - 9, span + 4, 2, IRON[0]);
    R(g, x - 2, h - 9, span + 4, 1, GOLD[0]);
  }
  if (open) {
    if (age === 1) arch(g, mid - 15, h - 33, 30, 33, STONE[0]);
    R(g, mid - 12, h - 30, 24, 30, INK);
    for (const x of [mid - 16, mid + 11]) {
      R(g, x, h - 32, 5, 32, IRON[2]);
      R(g, x + 1, h - 25, 3, 14, age === 3 ? TEAL : GOLD[1]);
      R(g, x + 2, h - 25, 1, 14, CREAM);
    }
    R(g, mid - 10, h - 3, 20, 3, GOLD[0]);
    R(g, mid - 16, h, 32, 3, STONE[1]);
    R(g, mid - 16, h, 32, 1, STONE[3]);
  } else {
    R(g, mid - 7, h - 22, 14, 22, IRON[1]);
    planks(g, mid - 5, h - 20, 10, 20, l.look);
    R(g, mid + 2, h - 11, 1, 3, GOLD[2]);
  }
  cornice(g, 0, h - base, w, age);
  let edge = 3;
  for (let i = 1; i < floors; i++) {
    const y = h - base - i * storey;
    if (age === 3 || (age === 2 && i === floors - 1)) edge += Math.floor(w * (i === 1 ? 0.05 : 0.065));
    const width = w - 2 * edge;
    facade(g, edge, y, width, storey, age, l.look + i);
    const count = Math.max(1, Math.floor(width / (age === 3 ? 45 : 24)));
    const part = Math.floor((width - 6) / count);
    for (let j = 0; j < count; j++) {
      const x = edge + 5 + j * part;
      glass(g, x, y + 9, part - 6, storey - 13, (j * 7 + l.look + i) % 4 === 0, age);
      if (age === 1) R(g, x - 2, y + 7, part - 2, 2, PAPER[0]);
    }
    cornice(g, edge - 3, y, width + 6, age);
    if (age === 3) {
      const size = Math.round(width * 0.37);
      planter(g, i % 2 ? edge + 5 : w - edge - size - 5, y + storey - 3, size);
      R(g, edge + 4, y + 3, width - 8, 1, TEAL);
    }
  }
  if (open) {
    R(g, mid - 24, h - 37, 48, 6, accent[0]);
    R(g, mid - 23, h - 36, 46, 3, age === 3 ? TEAL : accent[2]);
    R(g, mid - 22, h - 35, 44, 1, age === 3 ? HULL[4] : GOLD[0]);
    if (frontOf(l.use).canopy === "awning") {
      for (let j = 0; j < 7; j++) {
        const x = mid + 19 + j * 6;
        R(g, x, h - 38, 6, 12, j % 2 ? PAPER[1] : GREEN[1]);
        R(g, x, h - 28, 6, 3, j % 2 ? PAPER[0] : GREEN[0]);
      }
    }
    if (frontOf(l.use).dome === "vents") {
      // The service window still faces the green. Stools fit under the counter when the shutters come down.
      const end = mid - 19;
      R(g, 8, h - 31, end - 9, 24, IRON[1]);
      R(g, 10, h - 30, end - 13, 15, GOLD[0]);
      for (let j = 0; j < 3; j++) {
        const x = 13 + j * 10;
        R(g, x, h - 29, 2, 6, IRON[0]);
        R(g, x - 2, h - 23, 6, 2, CLAY[1]);
        R(g, x - 1, h - 21, 4, 2, CREAM);
        R(g, x, h - 11, 2, 10, IRON[2]);
        R(g, x - 3, h - 11, 8, 2, CLAY[1]);
      }
      R(g, 5, h - 16, end - 4, 4, HULL[1]);
      R(g, 5, h - 16, end - 4, 1, HULL[3]);
    }
    const x = displayAt(l);
    wares(g, l, x, h - 10);
    g.drawImage(thresholdDoor(0, age).c, mid - 20, h - 22);
    hanging(g, signOffset(l), h - 34, l.use);
  }
  if (age === 1) {
    for (const x of [edge + 7, edge + 16]) {
      stones(g, x, top - 18, 7, 18, l.look);
      R(g, x - 1, top - 19, 9, 3, IRON[3]);
    }
    R(g, w - edge - 19, top - 8, 15, 8, IRON[1]);
    R(g, w - edge - 18, top - 7, 13, 2, STEEL[3]);
  } else if (age === 2) {
    R(g, mid - 16, top - 14, 32, 14, accent[1]);
    cornice(g, mid - 17, top - 16, 34, 2);
    for (const dx of [-10, -5, 0, 5, 10]) R(g, mid + dx - 1, top - 11, 3, 8, GOLD[1]);
    for (const x of [edge + 3, w - edge - 6]) {
      R(g, x, top - 4, 3, h - base - top, IRON[1]);
      R(g, x + 1, top - 6, 1, h - base - top, GOLD[1]);
    }
  } else {
    const width = w - 2 * edge;
    const rise = frontOf(l.use).dome === "orchard" ? 29 : frontOf(l.use).dome === "vents" ? 7 : 14;
    const radius = Math.min(13, Math.floor(width / 3));
    for (let j = 0; j < rise; j++) {
      const cut = Math.round(radius * (1 - Math.sqrt(1 - (1 - j / rise) ** 2)));
      R(g, edge + cut, top - rise + j, width - 2 * cut, 1, j === 0 ? HULL[3] : j < 5 ? TEAL : "#456573");
      if (j > 2 && j < rise - 1) R(g, edge + cut + 2, top - rise + j, 2, 1, HULL[3]);
    }
    for (let i = edge + 9; i < w - edge - 8; i += 12) R(g, i, top - rise + 2, 2, rise - 2, HULL[2]);
    if (frontOf(l.use).dome === "orchard") {
      // A winter garden beneath the curved panes.
      for (let i = 0; i < 5; i++) {
        const x = mid - 29 + i * 14,
          y = top - 8 - (i % 3) * 3;
        R(g, x, y, 2, top - y, BARK[2]);
        ell(g, x, y - 2, 9, 7, GREEN[1]);
        ell(g, x - 2, y - 4, 7, 5, GREEN[2]);
        R(g, x - 1, y - 6, 2, 2, GOLD[1]);
      }
      for (let i = 0; i < rise; i++) {
        const radiusX = Math.round(Math.sqrt(1 - (1 - i / rise) ** 2) * (width / 2));
        for (const d of [-1, 1]) R(g, mid - 1 + Math.round(d * radiusX * 0.66), top - rise + i, 2, 1, HULL[3]);
      }
    } else if (frontOf(l.use).dome === "vents") {
      for (const x of [edge + 7, edge + 20]) {
        R(g, x, top - 29, 9, 24, HULL[1]);
        R(g, x + 1, top - 28, 3, 22, HULL[3]);
        for (let j = 0; j < 4; j++) R(g, x - 1, top - 28 + j * 5, 11, 2, IRON[1]);
        R(g, x - 1, top - 30, 11, 2, CLAY[2]);
      }
      ell(g, w - edge - 24, top - 8, 20, 13, CLAY[0]);
      ell(g, w - edge - 25, top - 10, 18, 11, CLAY[1]);
      for (let j = 0; j < 2; j++) R(g, w - edge - 34 + j * 9, top - 14, 4, 8, GOLD[1]);
      cornice(g, w - edge - 43, top - 4, 39, age);
    }
    if (width > 38) planter(g, mid - Math.floor(width / 4), top - 6, Math.floor(width / 2));
    if (frontOf(l.use).antenna) {
      R(g, mid - 1, top - 42, 2, 34, STEEL[3]);
      line(g, mid - 10, top - 31, mid + 9, top - 31, IRON[3], 2);
      R(g, mid - 2, top - 45, 4, 4, CLAY[2]);
    }
    R(g, edge, top - 2, width, 2, GREEN[1]);
  }
  if (frontOf(l.use).dial && !frontOf(l.use).tower) dial(g, mid, top);
  return spr(c, mid + 14, h);
}
