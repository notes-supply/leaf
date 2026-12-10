// A sheet of the country grown by each count of regions, side by side at one scale, and close in where the regions made
// after the first meet it: their ground shaded by its heights, sites lighter, ways from their centre lines, each
// region's edge dotted. bun tools/sheet.ts <folder> <out.png> <counts...> (the folder `tools/grow.ts` grew).
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

import { type RegionData } from "../src/grow.ts";
import { joinRegions } from "../src/regions.ts";
import { along, edgeLength, groundOf, HEIGHT_STEP, type World } from "../src/world.ts";
import { readGrown } from "./grow.ts";

const [folder = "grown", out = "sheet.png", ...rest] = process.argv.slice(2);
const counts = rest.map(Number).filter((n) => n > 0);
const all = readGrown(folder);
const most = Math.max(...counts);
if (all.length <= most) throw new Error(`${folder} holds ${all.length - 1} grown regions, not ${most}`);

type RGB = readonly [number, number, number];
const hex = (h: string): RGB => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  return [r, g, b];
};
// The page's colours for each ground, near enough (`apps/works/src/view/country.ts`).
const COLOUR: Readonly<Record<string, RGB>> = {
  grass: hex("#3b7340"),
  trees: hex("#1e3324"),
  clay: hex("#7a5a3a"),
  stone: hex("#8a8478"),
  water: hex("#2d5a7a"),
  road: hex("#9a7a52"),
  sand: hex("#d8c890"),
  shallows: hex("#4a7f96"),
  marsh: hex("#2f5c34"),
  rock: hex("#6e6a62"),
  face: hex("#4e4a44"),
  field: hex("#b59a4a"),
  green: hex("#4b8c4a"),
  lying: hex("#6a5236"),
};
const PAST: RGB = [20, 13, 28];

function crc(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const v of b) {
    c ^= v;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
/** A PNG chunk: its length, type, data and check. */
function chunk(type: string, data: Uint8Array): Uint8Array {
  const o = new Uint8Array(12 + data.length);
  const v = new DataView(o.buffer);
  v.setUint32(0, data.length);
  o.set(new TextEncoder().encode(type), 4);
  o.set(data, 8);
  v.setUint32(8 + data.length, crc(o.subarray(4, 8 + data.length)));
  return o;
}
/** A region's height at a world tile, 0 to 1, by the texel under it. */
function heightAt(r: RegionData, x: number, y: number): number {
  const q = r.file.size / HEIGHT_STEP;
  const [i, j] = [Math.floor((x - r.file.at[0]) / HEIGHT_STEP), Math.floor((y - r.file.at[1]) / HEIGHT_STEP)];
  return (r.height[Math.min(q - 1, Math.max(0, j)) * q + Math.min(q - 1, Math.max(0, i))] ?? 0) / 255;
}
/** A picture `w` by `h`, three bytes a pixel. */
class Picture {
  readonly w: number;
  readonly h: number;
  readonly rgb: Uint8Array;
  constructor(w: number, h: number) {
    [this.w, this.h] = [w, h];
    this.rgb = new Uint8Array(w * h * 3).fill(255);
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.rgb.set(c, (Math.floor(y) * this.w + Math.floor(x)) * 3);
  }
  png(): Uint8Array {
    const raw = new Uint8Array((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++)
      raw.set(this.rgb.subarray(y * this.w * 3, (y + 1) * this.w * 3), y * (this.w * 3 + 1) + 1);
    const head = new Uint8Array(13);
    new DataView(head.buffer).setUint32(0, this.w);
    new DataView(head.buffer).setUint32(4, this.h);
    [head[8], head[9]] = [8, 2];
    const parts = [
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", head),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", new Uint8Array(0)),
    ];
    const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => (o.set(p, at), at + p.length), 0);
    return o;
  }
}

// A little font for the captions: 3 by 5, a column of bits a row.
const FONT: Readonly<Record<string, string>> = {
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "111001111100111",
  "3": "111001111001111",
  "4": "101101111001001",
  "5": "111100111001111",
  "6": "111100111101111",
  "7": "111001001001001",
  "8": "111101111101111",
  "9": "111101111001111",
  " ": "000000000000000",
  "+": "000010111010000",
  A: "010101111101101",
  D: "110101101101110",
  H: "101101111101101",
  P: "110101110100100",
  V: "101101101101010",
  E: "111100110100111",
  F: "111100110100100",
  G: "111100101101111",
  I: "111010010010111",
  N: "101111111111101",
  O: "111101101101111",
  R: "110101110101101",
  S: "111100111001111",
  T: "111010010010010",
  X: "101101010101101",
  W: "101101111111101",
};
function write(p: Picture, text: string, x0: number, y0: number, size: number): void {
  text
    .toUpperCase()
    .split("")
    .forEach((ch, k) => {
      const bits = FONT[ch] ?? FONT[" "] ?? "";
      for (let r = 0; r < 5; r++)
        for (let c = 0; c < 3; c++)
          if (bits[r * 3 + c] === "1")
            for (let dy = 0; dy < size; dy++)
              for (let dx = 0; dx < size; dx++)
                p.set(x0 + (k * 4 + c) * size + dx, y0 + r * size + dy, [240, 232, 210]);
    });
}

/** Draws the world of `regions` over world tiles [x0, x0 + w·scale) × [y0, y0 + h·scale) into `p` at (px, py). */
function draw(
  p: Picture,
  regions: readonly RegionData[],
  x0: number,
  y0: number,
  scale: number,
  px: number,
  py: number,
  w: number,
  h: number,
): void {
  const world: World = joinRegions(regions.map((r) => r.file));
  const holder = (x: number, y: number): RegionData | undefined =>
    regions.find(
      (r) => x >= r.file.at[0] && y >= r.file.at[1] && x < r.file.at[0] + r.file.size && y < r.file.at[1] + r.file.size,
    );
  const siteAt = (x: number, y: number): number => {
    const r = holder(x, y);
    if (r === undefined) return 0;
    const s = r.sites[(y - r.file.at[1]) * r.file.size + x - r.file.at[0]] ?? 0;
    return s === 0 ? 0 : s + r.file.region * 256;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [x, y] = [Math.floor(x0 + (i + 0.5) * scale), Math.floor(y0 + (j + 0.5) * scale)];
      const r = holder(x, y);
      if (r === undefined) {
        p.set(px + i, py + j, PAST);
        continue;
      }
      const t = (y - r.file.at[1]) * r.file.size + x - r.file.at[0];
      const { ground } = groundOf(r.ground[t] ?? 0);
      const base = COLOUR[ground] ?? COLOUR.grass ?? PAST;
      // Light from the north-west, by the fall of the land over a few texels.
      const lit =
        ground === "water" || ground === "shallows"
          ? 1
          : 1 + 6 * (heightAt(r, x - 8, y - 8) - heightAt(r, x + 8, y + 8));
      const s = siteAt(x, y);
      const edge = s > 0 && (siteAt(x + Math.ceil(scale), y) !== s || siteAt(x, y + Math.ceil(scale)) !== s);
      const tint = (v: number): number => Math.max(0, Math.min(255, v * lit + (s > 0 ? 28 : 0)));
      const c: RGB = [tint(base[0]), tint(base[1]), tint(base[2])];
      p.set(px + i, py + j, edge ? [226, 214, 176] : c);
    }
  // The ways, from their centre lines; and each region's edge, dotted.
  for (const e of world.edges) {
    if (e.kind === "square") continue;
    const len = edgeLength(e);
    for (let s = 0; s <= len; s += scale / 3) {
      const q = along(e, s);
      const [i, j] = [(q.x - x0) / scale, (q.y - y0) / scale];
      if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const c: RGB = e.kind === "road" ? [222, 196, 150] : [196, 170, 128];
      p.set(px + i, py + j, c);
      if (e.kind === "road" && scale < 4)
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ] as const)
          p.set(px + i + dx, py + j + dy, c);
    }
  }
  for (const r of regions) {
    const [ax, ay, n] = [r.file.at[0], r.file.at[1], r.file.size];
    for (let k = 0; k < n; k += scale * 3) {
      for (const [x, y] of [
        [ax + k, ay],
        [ax + k, ay + n],
        [ax, ay + k],
        [ax + n, ay + k],
      ] as const) {
        const [i, j] = [(x - x0) / scale, (y - y0) / scale];
        if (i >= 0 && j >= 0 && i < w && j < h) p.set(px + i, py + j, [240, 232, 210]);
      }
    }
  }
  for (const t of world.towns) {
    const [i, j] = [(t.square.x + t.square.w / 2 - x0) / scale, (t.square.y + t.square.h / 2 - y0) / scale];
    if (i < 2 || j < 2 || i >= w - 2 || j >= h - 2) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) p.set(px + i + dx, py + j + dy, [250, 246, 236]);
  }
}

// The panels share the extent of the most regions drawn, at a scale that fits each about 1,200 pixels wide.
const shown = all.slice(0, most + 1);
const xs = shown.flatMap((r) => [r.file.at[0], r.file.at[0] + r.file.size]);
const ys = shown.flatMap((r) => [r.file.at[1], r.file.at[1] + r.file.size]);
const [ex0, ex1, ey0, ey1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
const scale = Math.ceil((ex1 - ex0) / 1200);
const [pw, ph] = [Math.ceil((ex1 - ex0) / scale), Math.ceil((ey1 - ey0) / scale)];
const GAP = 24;
const CAPTION = 40;
// Close in, two tiles a pixel: where the first grown region's road comes over the first region's land to it, and where
// a grown region's road begins at the port of one grown before it.
const link = all[1]?.file.edges.at(-1);
const linkEnd = link === undefined ? null : along(link, edgeLength(link));
const port = shown
  .flatMap((r) => r.file.ports)
  .find((q) => shown.some((r) => r.file.edges.some((e) => e.a === q.node && r.file.from.nodes > q.node)));
const close = [
  ...(linkEnd === null ? [] : [{ caption: "road over the first x2", x: linkEnd.x, y: linkEnd.y }]),
  ...(port === undefined ? [] : [{ caption: "port x2", x: port.x, y: port.y }]),
];
const [zw, zh, zs] = [900, 600, 2];
const sheet = new Picture(
  Math.max(GAP + counts.length * (pw + GAP), GAP + close.length * (zw + GAP)),
  GAP + CAPTION + ph + GAP + (close.length === 0 ? 0 : CAPTION + zh + GAP),
);
sheet.rgb.fill(16);
counts.forEach((n, k) => {
  const x = GAP + k * (pw + GAP);
  write(sheet, `${n} + first`, x, GAP, 5);
  draw(sheet, all.slice(0, n + 1), ex0, ey0, scale, x, GAP + CAPTION, pw, ph);
});
close.forEach((c, k) => {
  const [x, y] = [GAP + k * (zw + GAP), GAP + CAPTION + ph + GAP];
  write(sheet, c.caption, x, y, 5);
  draw(sheet, shown, c.x - (zw * zs) / 2, c.y - (zh * zs) / 2, zs, x, y + CAPTION, zw, zh);
});
writeFileSync(out, sheet.png());
console.log(`${out}: ${sheet.w} by ${sheet.h}, ${scale} tiles a pixel`);
