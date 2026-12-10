// Pictures of the country as it grows, for judging it: no region's edge is drawn, so any seam shows as the land shows
// it. Past the regions made lies wild land (`wildLand`), and all of it fades into haze the farther it lies from a home
// or town, as a page draws it.
//   bun tools/sheet.ts <folder> <out> 1 4 16
// writes <out>-country.png (the country grown by each count, side by side) and <out>-close.png (close in, a tile a
// pixel and four pixels a tile: where the first region's edge is crossed by a road, a port, a corner of four regions,
// the coast over an edge, and the made world's own edge, side and corner).
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

import { madeEdges, type RegionData } from "../src/grow.ts";
import { type MadeEdge, noiseOf, wildLand } from "../src/make.ts";
import { cellsOf, joinRegions, REGION, type XY } from "../src/regions.ts";
import { along, edgeLength, groundOf, HEIGHT_STEP, type World } from "../src/world.ts";
import { readGrown } from "./grow.ts";

const SEED = 3;
type RGB = readonly [number, number, number];
const hex = (h: string): RGB => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  return [r, g, b];
};
// The page's colours for each ground, near enough (`apps/works/src/view/country.ts`); and what lies past the world.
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
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (t: number): number => clamp(t) ** 2 * (3 - 2 * clamp(t));
const { fbm } = noiseOf(SEED);

/** A picture `w` by `h`, three bytes a pixel. */
class Picture {
  readonly w: number;
  readonly h: number;
  readonly rgb: Uint8Array;
  constructor(w: number, h: number) {
    [this.w, this.h] = [w, h];
    this.rgb = new Uint8Array(w * h * 3).fill(16);
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.rgb.set(c, (Math.floor(y) * this.w + Math.floor(x)) * 3);
  }
  get(x: number, y: number): RGB {
    const at = (Math.floor(y) * this.w + Math.floor(x)) * 3;
    return [this.rgb[at] ?? 0, this.rgb[at + 1] ?? 0, this.rgb[at + 2] ?? 0];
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

// A little font for the captions: 3 by 5, a row of bits at a time.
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
  ",": "000000000010100",
  A: "010101111101101",
  B: "110101110101110",
  C: "111100100100111",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "111100101101111",
  H: "101101111101101",
  I: "111010010010111",
  K: "101101110101101",
  L: "100100100100111",
  M: "101111111101101",
  N: "101111111111101",
  O: "111101101101111",
  P: "110101110100100",
  R: "110101110101101",
  S: "111100111001111",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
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

/** The land of a world of regions, and the wild land past it: what lies at any world tile. */
class Land {
  readonly world: World;
  readonly regions: readonly RegionData[];
  /** Wild squares by their place, made as they are first looked at, each a cell every `step` tiles. */
  readonly wild = new Map<string, ReturnType<typeof wildLand>>();
  readonly step: number;
  /** The made world's edges the wild land meets. */
  readonly edges: readonly MadeEdge[];
  /** Tiles to the nearest home or town (a cell every `HAZE_CELL` tiles over the extent asked for). */
  readonly near: Float32Array;
  readonly box: { x: number; y: number; w: number; h: number };
  constructor(regions: readonly RegionData[], step: number, box: { x: number; y: number; w: number; h: number }) {
    this.regions = regions;
    this.world = joinRegions(regions.map((r) => r.file));
    this.step = step;
    this.edges = madeEdges(regions);
    for (const r of regions) for (const c of cellsOf(r.file)) this.bySquare.set(c.join(","), r);
    this.box = box;
    this.near = this.settled();
  }
  /** The made region on each square of the lattice. */
  readonly bySquare = new Map<string, RegionData>();
  holder(x: number, y: number): RegionData | undefined {
    return this.bySquare.get(`${Math.floor(x / REGION)},${Math.floor(y / REGION)}`);
  }
  wildAt(x: number, y: number): { ground: number; height: number } {
    const cell: XY = [Math.floor(x / REGION), Math.floor(y / REGION)];
    const key = cell.join(",");
    let w = this.wild.get(key);
    if (w === undefined) {
      w = wildLand(SEED, cell, this.step, this.edges);
      this.wild.set(key, w);
    }
    const [i, j] = [Math.floor((x - cell[0] * REGION) / this.step), Math.floor((y - cell[1] * REGION) / this.step)];
    return { ground: w.ground[j * w.n + i] ?? 0, height: w.height[j * w.n + i] ?? 0 };
  }
  /** The ground byte, height (0 to 1) and site (0 for none, else a number for its region's site) at a tile. */
  at(x: number, y: number): { ground: number; height: number; site: number } {
    const r = this.holder(x, y);
    if (r === undefined) return { ...this.wildAt(x, y), site: 0 };
    const [lx, ly] = [x - r.file.at[0], y - r.file.at[1]];
    const q = r.file.size / HEIGHT_STEP;
    const s = r.sites[ly * r.file.size + lx] ?? 0;
    // A height between its four nearest texels, as the land maker samples it.
    const [fx, fy] = [Math.max(0, Math.min(q - 1.001, (lx - 2) / 4)), Math.max(0, Math.min(q - 1.001, (ly - 2) / 4))];
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const t = (a: number, b: number): number => (r.height[b * q + a] ?? 0) / 255;
    const [u, v] = [fx - i, fy - j];
    const height =
      t(i, j) * (1 - u) * (1 - v) + t(i + 1, j) * u * (1 - v) + t(i, j + 1) * (1 - u) * v + t(i + 1, j + 1) * u * v;
    return { ground: r.ground[ly * r.file.size + lx] ?? 0, height, site: s === 0 ? 0 : s + r.file.region * 256 };
  }
  /** Tiles to the nearest home or town, on a coarse grid, by two passes of a chamfer. */
  settled(): Float32Array {
    const { x, y, w, h } = this.box;
    const [cw, ch] = [Math.ceil(w / HAZE_CELL), Math.ceil(h / HAZE_CELL)];
    const d = new Float32Array(cw * ch).fill(1e9);
    const mark = (rx: number, ry: number, rw: number, rh: number): void => {
      for (let j = Math.floor((ry - y) / HAZE_CELL); j <= (ry + rh - y) / HAZE_CELL; j++)
        for (let i = Math.floor((rx - x) / HAZE_CELL); i <= (rx + rw - x) / HAZE_CELL; i++)
          if (i >= 0 && j >= 0 && i < cw && j < ch) d[j * cw + i] = 0;
    };
    for (const s of this.world.sites) mark(s.yard.x, s.yard.y, s.yard.w, s.yard.h);
    for (const t of this.world.towns) mark(t.square.x, t.square.y, t.square.w, t.square.h);
    const step = (i: number, j: number, di: number, dj: number): void => {
      const [ni, nj] = [i + di, j + dj];
      if (ni < 0 || nj < 0 || ni >= cw || nj >= ch) return;
      const via = (d[nj * cw + ni] ?? 1e9) + HAZE_CELL * Math.hypot(di, dj);
      if (via < (d[j * cw + i] ?? 1e9)) d[j * cw + i] = via;
    };
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) for (const [di, dj] of FORE) step(i, j, di, dj);
    for (let j = ch - 1; j >= 0; j--) for (let i = cw - 1; i >= 0; i--) for (const [di, dj] of AFT) step(i, j, di, dj);
    return d;
  }
  /** How hazed a tile is, 0 to 1: none near the homes, all of it a long way past the last. */
  haze(x: number, y: number): number {
    const [cw, ch] = [Math.ceil(this.box.w / HAZE_CELL), Math.ceil(this.box.h / HAZE_CELL)];
    const [fi, fj] = [(x - this.box.x) / HAZE_CELL - 0.5, (y - this.box.y) / HAZE_CELL - 0.5];
    const [i, j] = [Math.max(0, Math.min(cw - 2, Math.floor(fi))), Math.max(0, Math.min(ch - 2, Math.floor(fj)))];
    const [u, v] = [clamp(fi - i), clamp(fj - j)];
    const at = (a: number, b: number): number => this.near[b * cw + a] ?? 1e9;
    const d =
      at(i, j) * (1 - u) * (1 - v) + at(i + 1, j) * u * (1 - v) + at(i, j + 1) * (1 - u) * v + at(i + 1, j + 1) * u * v;
    // The haze's edge wanders, so it follows no line.
    return smooth((d - 500 - 500 * (fbm(x, y, 1100, 97, 3) - 0.5)) / 1200);
  }
}
const HAZE_CELL = 32;
const FORE = [
  [-1, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
] as const;
const AFT = [
  [1, 0],
  [0, 1],
  [1, 1],
  [-1, 1],
] as const;

/** Draws `land` over world tiles from (x0, y0), `scale` tiles a pixel (under 1: pixels a tile), into `p` at (px, py). */
function draw(
  p: Picture,
  land: Land,
  x0: number,
  y0: number,
  scale: number,
  px: number,
  py: number,
  w: number,
  h: number,
): void {
  const dh = Math.max(8, scale * 2);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [x, y] = [Math.floor(x0 + (i + 0.5) * scale), Math.floor(y0 + (j + 0.5) * scale)];
      const here = land.at(x, y);
      const { ground } = groundOf(here.ground);
      const base = COLOUR[ground] ?? PAST;
      const lit =
        ground === "water" || ground === "shallows"
          ? 1
          : 1 + 5 * (land.at(x - dh, y - dh).height - land.at(x + dh, y + dh).height) * (8 / dh);
      const edge =
        here.site > 0 &&
        (land.at(x + Math.ceil(scale), y).site !== here.site || land.at(x, y + Math.ceil(scale)).site !== here.site);
      const tint = (v: number): number => Math.max(0, Math.min(255, v * lit + (here.site > 0 ? 28 : 0)));
      const c: RGB = edge ? [226, 214, 176] : [tint(base[0]), tint(base[1]), tint(base[2])];
      p.set(px + i, py + j, c);
    }
  // The ways, from their centre lines.
  for (const e of land.world.edges) {
    if (e.kind === "square") continue;
    const len = edgeLength(e);
    for (let s = 0; s <= len; s += Math.min(1, scale) / 3) {
      const q = along(e, s);
      const [i, j] = [(q.x - x0) / scale, (q.y - y0) / scale];
      if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const c: RGB = e.kind === "road" ? [222, 196, 150] : [196, 170, 128];
      const r = Math.max(0, (e.kind === "road" ? 2 : e.kind === "lane" ? 1 : 0.75) / scale - 0.5);
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++)
          if (i + dx >= 0 && i + dx < w && j + dy >= 0 && j + dy < h) p.set(px + i + dx, py + j + dy, c);
    }
  }
  // The haze over all of it.
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const hz = land.haze(x0 + (i + 0.5) * scale, y0 + (j + 0.5) * scale);
      if (hz <= 0) continue;
      const c = p.get(px + i, py + j);
      const mix = (k: 0 | 1 | 2): number => c[k] + (PAST[k] - c[k]) * hz;
      p.set(px + i, py + j, [mix(0), mix(1), mix(2)]);
    }
}

if (import.meta.main) {
  const [folder = "grown", out = "sheet", ...rest] = process.argv.slice(2);
  const counts = rest.map(Number).filter((n) => n > 0);
  const all = readGrown(folder);
  const most = Math.max(...counts);
  if (all.length <= most) throw new Error(`${folder} holds ${all.length - 1} grown regions, not ${most}`);
  const shown = all.slice(0, most + 1);
  // The extent of the most regions drawn and a square of wild land round it, at a scale that fits each panel in 1,200.
  const cells = shown.flatMap((r) => cellsOf(r.file));
  const [cx0, cx1] = [Math.min(...cells.map((c) => c[0])) - 1, Math.max(...cells.map((c) => c[0])) + 2];
  const [cy0, cy1] = [Math.min(...cells.map((c) => c[1])) - 1, Math.max(...cells.map((c) => c[1])) + 2];
  const box = { x: cx0 * REGION, y: cy0 * REGION, w: (cx1 - cx0) * REGION, h: (cy1 - cy0) * REGION };
  const scale = Math.ceil(box.w / 1200);
  const [pw, ph] = [Math.ceil(box.w / scale), Math.ceil(box.h / scale)];
  const [GAP, CAPTION] = [24, 40];
  // Below them, the whole coast of the most regions drawn, six tiles a pixel: from a region inland of the first's shore
  // to the sea past it.
  const [cs, cy] = [6, REGION + REGION / 2];
  const [cw, chh] = [Math.ceil(box.w / cs), Math.ceil((REGION * 1.25) / cs)];
  const country = new Picture(
    Math.max(GAP + counts.length * (pw + GAP), GAP + cw + GAP),
    GAP + CAPTION + ph + GAP + CAPTION + chh + GAP,
  );
  counts.forEach((n, k) => {
    const x = GAP + k * (pw + GAP);
    write(country, `${n} + first`, x, GAP, 5);
    draw(country, new Land(all.slice(0, n + 1), 8, box), box.x, box.y, scale, x, GAP + CAPTION, pw, ph);
  });
  const coastAt = GAP + CAPTION + ph + GAP;
  write(country, `the coast, ${most} + first`, GAP, coastAt, 5);
  draw(country, new Land(shown, 4, box), box.x, cy, cs, GAP, coastAt + CAPTION, cw, chh);
  writeFileSync(`${out}-country.png`, country.png());

  // Close in, at the same places in each: a tile a pixel, and four pixels a tile.
  const land = new Land(shown, 1, box);
  const link = all[1]?.file.edges.find((e) => e.a < (all[1]?.file.from.nodes ?? 0));
  const into = link === undefined ? null : along(link, edgeLength(link));
  const port = shown
    .flatMap((r) => r.file.ports)
    .find((q) => shown.some((r) => r.file.edges.some((e) => e.a === q.node && r.file.from.nodes > q.node)));
  // The coast where it crosses the first region's west edge: its first sea tile down that edge.
  const first = all[0];
  const size = first?.file.size ?? 0;
  let shore = 0;
  while (shore < size && groundOf(first?.ground[shore * size] ?? 0).ground !== "water") shore++;
  // The made world's own edge: the middle of the north side of its northernmost square, and its north-west corner.
  const north = Math.min(...cells.map((c) => c[1]));
  const top = cells.filter((c) => c[1] === north).toSorted((a, b) => a[0] - b[0]);
  const [nw, ne] = [top[0] ?? [0, 0], top.at(-1) ?? [0, 0]];
  const places = [
    ...(into === null ? [] : [{ caption: "road over the first", x: into.x, y: into.y }]),
    ...(port === undefined ? [] : [{ caption: "port", x: port.x, y: port.y }]),
    { caption: "corner of four", x: 0, y: 0 },
    // A river carried on: one that leaves a region into a region made since.
    ...shown
      .flatMap((r) => r.file.outflows.map((f) => ({ f, from: r })))
      .filter(({ f, from }) => {
        const beyond = land.holder(f.x + Math.cos(f.heading) * 2, f.y + Math.sin(f.heading) * 2);
        return beyond !== undefined && beyond !== from;
      })
      .slice(0, 1)
      .map(({ f }) => ({ caption: "river over an edge", x: f.x, y: f.y })),
    { caption: "coast over an edge", x: 0, y: shore },
    { caption: "world edge", x: ((nw[0] + ne[0] + 1) * REGION) / 2, y: north * REGION },
    { caption: "world corner", x: nw[0] * REGION, y: north * REGION },
  ];
  const [zw, zh] = [640, 400];
  const close = new Picture(GAP + 2 * (zw + GAP), GAP + places.length * (CAPTION + zh + GAP));
  places.forEach((c, k) => {
    const y = GAP + k * (CAPTION + zh + GAP);
    [1, 0.25].forEach((s, m) => {
      const x = GAP + m * (zw + GAP);
      write(close, `${c.caption} ${s === 1 ? "1x" : "4x"}`, x, y, 4);
      draw(close, land, c.x - (zw * s) / 2, c.y - (zh * s) / 2, s, x, y + CAPTION, zw, zh);
    });
  });
  writeFileSync(`${out}-close.png`, close.png());
  console.log(
    `${out}-country.png ${country.w} by ${country.h}, ${scale} tiles a pixel; ${out}-close.png ${close.w} by ${close.h}`,
  );
}
