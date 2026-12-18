/** Pictures are cached per type, state and orientation. Only a few pixels
 * (a tail, a fish, a curl of steam) need painting again as time passes. */
import { type Decor, type Fitting, FITTINGS, footprint } from "@sequoia-leaf/core/interiors.ts";
import { CAT_BLINK, CAT_SIT, CAT_SLEEP, catColours } from "@sequoia-leaf/kit/cat.ts";
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, ell, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { CLAY, LILAC, TEAL } from "../art/pal.ts";
import { citrus, fern, roses, tank } from "./garden.ts";
import { bottles, lantern, longcase, moving, orrery, parade, screen, standard, telescope } from "./instruments.ts";
import { bed, bunks, cabinet, range, supper, worktop } from "./quarters.ts";
import { bookcase, carpet, chair, couch, desk, trolley } from "./wood.ts";

function lampstand(g: Ctx, on: boolean) {
  ell(g, 0, -2, 7, 3, INK);
  ell(g, 0, -3, 5, 2, BARK[2]);
  R(g, -1, -19, 3, 17, INK);
  R(g, 0, -18, 1, 16, GOLD[1]);
  R(g, -2, -25, 4, 5, INK);
  R(g, -1, -24, 2, 2, GOLD[1]);
  if (on) ell(g, 0, -15, 4, 4, CREAM);
  R(g, -4, -23, 8, 2, INK);
  for (let i = 0; i < 9; i++) {
    const w = 4 + (i >> 1);
    R(g, -w, -22 + i, w * 2, 2, INK);
    R(g, -w + 1, -22 + i, w * 2 - 2, 1, on ? GOLD[0] : BARK[2]);
    R(g, -w + 2, -22 + i, w - 1, 1, on ? GOLD[2] : BARK[3]);
  }
  R(g, -7, -15, 14, 1, on ? CREAM : BARK[3]);
}

function globe(g: Ctx) {
  ell(g, 0, -3, 7, 3, INK);
  ell(g, 0, -4, 5, 2, GOLD[0]);
  R(g, -1, -10, 3, 7, INK);
  R(g, -1, -9, 1, 5, GOLD[1]);
  for (const [r, c] of [
    [10, INK],
    [9, GOLD[0]],
    [8, INK],
    [7, WATER[1]],
    [6, WATER[2]],
  ] as const)
    ell(g, 0, -17, r, r, c);
  R(g, -7, -17, 14, 1, TEAL + "66");
  R(g, -5, -21, 2, 1, CREAM);
  R(g, -6, -20, 1, 2, WATER[3]);
}

function easel(g: Ctx, on: boolean) {
  for (const d of [-1, 1]) {
    for (let i = 0; i < 25; i++) {
      const x = d * Math.floor(i * 0.25);
      R(g, x - 1, -26 + i, 3, 3, INK);
      R(g, x, -26 + i, 1, 2, GOLD[0]);
    }
  }
  R(g, -8, -24, 16, 16, INK);
  R(g, -7, -23, 14, 14, PAPER[0]);
  R(g, -6, -22, 12, 12, CREAM);
  if (on) {
    R(g, -6, -22, 12, 8, CLAY[3]);
    ell(g, -2, -19, 2, 2, GOLD[2]);
    for (let x = -6; x < 6; x++) {
      const depth = Math.floor(5 + 2 * Math.cos(x * 0.85));
      R(g, x, -10 - depth, 1, depth, LILAC[2]);
      R(g, x, -11 - Math.floor(depth * 0.6), 1, 1 + Math.floor(depth * 0.6), STONE[0]);
    }
  }
  R(g, -9, -10, 18, 2, GOLD[0]);
}

function gramophone(g: Ctx, on: boolean) {
  R(g, -8, -11, 16, 11, INK);
  R(g, -7, -10, 14, 9, CLAY[0]);
  R(g, -7, -6, 14, 1, GOLD[0]);
  R(g, -2, -4, 4, 2, GOLD[1]);
  ell(g, 0, -9, 6, 3, INK);
  ell(g, 0, -9, 2, 1, on ? SKY[5] : SKY[4]);
  R(g, -6, -21, 3, 12, INK);
  R(g, -5, -19, 1, 10, GOLD[1]);
  for (let i = 0; i < 8; i++) {
    const rise = Math.floor(i * 0.7);
    R(g, -5 + i, -20 - rise, 2, 4 + rise * 2, INK);
    R(g, -5 + i, -19 - rise, 1, 2 + rise * 2, GOLD[0]);
  }
  ell(g, 4, -19, 5, 8, INK);
  ell(g, 4, -19, 4, 7, GOLD[1]);
  ell(g, 4, -19, 3, 5, CLAY[1]);
  ell(g, 3, -19, 2, 3, BARK[1]);
  R(g, 3, -25, 2, 1, CREAM);
}

function draw(g: Ctx, kind: Decor, side: boolean, on: boolean, w: number, h: number) {
  switch (kind) {
    case "bed":
      return bed(g, w, h, on);
    case "bunks":
      return bunks(g, w, h, on);
    case "locker":
      return cabinet(g, w, h, true, false);
    case "trunk":
      return cabinet(g, w, h, false, on);
    case "stove":
      return range(g, w, h, on);
    case "table":
    case "counter":
      return supper(g, w, h, on, kind === "counter");
    case "bench":
      return worktop(g, w, h, true);
    case "flasks":
      return bottles(g, w, h, on);
    case "scope":
      return telescope(g, side, on);
    case "orrery":
      return orrery(g);
    case "armour":
      return parade(g);
    case "standard":
      return standard(g);
    case "screen":
      return screen(g, w, h);
    case "clock":
      return longcase(g);
    case "lantern":
      return lantern(g, on);
    case "rug":
    case "runner":
      return carpet(g, w, h, kind === "runner");
    case "terminal": {
      desk(g, side, false);
      const x = side ? 0 : -5,
        y = side ? -32 : -20;
      R(g, x - 8, y - 7, 16, 13, INK);
      R(g, x - 7, y - 6, 14, 10, BARK[2]);
      R(g, x - 7, y - 6, 14, 1, BARK[3]);
      R(g, x - 6, y - 5, 12, 8, WATER[0]);
      R(g, x - 5, y - 4, 10, 6, WATER[1]);
      R(g, x - 4, y - 3, 6, 1, WATER[3]);
      R(g, x - 4, y - 1, 4, 1, WATER[2]);
      R(g, x - 6, y + 5, 12, 2, INK);
      R(g, x - 6, y + 7, 12, 4, BARK[1]);
      for (let i = 0; i < 5; i++) R(g, x - 5 + i * 2 + (i > 2 ? 1 : 0), y + 7, 1, 2, PAPER[1]);
      return;
    }
    case "desk":
      return desk(g, side, on);
    case "chair":
      return chair(g, side);
    case "sofa":
      return couch(g, side);
    case "lamp":
      return lampstand(g, on);
    case "bookcase":
      return bookcase(g, side);
    case "tea":
      return trolley(g, side, on);
    case "easel":
      return easel(g, on);
    case "globe":
      return globe(g);
    case "gramophone":
      return gramophone(g, on);
    case "fern":
      return fern(g);
    case "citrus":
      return citrus(g, on);
    case "roses":
      return roses(g, side, on);
    case "aquarium":
      return tank(g, side, on);
    case "cat": {
      ell(g, 0, -5, 9, 5, INK);
      ell(g, 0, -6, 8, 4, BARK[4]);
      ell(g, 0, -6, 7, 3, CLAY[0]);
      R(g, -4, -3, 7, 1, GOLD[1]);
    }
  }
}

const cache = new Map<string, HTMLCanvasElement>();

function sprite(piece: Fitting) {
  const { kind, turned, on } = piece;
  const key = kind + Number(turned) + Number(on);
  const known = cache.get(key);
  if (known) return known;
  const { w, h } = footprint(piece);
  const { c, g } = makeCanvas(w * TILE + 10, h * TILE + 22);
  g.translate(c.width / 2, c.height - 2);
  if (turned && w === h && kind !== "chair") g.scale(-1, 1);
  draw(g, kind, turned, on, w * TILE, h * TILE);
  cache.set(key, c);
  return c;
}

const cat = (rows: readonly string[]) => outlined(bitmap(rows, catColours(0)), INK);
const cats: Partial<Record<"sleeping" | "sitting" | "blink", HTMLCanvasElement>> = {};

function motion(g: Ctx, kind: Decor, side: boolean, on: boolean, t: number) {
  moving(g, kind, side, on, t);
  if (kind === "terminal" && t % 1.2 < 0.7) R(g, side ? 1 : -4, side ? -33 : -21, 2, 1, WATER[3]);
  if (kind === "cat") {
    const sleeping = (cats.sleeping ??= cat(CAT_SLEEP));
    const sitting = (cats.sitting ??= cat(CAT_SIT));
    const blink = (cats.blink ??= cat(CAT_BLINK));
    const pic = on ? (t % 3 < 0.18 ? blink : sitting) : sleeping;
    g.drawImage(pic, -(pic.width >> 1), -pic.height - 4);
  }
  if (kind === "globe") {
    for (let i = 0; i < 3; i++) {
      const x = (((on ? Math.floor(t * 8) : 0) + 4 * i) % 11) - 5;
      const y = -20 + 3 * i;
      ell(g, x, y, 2, 2, GREEN[4]);
      R(g, x - 1, y - 1, 2, 1, SKY[6]);
    }
  }
  if (kind === "aquarium") {
    for (let i = 0; i < 2; i++) {
      const a = t * (i === 0 ? 1.5 : 1) + i * 4;
      const x = Math.round(Math.cos(a) * (side ? 3 : 10)),
        y = (side ? -29 : -16) + i * (side ? 12 : 5);
      const colour = i === 0 ? GOLD[0] : WATER[3];
      R(g, x - 2, y, 4, 3, colour);
      R(g, x + (Math.sin(a) > 0 ? 2 : -4), y, 2, 3, colour);
      R(g, x + (Math.sin(a) > 0 ? -2 : 1), y + 1, 1, 1, INK);
      R(g, x, y - (Math.floor(t * 6) % 5), 1, 1, WATER[3]);
    }
  }
  if (!on) return;
  if (kind === "tea" || kind === "stove") {
    for (let i = 0; i < 3; i++) {
      const age = Math.floor((t * 8 + i * 4) % 12);
      const x = (kind === "stove" ? 0 : side ? -2 : 5) + Math.round(Math.sin(age * 0.65));
      R(g, x, (kind === "stove" ? -25 : side ? -37 : -20) - age, 2, 3, age > 6 ? PAPER[2] + "44" : GOLD[3] + "8b");
    }
  }
  if (kind === "gramophone") {
    const age = Math.floor((t * 8) % 11),
      x = 9 + Math.round(Math.sin(age * 0.6) * 2),
      y = -23 - age;
    R(g, x, y, 1, 5, GOLD[2]);
    R(g, x, y, 3, 1, GOLD[2]);
    R(g, x - 2, y + 3, 3, 2, GOLD[2]);
  }
}

export function paint(g: Ctx, piece: Fitting, x: number, y: number, t: number) {
  const pic = sprite(piece);
  g.drawImage(pic, x - pic.width / 2, y - pic.height + 2);
  g.save();
  g.translate(x, y);
  motion(g, piece.kind, piece.turned, piece.on, t);
  g.restore();
}

/** The cast shadow and the pool of light stay on the floor, underneath feet. */
export function cast(g: Ctx, piece: Fitting, x: number, y: number) {
  const { w, h } = footprint(piece);
  const lamp = (piece.kind === "lamp" || piece.kind === "lantern" || piece.kind === "stove") && piece.on;
  const aquarium = (piece.kind === "aquarium" || piece.kind === "flasks" || piece.kind === "orrery") && piece.on;
  if (lamp || aquarium) glow(g, x, y - h * 6, lamp ? 44 : 27, lamp ? GOLD[1] + "88" : WATER[3] + "86");
  ell(g, x + 1, y - 4, w * 7, h * 4, INK + "51");
  ell(g, x, y - 3, w * 6, 3, SKY[0] + "68");
}

export function icon(kind: Decor) {
  const piece = { kind, turned: false, on: true, x: 0, y: 0 };
  const { w, h } = footprint(piece);
  const { c, g } = makeCanvas(40, 40);
  const scale = Math.min(1, 38 / Math.max(w * TILE + 4, h * TILE + (FITTINGS[kind].flat ? 0 : 15)));
  g.scale(scale, scale);
  paint(g, piece, Math.round(20 / scale), Math.round(38 / scale), 0.25);
  return c;
}

export function centre(piece: Fitting) {
  const { w, h } = footprint(piece);
  return { x: (piece.x + w / 2) * TILE, y: (piece.y + h) * TILE };
}
