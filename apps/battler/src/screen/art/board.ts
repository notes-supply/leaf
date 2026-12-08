import { BARK, CORAL, CREAM, EARTH, GOLD, GREEN, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R, rgb } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { ClothId } from "@sequoia-leaf/raid";
import { CELLS } from "@sequoia-leaf/raid/hex.ts";

import { BOARD_H, BOARD_W, cellXY, HEX_H, HEX_W, SLOPE } from "../geometry.ts";

export function mixTone(a: string, b: string, k: number): string {
  const p = rgb(a);
  const q = rgb(b);
  const ch = (i: 0 | 1 | 2): string =>
    Math.round(p[i] + (q[i] - p[i]) * k)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}
export const dusk = (tone: string, k: number): string => mixTone(tone, SKY[0], k);

export interface HexTones {
  readonly face: string;
  readonly lip: string;
  readonly groove: string;
  readonly edge: string;
}
export interface BoardTones {
  readonly near: HexTones;
  readonly far: HexTones;
  readonly wood: string;
  readonly ring: string;
  readonly fleck: string;
  readonly pool: number;
  readonly hole: readonly [w: number, h: number];
}

const HALF_EDGE = dusk(BARK[0], 0.3);

export const BOARD: BoardTones = {
  near: { face: dusk(GOLD[2], 0.6), lip: dusk(GOLD[2], 0.5), groove: dusk(EARTH[0], 0.3), edge: HALF_EDGE },
  far: { face: dusk(PAPER[0], 0.62), lip: dusk(PAPER[0], 0.5), groove: dusk(EARTH[0], 0.46), edge: HALF_EDGE },
  wood: dusk(GOLD[0], 0.65),
  ring: dusk(BARK[3], 0.55),
  fleck: dusk(GOLD[0], 0.58),
  pool: 0.13,
  hole: [320, 256],
};

export interface ClothTones {
  readonly near: HexTones;
  readonly far: HexTones;
  readonly ground: string;
  readonly nap: string;
  readonly trim: string;
}
const CHECK_RED = "#b0483a";
const WOVEN = [dusk(PAPER[2], 0.5), dusk(CORAL, 0.5), dusk(CHECK_RED, 0.3)] as const;
const WOVEN_MID = mixTone(mixTone(WOVEN[0], WOVEN[1], 1 / 2), WOVEN[2], 1 / 3);
const calmed = (tone: string): string => mixTone(tone, WOVEN_MID, 0.5);
export const CLOTHS = {
  baize: {
    near: {
      face: dusk(GREEN[3], 0.5),
      lip: dusk(GREEN[3], 0.4),
      groove: dusk(GREEN[0], 0.45),
      edge: dusk(GREEN[0], 0.6),
    },
    far: {
      face: dusk(GREEN[2], 0.5),
      lip: dusk(GREEN[2], 0.4),
      groove: dusk(GREEN[0], 0.55),
      edge: dusk(GREEN[0], 0.6),
    },
    ground: dusk(GREEN[0], 0.35),
    nap: dusk(GREEN[1], 0.4),
    trim: dusk(GREEN[3], 0.4),
  },
  plum: {
    near: { face: dusk(SKY[4], 0.42), lip: dusk(SKY[4], 0.32), groove: dusk(SKY[2], 0.4), edge: SKY[0] },
    far: { face: dusk(SKY[4], 0.58), lip: dusk(SKY[4], 0.48), groove: dusk(SKY[2], 0.5), edge: SKY[0] },
    ground: dusk(SKY[2], 0.35),
    nap: dusk(SKY[3], 0.45),
    trim: dusk(GOLD[0], 0.3),
  },
  gingham: {
    near: { ...BOARD.near, groove: dusk(CHECK_RED, 0.4), edge: dusk(CHECK_RED, 0.55) },
    far: { ...BOARD.far, groove: dusk(CHECK_RED, 0.5), edge: dusk(CHECK_RED, 0.55) },
    ground: calmed(WOVEN[0]),
    nap: calmed(WOVEN[1]),
    trim: dusk(CHECK_RED, 0.3),
  },
} as const satisfies Readonly<Record<Exclude<ClothId, "bare">, ClothTones>>;
export const CHECK = calmed(WOVEN[2]);
export const halvesOf = (cloth: ClothId): { near: HexTones; far: HexTones } =>
  cloth === "bare" ? BOARD : CLOTHS[cloth];

export const RIM = { pale: dusk(BARK[4], 0.25), dark: dusk(BARK[2], 0.2) } as const;
export const BENCH = {
  plank: dusk(BARK[3], 0.4),
  top: dusk(BARK[4], 0.34),
  foot: dusk(BARK[1], 0.4),
  slat: dusk(BARK[2], 0.4),
  nail: dusk(GOLD[0], 0.3),
} as const;

export const quietOf = (t: HexTones): HexTones => ({ ...t, lip: t.face, groove: mixTone(t.groove, t.face, 0.45) });

export function halfWidth(row: number): number {
  if (row < 0 || row >= HEX_H) return 0;
  const steep = HEX_W / 2 / SLOPE;
  if (row < SLOPE) return (row + 1) * steep;
  if (row >= HEX_H - SLOPE) return (HEX_H - row) * steep;
  return HEX_W / 2;
}
const inside = (x: number, y: number): boolean => {
  const hw = halfWidth(y);
  return x >= HEX_W / 2 - hw && x < HEX_W / 2 + hw;
};
export type Part = "face" | "lip" | "groove";
export function partAt(x: number, y: number): Part | null {
  if (!inside(x, y)) return null;
  if (!inside(x, y - 1) || !inside(x, y + 1) || !inside(x + 1, y)) return "groove";
  if (!inside(x, y - 2) || !inside(x - 1, y - 1) || !inside(x + 1, y - 1)) return "lip";
  return "face";
}

export function cutHex(g: Ctx, cx: number, cy: number, t: HexTones): void {
  const x0 = cx - HEX_W / 2;
  const y0 = cy - HEX_H / 2;
  for (let y = 0; y < HEX_H; y++)
    for (let x = 0; x < HEX_W; x++) {
      const part = partAt(x, y);
      if (part) R(g, x0 + x, y0 + y, 1, 1, t[part]);
    }
}

const covered = (x: number, y: number): boolean => {
  const p = partAt(x, y);
  return p === "face" || p === "lip";
};

const SIGNS = new Map<string, HTMLCanvasElement>();
export function hexSign(fill: string | null, rim: string | null): HTMLCanvasElement {
  const key = `${fill} ${rim}`;
  const kept = SIGNS.get(key);
  if (kept) return kept;
  const { c, g } = makeCanvas(HEX_W, HEX_H);
  SIGNS.set(key, c);
  for (let y = 0; y < HEX_H; y++)
    for (let x = 0; x < HEX_W; x++) {
      if (!covered(x, y)) continue;
      const edge = !covered(x - 1, y) || !covered(x + 1, y) || !covered(x, y - 1) || !covered(x, y + 1);
      const col = edge ? rim : fill;
      if (col) R(g, x, y, 1, 1, col);
    }
  return c;
}

const ownerGrid: { map: Int8Array | null } = { map: null };
function cellOwnerGrid(): Int8Array {
  if (ownerGrid.map) return ownerGrid.map;
  const w = BOARD_W;
  const h = BOARD_H;
  const map = new Int8Array(w * h).fill(-1);
  for (let cell = 0; cell < CELLS; cell++) {
    const at = cellXY(cell);
    for (let y = 0; y < HEX_H; y++)
      for (let x = 0; x < HEX_W; x++) {
        const px = at.x - HEX_W / 2 + x;
        const py = at.y - HEX_H / 2 + y;
        if (partAt(x, y) && px >= 0 && py >= 0 && px < w && py < h) map[py * w + px] = cell;
      }
  }
  ownerGrid.map = map;
  return map;
}

function isEdgePixel(mask: Uint8Array, w: number, h: number, x: number, y: number, idx: number): boolean {
  if (!mask[idx]) return false;
  return (
    x === 0 ||
    x + 1 === w ||
    y === 0 ||
    y + 1 === h ||
    !mask[idx - 1] ||
    !mask[idx + 1] ||
    !mask[idx - w] ||
    !mask[idx + w]
  );
}

export function lineRound(cells: readonly number[], colour: string): HTMLCanvasElement {
  const w = BOARD_W;
  const h = BOARD_H;
  const owners = cellOwnerGrid();
  const has = new Uint8Array(CELLS);
  for (const cell of cells) if (cell >= 0 && cell < CELLS) has[cell] = 1;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const owner = owners[i] ?? -1;
    if (owner >= 0 && has[owner]) mask[i] = 1;
  }
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const d = img.data;
  const [r, gg, b] = rgb(colour);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      if (!isEdgePixel(mask, w, h, x, y, idx)) continue;
      const off = idx * 4;
      d[off] = r;
      d[off + 1] = gg;
      d[off + 2] = b;
      d[off + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export const SIGN = {
  free: dusk(GOLD[0], 0.25),
  zone: GOLD[1],
  zoneLine: GOLD[2],
  aim: CREAM,
  aimFill: GOLD[2],
  swap: WATER[3],
} as const;
export const SIGN_ALPHA = { free: 0.85, zoneRim: 0.55, zoneFill: 0.2, aimFill: 0.45, swap: 0.75 } as const;

export function drawShadow(g: Ctx, x: number, y: number, big = false): void {
  const half = big ? 13 : 8;
  const under = big ? 5 : 3;
  const x0 = Math.round(x) - half;
  const y0 = Math.round(y) + under;
  g.fillStyle = "rgba(26,15,30,0.42)";
  g.fillRect(x0, y0, half * 2 + 1, 1);
  g.fillStyle = "rgba(26,15,30,0.24)";
  g.fillRect(x0 + 2, y0 + 1, half * 2 - 3, 1);
}
