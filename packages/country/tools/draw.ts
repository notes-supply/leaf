/**
 * A site's land drawn as a picture for the sheet (`sites.ts`), at `SCALE` pixels a tile: the seed's
 * ground and what lies in it in flat colours, each plot's ring as a tint, the plots' borders, the
 * stamp's plots edged in white, the redwoods, the depot and the gate. Written as a PNG with no canvas:
 * rows of colour, deflated, in the chunks a PNG is made of, each with its check.
 */
import { deflateSync } from "node:zlib";

import { item, LAND, type Land, NONE } from "@sequoia-leaf/factory";

import { SEED } from "../src/ground.ts";
import { type DepositName, DEPOSITS, type SiteGround } from "../src/index.ts";

/** Pixels a tile. */
export const SCALE = 4;

type Rgb = readonly [number, number, number];

/** The seed's ground, by its number. */
const GROUND: Readonly<Record<number, Rgb>> = {
  [SEED.grass]: [150, 168, 108],
  [SEED.trees]: [92, 120, 72],
  [SEED.clay]: [150, 168, 108],
  [SEED.stone]: [150, 168, 108],
  [SEED.water]: [64, 104, 140],
  [SEED.road]: [168, 146, 112],
  [SEED.sand]: [150, 168, 108],
  [SEED.shallows]: [110, 150, 172],
  [SEED.marsh]: [118, 136, 104],
  [SEED.rock]: [160, 156, 146],
  [SEED.face]: [100, 94, 88],
};

/** What lies in the ground, by name. */
export const COLOUR: Readonly<Record<DepositName, Rgb>> = {
  deadfall: [122, 92, 56],
  stone: [196, 196, 200],
  ore: [196, 92, 60],
  clay: [214, 150, 110],
  sand: [236, 218, 150],
  resin: [240, 170, 40],
  salvage: [70, 160, 170],
  tar: [34, 30, 34],
  crystal: [220, 120, 240],
  coal: [62, 66, 80],
};

/** A tint for each ring from the yard's, lighter to darker; past the last, the last. */
const RING_TINT = [1.12, 1.06, 1, 0.9, 0.8, 0.72, 0.64, 0.58];

const BY_NUMBER: ReadonlyMap<number, Rgb> = new Map(DEPOSITS.map((d) => [item(d), COLOUR[d]]));

/** A tile's colour at a pixel of it (`sx`, `sy`, the first of a row or column 0): its ground, what lies on it, its ring's tint, a border on its west and north sides where the plot changes. */
function colourAt(g: SiteGround, land: Land, i: number, sx: number, sy: number): Rgb {
  const [x, y] = [i % g.w, Math.floor(i / g.w)];
  const plotOf = (tx: number, ty: number): number =>
    tx < 0 || ty < 0 || tx >= g.w || ty >= g.h ? -1 : (land.plot[ty * g.w + tx] ?? NONE);
  const p = land.plot[i] ?? NONE;
  const plot = land.plots[p];
  // The stamp's ground is the guild land's, not the seed's.
  let c: Rgb = (GUILD.has(plot?.id ?? "") ? GROUND[SEED.grass] : GROUND[g.ground[i] ?? 0]) ?? [255, 0, 255];
  if (land.water[i] === 1) c = land.ford[i] === 1 ? [128, 166, 186] : [64, 104, 140];
  c = BY_NUMBER.get(land.deposit[i] ?? NONE) ?? c;
  if (land.tree[i] !== -1) c = [56, 40, 28];
  const tint = plot === undefined ? 0.55 : (RING_TINT[Math.min(plot.ring, RING_TINT.length - 1)] ?? 1);
  c = [c[0] * tint, c[1] * tint, c[2] * tint];
  if (plot === undefined && g.inside[i] !== 1 && land.water[i] !== 1)
    c = [c[0] * 0.6 + 40, c[1] * 0.6 + 40, c[2] * 0.6 + 40];
  const west = sx === 0 && plotOf(x - 1, y) !== p;
  const north = sy === 0 && plotOf(x, y - 1) !== p;
  if (p !== NONE && (west || north)) c = GUILD.has(plot?.id ?? "") ? [250, 250, 250] : [30, 30, 30];
  if (Math.abs(x - land.depot[0]) <= 1 && Math.abs(y - land.depot[1]) <= 1) c = [40, 40, 60];
  return c;
}

/** Sets a pixel of rows of colour. */
function setPixel(rgb: Uint8Array, at: number, c: Rgb): void {
  for (let k = 0; k < 3; k++) rgb[at * 3 + k] = Math.max(0, Math.min(255, Math.round(c[k] ?? 0)));
}

/** Rows of colour, three bytes a pixel, `SCALE` pixels a tile. */
function paint(g: SiteGround, land: Land): Uint8Array {
  const [W, H] = [g.w * SCALE, g.h * SCALE];
  const rgb = new Uint8Array(W * H * 3);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const i = Math.floor(py / SCALE) * g.w + Math.floor(px / SCALE);
      setPixel(rgb, py * W + px, colourAt(g, land, i, px % SCALE, py % SCALE));
    }
  mark(rgb, W, H, g.gate, [230, 40, 40]);
  ringsWritten(rgb, W, land);
  return rgb;
}

/** A site drawn in its place among others (`neighboursPng`): its ground, its land, and its box's corner in the region. */
export interface Placed {
  readonly g: SiteGround;
  readonly land: Land;
  readonly x: number;
  readonly y: number;
}

/** Sites drawn each in its place, `scale` pixels a tile, over the box round them all: each site's own tiles and its water, and the rest dark. */
export function neighboursPng(sites: readonly Placed[], scale: number): Uint8Array {
  const [x0, y0] = [Math.min(...sites.map((s) => s.x)), Math.min(...sites.map((s) => s.y))];
  const [x1, y1] = [Math.max(...sites.map((s) => s.x + s.g.w)), Math.max(...sites.map((s) => s.y + s.g.h))];
  const [W, H] = [(x1 - x0) * scale, (y1 - y0) * scale];
  const rgb = new Uint8Array(W * H * 3).fill(70);
  for (const { g, land, x, y } of sites)
    for (let i = 0; i < g.w * g.h; i++) {
      if (g.inside[i] !== 1 && land.water[i] !== 1) continue;
      const [px, py] = [(x - x0 + (i % g.w)) * scale, (y - y0 + Math.floor(i / g.w)) * scale];
      for (let sy = 0; sy < scale; sy++)
        for (let sx = 0; sx < scale; sx++) setPixel(rgb, (py + sy) * W + px + sx, colourAt(g, land, i, sx, sy));
    }
  return png(W, H, rgb);
}

/** Digits three pixels by five, row by row, a bit a pixel from the left. */
const DIGITS = [
  [7, 5, 5, 5, 7],
  [2, 6, 2, 2, 7],
  [7, 1, 7, 4, 7],
  [7, 1, 7, 1, 7],
  [5, 5, 7, 1, 1],
  [7, 4, 7, 1, 7],
  [7, 4, 7, 5, 7],
  [7, 1, 1, 1, 1],
  [7, 5, 7, 5, 7],
  [7, 5, 7, 1, 7],
];

/** Each natural plot's ring written at its middle, white on black, two pixels a dot. */
function ringsWritten(rgb: Uint8Array, W: number, land: Land): void {
  const sums = land.plots.map(() => [0, 0, 0]);
  land.plot.forEach((p, i) => {
    const s = sums[p];
    if (s) [s[0], s[1], s[2]] = [(s[0] ?? 0) + (i % land.w), (s[1] ?? 0) + Math.floor(i / land.w), (s[2] ?? 0) + 1];
  });
  land.plots.forEach((plot, p) => {
    const [sx = 0, sy = 0, n = 1] = sums[p] ?? [];
    if (GUILD.has(plot.id)) return;
    const text = String(plot.ring);
    const [px, py] = [Math.round((sx / n) * SCALE) - text.length * 4, Math.round((sy / n) * SCALE) - 6];
    for (let y = -1; y < 11; y++)
      for (let x = -1; x < text.length * 8 - 1; x++) {
        const digit = DIGITS[Number(text[Math.floor(x / 8)] ?? 0)] ?? [];
        const [dx, dy] = [Math.floor((x % 8) / 2), Math.floor(y / 2)];
        const on = x >= 0 && y >= 0 && dx < 3 && dy < 5 && ((digit[dy] ?? 0) >> (2 - dx)) & 1;
        const at = ((py + y) * W + px + x) * 3;
        if (at >= 0 && at + 2 < rgb.length) rgb.set(on ? [255, 255, 255] : [20, 20, 20], at);
      }
  });
}

/** The guild land's plots' ids: a stamp's plots keep theirs, and no natural plot has one. */
const GUILD = new Set(LAND.plots.map((p) => p.id));

/** A ring of pixels three tiles across round a tile. */
function mark(rgb: Uint8Array, W: number, H: number, at: readonly [number, number], c: Rgb): void {
  const [cx, cy] = [Math.round(at[0] * SCALE + SCALE / 2), Math.round(at[1] * SCALE + SCALE / 2)];
  for (let dy = -7; dy <= 7; dy++)
    for (let dx = -7; dx <= 7; dx++) {
      const r = dx * dx + dy * dy;
      const [x, y] = [cx + dx, cy + dy];
      if (r > 49 || r < 25 || x < 0 || y < 0 || x >= W || y >= H) continue;
      rgb.set(c, (y * W + x) * 3);
    }
}

/** A PNG's chunk: the length of its data, its name, the data and the check of the name and data. */
function pngChunk(name: string, data: Uint8Array): Uint8Array {
  const body = new Uint8Array(4 + data.length);
  for (let k = 0; k < 4; k++) body[k] = name.charCodeAt(k);
  body.set(data, 4);
  const out = new Uint8Array(body.length + 8);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(body, 4);
  view.setUint32(out.length - 4, Bun.hash.crc32(body));
  return out;
}

/** A site's land as a PNG. */
export const sitePng = (g: SiteGround, land: Land): Uint8Array => png(g.w * SCALE, g.h * SCALE, paint(g, land));

/** Rows of colour, three bytes a pixel, as a PNG. */
function png(W: number, H: number, rgb: Uint8Array): Uint8Array {
  const rows = new Uint8Array(H * (W * 3 + 1));
  for (let y = 0; y < H; y++) rows.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1);
  const header = new DataView(new ArrayBuffer(13));
  header.setUint32(0, W);
  header.setUint32(4, H);
  [8, 2, 0, 0, 0].forEach((v, k) => header.setUint8(8 + k, v));
  const chunks = [
    pngChunk("IHDR", new Uint8Array(header.buffer)),
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", new Uint8Array()),
  ];
  return Buffer.concat([Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), ...chunks]);
}
