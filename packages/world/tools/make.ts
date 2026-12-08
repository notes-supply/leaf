// Makes the country from a seed: world.json, ground.png and height.png. Ground first (heights, a coast with a bay
// and a headland, a river falling from the hills to the sea), then towns where the ground suits each kind, roads
// between them routed over the ground, and each town grown from its square along lanes that bend with the land.
// bun run make -- <seed> [folder]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

import { go, seconds } from "../src/ride.ts";
import {
  along,
  type Edge,
  type EdgeKind,
  edgeLength,
  type Feature,
  type FeatureKind,
  type Ground,
  GROUNDS,
  HEIGHT_STEP,
  type Piece,
  pieceLength,
  reach,
  readWorld,
  type Rect,
  SITE,
  type Site,
  SIZE,
  STAND,
  type Stand,
  type StandKind,
  type Town,
  type TownKind,
  WIDTH,
  type WorldFile,
} from "../src/world.ts";

// Seed 1 is the country in data/ (proposed 2026-12-08 from a sheet of twelve, for the owner to pick).
const SEED = Number(process.argv[2] ?? 1);
const OUT = process.argv[3] ?? join(import.meta.dir, "../data");
const N = SIZE;
const Q = N / HEIGHT_STEP;
type XY = readonly [number, number];
type Skip = (way: number, s: number) => boolean;
const O: XY = [0, 0];
const G = (g: Ground): number => GROUNDS.indexOf(g);
const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
const smooth = (t: number): number => clamp(t) ** 2 * (3 - 2 * clamp(t));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

// ---- Chance, all from the seed.
let state = Math.imul(SEED, 2654435761) >>> 0;
function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a: number, b: number): number => a + (b - a) * random();
function pick<T>(items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error("nothing to pick from");
  return item;
}
const hash = (x: number, y: number, s: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s + SEED * 7919, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x: number, y: number, s: number): number {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [(x - ix) ** 2 * (3 - 2 * (x - ix)), (y - iy) ** 2 * (3 - 2 * (y - iy))];
  const a = hash(ix, iy, s) + (hash(ix + 1, iy, s) - hash(ix, iy, s)) * u;
  const b = hash(ix, iy + 1, s) + (hash(ix + 1, iy + 1, s) - hash(ix, iy + 1, s)) * u;
  return a + (b - a) * v;
}
function fbm(x: number, y: number, scale: number, s: number, octaves = 4): number {
  let [sum, amp, norm, f] = [0, 1, 0, 1 / scale];
  for (let o = 0; o < octaves; o++, amp /= 2, f *= 2)
    [sum, norm] = [sum + amp * noise(x * f, y * f, s + o), norm + amp];
  return sum / norm;
}

// ---- What each kind of town is like.
interface Plan {
  /** How far from its square a town grows, and how many home sites it has (least and most; outposts besides). */
  readonly radius: number;
  readonly homes: XY;
  readonly square: XY;
  readonly paved: boolean;
  /** How closely streets keep to the lie of the land, and how much they bend of their own accord (0 to 1). */
  readonly follow: number;
  readonly wander: number;
  /** Sites in a court, least and most, and what lies between courts. */
  readonly court: XY;
  readonly gaps: readonly FeatureKind[];
  /** How much a site's ground may rise across it before it is levelled into a terrace (height, 0 to 1). */
  readonly level: number;
}
const PLANS: Record<TownKind, Plan> = {
  capital: {
    radius: 980,
    homes: [48, 52],
    square: [64, 48],
    paved: true,
    follow: 0.25,
    wander: 0.5,
    court: [4, 7],
    gaps: ["green", "pond", "green", "copse"],
    level: 0.1,
  },
  harbour: {
    radius: 820,
    homes: [18, 22],
    square: [40, 30],
    paved: true,
    follow: 0.9,
    wander: 0.3,
    court: [4, 6],
    gaps: ["green", "pond"],
    level: 0.14,
  },
  crossing: {
    radius: 700,
    homes: [18, 22],
    square: [40, 30],
    paved: true,
    follow: 0.7,
    wander: 0.4,
    court: [3, 6],
    gaps: ["green", "field", "pond"],
    level: 0.16,
  },
  hills: {
    radius: 740,
    homes: [18, 22],
    square: [40, 30],
    paved: true,
    follow: 1,
    wander: 0.2,
    court: [3, 5],
    gaps: ["copse", "green"],
    level: 0.24,
  },
  "wood-edge": {
    radius: 700,
    homes: [18, 22],
    square: [40, 30],
    paved: false,
    follow: 0.3,
    wander: 0.9,
    court: [3, 6],
    gaps: ["copse", "copse", "green"],
    level: 0.1,
  },
  open: {
    radius: 700,
    homes: [18, 22],
    square: [40, 30],
    paved: false,
    follow: 0.2,
    wander: 0.6,
    court: [4, 6],
    gaps: ["field", "field", "green", "pond"],
    level: 0.1,
  },
};
const ORDER: readonly TownKind[] = ["capital", "harbour", "crossing", "hills", "wood-edge", "open", "open"];
const NAMES: Record<TownKind, readonly string[]> = {
  capital: ["Guild Town"],
  harbour: ["Herringmouth", "Saltby", "Gullhaven", "Crabwick", "Seaholme"],
  crossing: ["Willowford", "Stonebridge", "Ferrybridge", "Ashford", "Bridgewell"],
  hills: ["Stonecrag", "High Tor", "Ravenscar", "Windhill", "Greyfell"],
  "wood-edge": ["Elmwood", "Oakhurst", "Ashgrove", "Hazelholt", "Birchley"],
  open: ["Broadfield", "Cornton", "Wheatley", "Meadowbury", "Barleycombe", "Haydon"],
};
const FEATURE_SIZE: Record<FeatureKind, XY> = {
  green: [110, 80],
  pond: [70, 54],
  copse: [120, 90],
  field: [200, 130],
  quay: [44, 34],
};
const OUTPOSTS = 4;
/** How far from the capital a town's square may stand, in tiles: its farthest gate stays within a minute's ride. */
const FARTHEST = 1650;
/** Tiles kept between the sites of two towns, so towns never run into each other. */
const APART = 120;
const LANE_RADIUS = 70;
const ROAD_RADIUS: XY = [40, 300];
/** How far back from where it joins another road a road comes in square on. */
const APPROACH = 160;
const STEP = 20;
/** How far apart two streets keep, so two rows of sites fit between, back to back. */
const STREET_GAP = 240;
/** How far past its plan's radius a town may build, where no nearer town claims the ground. */
const REACH = 1.3;

// ---- The ground. The sea lies along one side: `u` runs along that side and `v` in from it.
const SIDE = Math.floor(random() * 4);
const frameU = (x: number, y: number): number => (SIDE === 0 || SIDE === 2 ? y : x);
const frameV = (x: number, y: number): number => (SIDE === 0 ? N - x : SIDE === 1 ? N - y : SIDE === 2 ? x : y);
const unframe = (u: number, v: number): XY =>
  SIDE === 0 ? [N - v, u] : SIDE === 1 ? [u, N - v] : SIDE === 2 ? [v, u] : [u, v];
const BAY = { u: between(1100, 3000), depth: between(380, 520), width: between(200, 280) };
let headU = between(500, 3600);
while (Math.abs(headU - BAY.u) < 800) headU = between(500, 3600);
const HEAD = { u: headU, out: between(260, 360), width: between(90, 140) };
const SHORE = between(420, 540);
const COAST = Float32Array.from({ length: N }, (_, u) =>
  Math.max(
    30,
    SHORE +
      BAY.depth * Math.exp(-(((u - BAY.u) / BAY.width) ** 2)) -
      HEAD.out * Math.exp(-(((u - HEAD.u) / HEAD.width) ** 2)) +
      90 * (fbm(u, 0, 500, 3) - 0.5),
  ),
);
const inlandAt = (x: number, y: number): number =>
  frameV(x, y) - (COAST[clamp(Math.floor(frameU(x, y)), 0, N - 1)] ?? 0);
const HILLS = { u: pick([between(700, 1300), between(2800, 3400)]), v: between(3450, 3750) };
const height = new Float32Array(Q * Q);
const moist = new Float32Array(Q * Q);
const woods = new Float32Array(Q * Q);
for (let j = 0; j < Q; j++)
  for (let i = 0; i < Q; i++) {
    const [x, y] = [i * HEIGHT_STEP + 2, j * HEIGHT_STEP + 2];
    const inland = inlandAt(x, y);
    const hill = Math.exp(-((Math.hypot(frameU(x, y) - HILLS.u, frameV(x, y) - HILLS.v) / 900) ** 2));
    const ridge = 1 - Math.abs(2 * fbm(x, y, 280, 21) - 1);
    height[j * Q + i] =
      inland < 0
        ? Math.max(0, 0.1 + inland / 1500)
        : 0.12 + 0.2 * smooth(inland / 1800) + 0.16 * (fbm(x, y, 700, 1, 5) - 0.5) + 0.62 * hill * (0.5 + 0.5 * ridge);
    moist[j * Q + i] = fbm(x, y, 300, 5);
    woods[j * Q + i] = fbm(x, y, 380, 19);
  }
/** A quarter-scale field at a tile, between its four nearest texels. */
function sample(field: Float32Array, x: number, y: number): number {
  const [fx, fy] = [clamp((x - 2) / HEIGHT_STEP, 0, Q - 1.001), clamp((y - 2) / HEIGHT_STEP, 0, Q - 1.001)];
  const [i, j] = [Math.floor(fx), Math.floor(fy)];
  const [a, b, c, d] = [
    field[j * Q + i] ?? 0,
    field[j * Q + i + 1] ?? 0,
    field[(j + 1) * Q + i] ?? 0,
    field[(j + 1) * Q + i + 1] ?? 0,
  ];
  const [u, v] = [fx - i, fy - j];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// The river: a spring in the hills, one long bend with meanders on it down to the bay, and a tributary. Each point
// carries the water's level, which only falls on the way down, and how wide the water is there.
interface Water {
  readonly x: number;
  readonly y: number;
  readonly level: number;
  readonly half: number;
  readonly main: boolean;
  /** How much the valley is cut here: none at a spring, growing over the first stretch. */
  readonly cut: number;
}
const water: Water[] = [];
const inside = (p: XY, m: number): XY => [clamp(p[0], m, N - m), clamp(p[1], m, N - m)];
function river(from: XY, to: XY, bend: number, swing: number, halves: XY, levels: XY, main: boolean): Water[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const len = Math.hypot(dx, dy);
  const ctrl: XY = [(from[0] + to[0]) / 2 - (dy / len) * bend, (from[1] + to[1]) / 2 + (dx / len) * bend];
  const curve = Array.from({ length: 4001 }, (_, k): XY => {
    const t = k / 4000;
    return [
      (1 - t) ** 2 * from[0] + 2 * t * (1 - t) * ctrl[0] + t * t * to[0],
      (1 - t) ** 2 * from[1] + 2 * t * (1 - t) * ctrl[1] + t * t * to[1],
    ];
  });
  const lengths = curve.map((p, k) => Math.hypot(p[0] - (curve[k - 1] ?? p)[0], p[1] - (curve[k - 1] ?? p)[1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const [wave, phase] = [between(420, 640), between(0, 6.28)];
  const out: Water[] = [];
  let [s, next] = [0, 0];
  curve.forEach((p, k) => {
    s += lengths[k] ?? 0;
    if (s < next || k === 0) return;
    next += 4;
    const q = curve[k - 1] ?? p;
    const step = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    const fade = smooth(s / 500) * smooth((total - s) / 300);
    const off =
      swing *
      fade *
      (Math.sin((2 * Math.PI * s) / wave + phase) + 0.35 * Math.sin((4.7 * Math.PI * s) / wave + 2 * phase));
    const [x, y] = inside([p[0] - ((p[1] - q[1]) / step) * off, p[1] + ((p[0] - q[0]) / step) * off], 20);
    const t = s / total;
    out.push({
      x,
      y,
      level: levels[1] + (levels[0] - levels[1]) * (1 - t) ** 1.3,
      half: halves[0] + (halves[1] - halves[0]) * t,
      main,
      cut: smooth(s / 700),
    });
  });
  water.push(...out);
  return out;
}
const spring = inside(unframe(HILLS.u + between(-200, 200), HILLS.v - between(150, 350)), 60);
const mouth = unframe(BAY.u, (COAST[Math.floor(BAY.u)] ?? 0) - 60);
const main = river(
  spring,
  mouth,
  pick([-1, 1]) * between(250, 550),
  between(70, 110),
  [3, 7],
  [sample(height, ...spring), 0.1],
  true,
);
const confluence = main[Math.floor(main.length * between(0.3, 0.45))];
const spring2 = inside(unframe(HILLS.u + pick([-1, 1]) * between(500, 750), HILLS.v - between(0, 250)), 100);
if (confluence !== undefined)
  river(
    spring2,
    [confluence.x, confluence.y],
    pick([-1, 1]) * between(100, 250),
    between(40, 70),
    [2, 3.5],
    [sample(height, ...spring2), confluence.level],
    false,
  );

// The nearest water to every texel, by sweeps passing each texel's nearest on to its neighbours.
const FORWARD = [
  [-1, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
] as const;
const BACKWARD = [
  [1, 0],
  [0, 1],
  [1, 1],
  [-1, 1],
] as const;
const nearest = new Int32Array(Q * Q).fill(-1);
water.forEach((w, k) => {
  nearest[clamp(Math.floor(w.y / HEIGHT_STEP), 0, Q - 1) * Q + clamp(Math.floor(w.x / HEIGHT_STEP), 0, Q - 1)] = k;
});
const waterDist = (x: number, y: number, k: number): number =>
  k < 0 ? Infinity : Math.hypot(x - (water[k]?.x ?? 0), y - (water[k]?.y ?? 0));
function sweep(i: number, j: number, di: number, dj: number): void {
  const [ni, nj] = [i + di, j + dj];
  if (ni < 0 || nj < 0 || ni >= Q || nj >= Q) return;
  const [here, there] = [nearest[j * Q + i] ?? -1, nearest[nj * Q + ni] ?? -1];
  const [x, y] = [i * HEIGHT_STEP + 2, j * HEIGHT_STEP + 2];
  if (there >= 0 && waterDist(x, y, there) < waterDist(x, y, here)) nearest[j * Q + i] = there;
}
for (let pass = 0; pass < 2; pass++) {
  for (let j = 0; j < Q; j++) {
    for (let i = 0; i < Q; i++) for (const [di, dj] of FORWARD) sweep(i, j, di, dj);
    for (let i = Q - 1; i >= 0; i--) sweep(i, j, 1, 0);
  }
  for (let j = Q - 1; j >= 0; j--) {
    for (let i = Q - 1; i >= 0; i--) for (const [di, dj] of BACKWARD) sweep(i, j, di, dj);
    for (let i = 0; i < Q; i++) sweep(i, j, -1, 0);
  }
}
// The valley: ground near the water falls to its level, so the river runs downhill wherever it goes.
for (let t = 0; t < Q * Q; t++) {
  const k = nearest[t] ?? -1;
  const w = water[k];
  const d = waterDist((t % Q) * HEIGHT_STEP + 2, Math.floor(t / Q) * HEIGHT_STEP + 2, k);
  const h = height[t] ?? 0;
  if (w !== undefined && d < 240)
    height[t] =
      h + (w.level + (Math.max(h, w.level) - w.level) * smooth(d / 240) - h) * Math.max(w.cut, d < w.half + 8 ? 1 : 0);
}
// Two passes of a small blur over the heights, so the valley has no seams where its nearest water changes.
for (let pass = 0; pass < 2; pass++) {
  const was = Float32Array.from(height);
  for (let j = 1; j < Q - 1; j++)
    for (let i = 1; i < Q - 1; i++) {
      let sum = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) sum += was[(j + dj) * Q + i + di] ?? 0;
      height[j * Q + i] = sum / 9;
    }
}
const near = { k: -1, d: Infinity };
/** The water nearest a tile, looked for among the nearest of the nine texels round it (into `near`). */
function riverNear(x: number, y: number): void {
  [near.k, near.d] = [-1, Infinity];
  const [ci, cj] = [Math.floor(x / HEIGHT_STEP), Math.floor(y / HEIGHT_STEP)];
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      if (i < 0 || j < 0 || i >= Q || j >= Q) continue;
      const k = nearest[j * Q + i] ?? -1;
      const d = waterDist(x + 0.5, y + 0.5, k);
      if (d < near.d) [near.k, near.d] = [k, d];
    }
}
/** Rise in height over a hundred tiles. */
const slopeAt = (x: number, y: number): number =>
  Math.hypot(sample(height, x + 6, y) - sample(height, x - 6, y), sample(height, x, y + 6) - sample(height, x, y - 6)) *
  (100 / 12);

// Every tile's ground, and what each 64-tile cell (for towns) and 16-tile cell (for roads) is made of.
const ground = new Uint8Array(N * N);
const put = (x: number, y: number, g: number, detail = 0): void => {
  if (x >= 0 && y >= 0 && x < N && y < N) ground[y * N + x] = g | (detail << 4);
};
const kindAt = (x: number, y: number): number => (ground[y * N + x] ?? 0) & 15;
const CELL = 64;
const C = N / CELL;
const ROADCELL = 16;
const R = N / ROADCELL;
interface Tally {
  readonly sea: Float32Array;
  readonly wet: Float32Array;
  readonly trees: Float32Array;
  readonly rough: Float32Array;
}
const tally = (side: number): Tally => ({
  sea: new Float32Array(side * side),
  wet: new Float32Array(side * side),
  trees: new Float32Array(side * side),
  rough: new Float32Array(side * side),
});
const cells = tally(C);
const roadCells = tally(R);
function count(into: Tally, at: number, share: number, g: number, sea: boolean): void {
  const field = sea
    ? into.sea
    : g === G("water") || g === G("shallows") || g === G("marsh")
      ? into.wet
      : g === G("trees")
        ? into.trees
        : g === G("rock") || g === G("face") || g === G("stone")
          ? into.rough
          : null;
  if (field !== null) field[at] = (field[at] ?? 0) + share;
}
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    const inland = inlandAt(x, y);
    const h = sample(height, x, y);
    riverNear(x, y);
    const half = water[near.k]?.half ?? 0;
    const grain = noise(x / 14, y / 14, 3);
    const lumps = noise(x / 45, y / 45, 5);
    const damp = sample(moist, x, y);
    const wet = near.d < 40 ? 3 : near.d < 110 ? 2 : damp > 0.62 ? 1 : 0;
    const wood = sample(woods, x, y) + 0.1 * (grain - 0.5) + (near.d < 260 ? 0.06 : 0) - (h > 0.62 ? 0.2 : 0);
    if (inland < 0) {
      const depth = Math.min(7, Math.floor(-inland / 12));
      put(x, y, depth < 2 ? G("shallows") : G("water"), depth);
    } else if (near.d < half) put(x, y, G("water"), Math.min(7, 2 + Math.floor(half - near.d)) | 8);
    else if (near.d < half + 2) put(x, y, G("shallows"), 1 | 8);
    else if (inland < 60 && Math.abs(frameU(x, y) - HEAD.u) < HEAD.width * 0.9 && grain > 0.35) put(x, y, G("rock"));
    else if (inland < 10 + 8 * grain) put(x, y, G("sand"));
    else if (near.d < half + 5 && grain > 0.4) put(x, y, G("clay"));
    else if (h > 0.78 + 0.08 * lumps + 0.02 * grain) put(x, y, slopeAt(x, y) > 0.9 ? G("face") : G("rock"));
    else if (h > 0.6 && lumps + 0.1 * grain > 0.7 + 0.4 * (0.78 - h)) put(x, y, G("stone"));
    else if (h < 0.17 && wet >= 2 && damp + 0.2 * grain > 0.58) put(x, y, G("marsh"));
    else if (wood > 0.6)
      put(x, y, G("trees"), (h > 0.5 ? 1 : wet >= 2 && wood < 0.68 ? 2 : wood > 0.7 ? 3 : 0) | (wet << 2));
    else put(x, y, G("grass"), (h > 0.7 ? 3 : h > 0.55 ? 2 : damp < 0.4 ? 1 : 0) | (wet << 2));
    count(cells, (y >> 6) * C + (x >> 6), 1 / CELL ** 2, kindAt(x, y), inland < 0);
    count(roadCells, (y >> 4) * R + (x >> 4), 1 / ROADCELL ** 2, kindAt(x, y), inland < 0);
  }

// ---- Where each town stands: the 64-tile cell whose ground best suits its kind, clear of the others.
interface Spot {
  readonly kind: TownKind;
  readonly name: string;
  readonly plan: Plan;
  x: number;
  y: number;
}
const cellX = (c: number): number => (c % C) * CELL + 32;
const cellY = (c: number): number => Math.floor(c / C) * CELL + 32;
const usable = Float32Array.from(
  { length: C * C },
  (_, c) =>
    (1 - (cells.sea[c] ?? 0) - (cells.wet[c] ?? 0) - (cells.rough[c] ?? 0)) *
    (slopeAt(cellX(c), cellY(c)) < 0.5 ? 1 : 0.3),
);
const cellHeight = Float32Array.from({ length: C * C }, (_, c) => sample(height, cellX(c), cellY(c)));
/** The mean of a cell measure over the cells from `from` to `r` of a tile; cells off the map count as nothing. */
function around(x: number, y: number, r: number, of: ArrayLike<number>, from = 0): number {
  let [sum, n] = [0, 0];
  for (let j = Math.floor((y - r) / CELL); j <= (y + r) / CELL; j++)
    for (let i = Math.floor((x - r) / CELL); i <= (x + r) / CELL; i++) {
      const d = Math.hypot(i * CELL + 32 - x, j * CELL + 32 - y);
      if (d > r || d < from) continue;
      n++;
      if (i >= 0 && j >= 0 && i < C && j < C) sum += of[j * C + i] ?? 0;
    }
  return n === 0 ? 0 : sum / n;
}
const harbourLand = Float32Array.from(usable, (u, c) => u + (cells.sea[c] ?? 0));
const middle = unframe(N / 2, (SHORE + N) / 2);
const spots: Spot[] = [];
function suits(kind: TownKind, x: number, y: number, r: number): number {
  const good = around(x, y, r, usable);
  const trees = around(x, y, r, cells.trees);
  const nearestTown = Math.min(...spots.map((s) => Math.hypot(s.x - x, s.y - y)));
  riverNear(x, y);
  const offRiver = near.d < 150 ? 2 : 0;
  switch (kind) {
    case "capital":
      return (
        5 * good -
        1.5 * trees -
        Math.hypot(x - middle[0], y - middle[1]) / 600 -
        4 * around(x, y, r, cells.wet) -
        offRiver
      );
    case "harbour":
      return (
        3 * around(x, y, r, harbourLand) -
        Math.abs(inlandAt(x, y) - 210) / 50 -
        Math.abs(frameU(x, y) - BAY.u) / 700 -
        offRiver
      );
    case "crossing":
      return (
        3 * good -
        near.d / 60 -
        (inlandAt(x, y) < 700 ? 3 : 0) -
        8 * Math.max(0, sample(height, x, y) - 0.3) -
        ((water[near.k]?.half ?? 0) < 4.5 ? 3 : 0)
      );
    case "hills":
      return 4 * good + 4 * around(x, y, r, cellHeight) - 6 * around(x, y, r, cells.rough) - offRiver;
    case "wood-edge":
      return 3 * good + 5 * around(x, y, r + 450, cells.trees, r) - 2 * trees - offRiver;
    case "open":
      return 3 * good - 2 * trees + Math.min(1.5, nearestTown / 1500) - offRiver;
  }
}
for (const kind of ORDER) {
  const plan = PLANS[kind];
  const capital = spots[0];
  let best: { x: number; y: number; score: number } | null = null;
  for (let c = 0; c < C * C; c++) {
    const [x, y] = [cellX(c), cellY(c)];
    if (
      Math.min(x, y, N - x, N - y) < (kind === "capital" ? 900 : 380) ||
      inlandAt(x, y) < (kind === "harbour" ? 120 : 60)
    )
      continue;
    if (capital !== undefined && Math.hypot(x - capital.x, y - capital.y) > FARTHEST) continue;
    // Towns stand apart enough that each has its own ground; what lies between is shared by nearness (`owns`).
    if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < (s.kind === "capital" ? 1350 : 1000))) continue;
    const score = suits(kind, x, y, plan.radius) + 0.6 * random();
    if (best === null || score > best.score) best = { x, y, score };
  }
  if (best === null) throw new Error(`seed ${SEED}: nowhere for a ${kind} town`);
  const name = pick(NAMES[kind].filter((n) => !spots.some((s) => s.name === n)));
  spots.push({ kind, name, plan, x: best.x, y: best.y });
}
// The crossing's square stands on the bank, its town astride the river.
for (const s of spots.filter((t) => t.kind === "crossing")) {
  riverNear(s.x, s.y);
  const w = water[near.k];
  if (w === undefined) continue;
  const [dx, dy] = [s.x - w.x, s.y - w.y];
  const d = Math.hypot(dx, dy) || 1;
  [s.x, s.y] = [Math.round(w.x + (dx / d) * (w.half + 60)), Math.round(w.y + (dy / d) * (w.half + 60))];
}

// ---- The graph as it is built: ways (chains of pieces), joined at nodes anywhere along them.
const nodes: XY[] = [];
const nodeAt = new Map<string, number>();
function node([x, y]: XY): number {
  const key = `${Math.round(x * 100)},${Math.round(y * 100)}`;
  const had = nodeAt.get(key) ?? nodes.push([x, y]) - 1;
  nodeAt.set(key, had);
  return had;
}
interface Way {
  readonly kind: EdgeKind;
  readonly pieces: readonly Piece[];
  readonly length: number;
  readonly town: number;
  readonly joins: { s: number; node: number }[];
}
const ways: Way[] = [];
/** The room each kind of way keeps clear as the map is laid: a lane keeps a verge beside its paint (`WIDTH`). */
const ROOM: Readonly<Record<EdgeKind, number>> = { road: 4, lane: 3, spur: 2, square: 0 };
const atS = (w: Way, s: number): { x: number; y: number; heading: number } =>
  along({ a: 0, b: 0, kind: w.kind, pieces: w.pieces }, s);
const pointOf = (w: Way, s: number): XY => {
  const p = atS(w, s);
  return [p.x, p.y];
};
const WAYCELL = 32;
const WC = N / WAYCELL;
const wayGrid: { w: number; s: number; x: number; y: number }[][] = Array.from({ length: WC * WC }, () => []);
const lineHeading = (l: readonly number[]): number => Math.atan2((l[3] ?? 0) - (l[1] ?? 0), (l[2] ?? 0) - (l[0] ?? 0));
/** A way added to the graph, from node `a` (or a new one at its start) to node `b` (or one at its end). */
function addWay(kind: EdgeKind, laid: readonly Piece[], town: number, a?: number, b?: number): number {
  // Straight runs one after another in a line are one run: no sliver of one is left beside a join.
  const pieces: Piece[] = [];
  for (const p of laid) {
    const q = pieces.at(-1);
    if (
      q !== undefined &&
      "line" in q &&
      "line" in p &&
      Math.abs(wrap(lineHeading(p.line) - lineHeading(q.line))) < 1e-9
    )
      pieces[pieces.length - 1] = { line: [q.line[0], q.line[1], p.line[2], p.line[3]] };
    else pieces.push(p);
  }
  const length = pieces.reduce((n, p) => n + pieceLength(p), 0);
  const w: Way = { kind, pieces, length, town, joins: [] };
  ways.push(w);
  const id = ways.length - 1;
  w.joins.push({ s: 0, node: a ?? node(pointOf(w, 0)) }, { s: length, node: b ?? node(pointOf(w, length)) });
  for (let s = 0; s <= length; s += 3) {
    const [x, y] = pointOf(w, s);
    wayGrid[clamp(Math.floor(y / WAYCELL), 0, WC - 1) * WC + clamp(Math.floor(x / WAYCELL), 0, WC - 1)]?.push({
      w: id,
      s,
      x,
      y,
    });
  }
  return id;
}
/** The node at `s` along a way, or the one already within two tiles of it. */
function joinAt(id: number, s: number): { s: number; node: number } {
  const w = ways[id];
  if (w === undefined) throw new Error("no such way");
  const had = w.joins.find((j) => Math.abs(j.s - s) < 2);
  if (had !== undefined) return had;
  const j = { s, node: node(pointOf(w, s)) };
  w.joins.push(j);
  return j;
}
/** Tiles a way runs straight either side of where something joins it, so a trap takes the join on a corner arc. */
const STRAIGHT = 6;
/** Whether a way runs straight within `STRAIGHT` of `s` (or to its end). */
function straightAt(w: Way, s: number): boolean {
  const h = atS(w, s).heading;
  for (let t = Math.max(0, s - STRAIGHT); t <= Math.min(w.length, s + STRAIGHT); t += 1)
    if (Math.abs(wrap(atS(w, t).heading - h)) > 1e-4) return false;
  return true;
}
/** Whether something may join a way at `s`: on a straight, and not so near another join that a stretch between is short. */
const roomAt = (w: Way, s: number): boolean =>
  straightAt(w, s) && !w.joins.some((j) => Math.abs(j.s - s) >= 2 && Math.abs(j.s - s) < 2 * STRAIGHT);
const noSkip: Skip = () => false;
/** Whether any way but those `skip` lets by comes within `r` of a point, its own half width added. */
function wayNear(x: number, y: number, r: number, skip: Skip): boolean {
  const span = Math.ceil((r + 3) / WAYCELL);
  const [ci, cj] = [Math.floor(x / WAYCELL), Math.floor(y / WAYCELL)];
  for (let j = cj - span; j <= cj + span; j++)
    for (let i = ci - span; i <= ci + span; i++) {
      if (i < 0 || j < 0 || i >= WC || j >= WC) continue;
      for (const p of wayGrid[j * WC + i] ?? [])
        if (!skip(p.w, p.s) && Math.hypot(p.x - x, p.y - y) < r + ROOM[ways[p.w]?.kind ?? "road"] / 2) return true;
    }
  return false;
}
/** Whether any way passes within `m` of a rectangle, its own half width added. */
function wayInRect(r: Rect, m: number): boolean {
  for (let j = Math.floor((r.y - m - 3) / WAYCELL); j <= (r.y + r.h + m + 3) / WAYCELL; j++)
    for (let i = Math.floor((r.x - m - 3) / WAYCELL); i <= (r.x + r.w + m + 3) / WAYCELL; i++) {
      if (i < 0 || j < 0 || i >= WC || j >= WC) continue;
      for (const p of wayGrid[j * WC + i] ?? []) {
        const e = m + ROOM[ways[p.w]?.kind ?? "road"] / 2;
        if (p.x > r.x - e && p.y > r.y - e && p.x < r.x + r.w + e && p.y < r.y + r.h + e) return true;
      }
    }
  return false;
}
const unit = (a: XY, b: XY): XY => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};
/** Pieces through points, each corner an arc as wide as the runs either side allow up to `radii[1]`; a corner without room for `radii[0]` is dropped. */
function fit(start: readonly XY[], radii: XY): Piece[] {
  const points = [...start];
  for (;;) {
    const corners = points.slice(1, -1).map((c, i) => {
      const [p, n] = [points[i] ?? c, points[i + 2] ?? c];
      const [u, v] = [unit(p, c), unit(c, n)];
      const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
      const room = 0.45 * Math.min(Math.hypot(c[0] - p[0], c[1] - p[1]), Math.hypot(n[0] - c[0], n[1] - c[1]));
      return { c, u, v, turn, r: Math.min(radii[1], room / Math.tan(Math.abs(turn) / 2)) };
    });
    const worst = corners.reduce((k, c, i) => (c.r < (corners[k]?.r ?? Infinity) ? i : k), -1);
    if (worst >= 0 && (corners[worst]?.r ?? 0) < radii[0]) {
      points.splice(worst + 1, 1);
      continue;
    }
    const pieces: Piece[] = [];
    let from: XY = points[0] ?? O;
    for (const { c, u, v, turn, r } of corners) {
      if (Math.abs(turn) < 1e-3) continue;
      const t = r * Math.tan(Math.abs(turn) / 2);
      const t1: XY = [c[0] - u[0] * t, c[1] - u[1] * t];
      const side = Math.sign(turn);
      const centre: XY = [t1[0] - u[1] * r * side, t1[1] + u[0] * r * side];
      const a0 = Math.atan2(t1[1] - centre[1], t1[0] - centre[0]);
      pieces.push({ line: [from[0], from[1], t1[0], t1[1]] }, { arc: [centre[0], centre[1], r, a0, a0 + turn] });
      from = [c[0] + v[0] * t, c[1] + v[1] * t];
    }
    const end = points.at(-1) ?? O;
    return [...pieces, { line: [from[0], from[1], end[0], end[1]] } satisfies Piece].filter(
      (p) => pieceLength(p) > 1e-6,
    );
  }
}
/** Fewer points along much the same line (Ramer–Douglas–Peucker). */
function simplify(points: readonly XY[], eps: number): XY[] {
  const [a, b] = [points[0] ?? O, points.at(-1) ?? O];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let [far, at] = [0, -1];
  points.forEach((p, i) => {
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
    if (d > far) [far, at] = [d, i];
  });
  if (far <= eps || at <= 0 || at >= points.length - 1) return [a, b];
  return [...simplify(points.slice(0, at + 1), eps).slice(0, -1), ...simplify(points.slice(at), eps)];
}

// ---- Roads: each town to the network, nearest the capital first, the cheapest way over the ground. A road stops
// where it first meets the network and joins it there, so roads meet and never cross.
/** Tiles from a square's middle, where its well or great tree stands, south to its node, where ways across it meet. */
const NODE_BELOW = { capital: 5, town: 3 };
const towns: Town[] = spots.map((s, id) => {
  const [w, h] = s.plan.square;
  const [cx, cy] = [Math.round(s.x), Math.round(s.y)];
  return {
    id,
    name: s.name,
    kind: s.kind,
    square: { x: cx - w / 2, y: cy - h / 2, w, h },
    node: node([cx, cy + (s.kind === "capital" ? NODE_BELOW.capital : NODE_BELOW.town)]),
  };
});
/**
 * A town is its square, the houses fronting it, and a ring street behind them that the town's ways meet. From the
 * ring's west, south and east a spoke goes in to the square's mouth there (its north is the hall's, or houses'), and a
 * square's way on across the paving to the node, which paints nothing. Its own road and streets leave the ring at the
 * middles of its sides, square to them; roads from elsewhere join it anywhere.
 */
const RING = 9;
const RING_RADIUS = 14;
/** How far a street from a ring's corner runs out on the diagonal. */
const DIAGONAL = 110;
interface Exit {
  readonly at: XY;
  readonly out: number;
  readonly s: number;
  /** On a corner, its street runs out on the diagonal before it turns square to the map. */
  readonly diagonal: boolean;
  used: boolean;
}
interface Mouth {
  readonly at: XY;
  readonly out: number;
  readonly node: number;
}
const rings: number[] = [];
const exits: Exit[][] = [];
const mouths: Mouth[][] = [];
/** A town's ring street, its spokes and its square's ways: laid by the town, not grown. */
const fixed = new Set<number>();
const beyond = (at: XY, out: number, d: number): XY => [at[0] + Math.cos(out) * d, at[1] + Math.sin(out) * d];
/** How far along a way's straight runs a point on one of them lies. */
function sOn(w: Way, p: XY): number {
  let at = 0;
  for (const q of w.pieces) {
    const len = pieceLength(q);
    if ("line" in q) {
      const [x0, y0, x1, y1] = q.line;
      const d = Math.hypot(p[0] - x0, p[1] - y0);
      if (Math.abs(d + Math.hypot(x1 - p[0], y1 - p[1]) - len) < 1e-6) return at + d;
    }
    at += len;
  }
  throw new Error("not on the way");
}
towns.forEach((t, id) => {
  const [q, n] = [t.square, nodes[t.node] ?? O];
  const [x0, y0, x1, y1, r, cx] = [q.x - RING, q.y - RING, q.x + q.w + RING, q.y + q.h + RING, RING_RADIUS, q.x + q.w / 2];
  const arc = (ax: number, ay: number, a0: number): Piece => ({ arc: [ax, ay, r, a0, a0 + Math.PI / 2] });
  const ring = addWay(
    "road",
    [
      { line: [x0, n[1], x0, y0 + r] },
      arc(x0 + r, y0 + r, Math.PI),
      { line: [x0 + r, y0, x1 - r, y0] },
      arc(x1 - r, y0 + r, 1.5 * Math.PI),
      { line: [x1, y0 + r, x1, y1 - r] },
      arc(x1 - r, y1 - r, 0),
      { line: [x1 - r, y1, x0 + r, y1] },
      arc(x0 + r, y1 - r, Math.PI / 2),
      { line: [x0, y1 - r, x0, n[1]] },
    ],
    id,
  );
  const w = ways[ring];
  if (w === undefined) return;
  rings[id] = ring;
  fixed.add(ring);
  const sides: readonly (readonly [XY, number])[] = [
    [[x0, n[1]], Math.PI],
    [[cx, y1], Math.PI / 2],
    [[x1, n[1]], 0],
    [[cx, y0], -Math.PI / 2],
  ];
  // And at the middle of each corner's arc, square to the ring there: on the diagonal.
  const k = r * (1 - Math.SQRT1_2);
  const corners: readonly (readonly [XY, number, number])[] = [
    [[x0 + k, y0 + k], (-3 * Math.PI) / 4, sOn(w, [x0, y0 + r]) + (r * Math.PI) / 4],
    [[x1 - k, y0 + k], -Math.PI / 4, sOn(w, [x1 - r, y0]) + (r * Math.PI) / 4],
    [[x1 - k, y1 - k], Math.PI / 4, sOn(w, [x1, y1 - r]) + (r * Math.PI) / 4],
    [[x0 + k, y1 - k], (3 * Math.PI) / 4, sOn(w, [x0 + r, y1]) + (r * Math.PI) / 4],
  ];
  exits[id] = [
    ...sides.map(([at, out]) => ({ at, out, s: sOn(w, at) % w.length, used: false, diagonal: false })),
    ...corners.map(([at, out, s2]) => ({ at, out, s: s2, used: false, diagonal: true })),
  ];
  mouths[id] = [
    [q.x, n[1]],
    [cx, q.y + q.h],
    [q.x + q.w, n[1]],
  ].map(([mx = 0, my = 0], k): Mouth => {
    const e = exits[id]?.[k] ?? { at: O, out: 0, s: 0 };
    const m = node([mx, my]);
    fixed.add(addWay("road", [{ line: [e.at[0], e.at[1], mx, my] }], id, joinAt(ring, e.s).node, m));
    fixed.add(addWay("square", [{ line: [n[0], n[1], mx, my] }], id, t.node, m));
    return { at: [mx, my], out: e.out, node: m };
  });
});
/** Town `t`'s free exit from its ring facing nearest `heading`. */
const exitFor = (t: number, heading: number): Exit | undefined =>
  (exits[t] ?? [])
    .filter((e) => !e.used)
    .toSorted((a, b) => Math.abs(wrap(a.out - heading)) - Math.abs(wrap(b.out - heading)))[0];
/** The ring's node at an exit, the exit taken. */
function leave(t: number, e: Exit): number {
  e.used = true;
  return joinAt(rings[t] ?? -1, e.s).node;
}
const crossing = spots.find((s) => s.kind === "crossing");
const roadCost = Float32Array.from({ length: R * R }, (_, c) => {
  const [x, y] = [(c % R) * ROADCELL + 8, Math.floor(c / R) * ROADCELL + 8];
  if ((roadCells.sea[c] ?? 0) > 0.3) return Infinity;
  const bridge =
    (roadCells.wet[c] ?? 0) > 0.05
      ? crossing !== undefined && Math.hypot(x - crossing.x, y - crossing.y) < 260
        ? 3
        : 70
      : 0;
  return 1 + 14 * slopeAt(x, y) + 1.5 * (roadCells.trees[c] ?? 0) + 8 * (roadCells.rough[c] ?? 0) + bridge;
});
const network = {
  way: new Int32Array(R * R).fill(-2),
  s: new Float32Array(R * R),
  cost: new Float32Array(R * R).fill(Infinity),
};
const cellOf = (x: number, y: number): number =>
  clamp(Math.floor(y / ROADCELL), 0, R - 1) * R + clamp(Math.floor(x / ROADCELL), 0, R - 1);
const capital = spots[0];
if (capital === undefined) throw new Error("no capital");
/** How far a road runs straight out of a square's mouth. */
const SQUARE_LEAD = 250;
/** A town's ring on the network once a road reaches it, so later roads may join it there. */
function onNetwork(t: number, cost: number): void {
  const w = ways[rings[t] ?? -1];
  for (let s = 0; w !== undefined && s <= w.length; s += 4) {
    const c = cellOf(...pointOf(w, s));
    if ((network.way[c] ?? -2) === -2) [network.way[c], network.s[c], network.cost[c]] = [rings[t] ?? -1, s, cost];
  }
}
const capitalCell = cellOf(capital.x, capital.y);
onNetwork(0, 0);
/** A binary heap of cells, cheapest first. */
class Heap {
  readonly items: number[] = [];
  readonly key: Float32Array;
  constructor(key: Float32Array) {
    this.key = key;
  }
  less = (a: number, b: number): boolean => (this.key[this.items[a] ?? 0] ?? 0) < (this.key[this.items[b] ?? 0] ?? 0);
  swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b] ?? 0, this.items[a] ?? 0];
  }
  push(c: number): void {
    this.items.push(c);
    for (let i = this.items.length - 1; i > 0 && this.less(i, (i - 1) >> 1); i = (i - 1) >> 1)
      this.swap(i, (i - 1) >> 1);
  }
  pop(): number {
    const top = this.items[0] ?? -1;
    const last = this.items.pop() ?? -1;
    if (this.items.length === 0) return top;
    this.items[0] = last;
    for (let i = 0; ;) {
      const [l, r] = [2 * i + 1, 2 * i + 2];
      let m = i;
      if (l < this.items.length && this.less(l, m)) m = l;
      if (r < this.items.length && this.less(r, m)) m = r;
      if (m === i) return top;
      this.swap(m, i);
      i = m;
    }
  }
}
/** The cheapest cells from a town's cell back to the network (Dijkstra out from every network cell at once). */
function cheapest(goal: number): number[] {
  const dist = Float32Array.from(network.cost);
  const from = new Int32Array(R * R).fill(-1);
  const heap = new Heap(dist);
  network.cost.forEach((c, i) => {
    if (c < Infinity) heap.push(i);
  });
  const done = new Uint8Array(R * R);
  for (let c = heap.pop(); c >= 0 && c !== goal; c = heap.pop()) {
    if (done[c] === 1) continue;
    done[c] = 1;
    const [i, j] = [c % R, Math.floor(c / R)];
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const [ni, nj] = [i + di, j + dj];
        if ((di === 0 && dj === 0) || ni < 0 || nj < 0 || ni >= R || nj >= R) continue;
        const n = nj * R + ni;
        const d = (dist[c] ?? 0) + (((roadCost[c] ?? 0) + (roadCost[n] ?? 0)) / 2) * Math.hypot(di, dj);
        if (d < (dist[n] ?? 0)) {
          [dist[n], from[n]] = [d, c];
          heap.push(n);
        }
      }
  }
  const path = [goal];
  for (let c = goal; (network.way[c] ?? -2) === -2; c = from[c] ?? -1) {
    if (c < 0) throw new Error(`seed ${SEED}: a town the roads cannot reach`);
    path.push(from[c] ?? -1);
  }
  return path;
}
const fromCapital = (s: Spot): number => Math.hypot(s.x - capital.x, s.y - capital.y);
for (const t of spots
  .map((_, i) => i)
  .slice(1)
  .toSorted((a, b) => fromCapital(spots[a] ?? capital) - fromCapital(spots[b] ?? capital))) {
  const spot = spots[t];
  const town = towns[t];
  if (spot === undefined || town === undefined) continue;
  const path = cheapest(cellOf(spot.x, spot.y));
  const meet = path.at(-1) ?? capitalCell;
  const onto = network.way[meet] ?? -1;
  const target = ways[onto];
  let end = { s: 0, node: towns[0]?.node ?? 0 };
  /** Where the road turns to meet the way it joins square on, so a ride turning onto it takes no hairpin. */
  let approach: XY | null = null;
  let last: XY = nodes[end.node] ?? O;
  if (target !== undefined) {
    // Onto the way the road met, at its point nearest the cell where they met.
    const [mx, my] = [(meet % R) * ROADCELL + 8, Math.floor(meet / R) * ROADCELL + 8];
    const base = network.s[meet] ?? 0;
    /** The point of the way nearest where they met, within `reach2` of it, on a straight if `straight`. */
    const nearestOn = (reach2: number, straight: boolean): { d: number; s: number } => {
      let best = { d: Infinity, s: base };
      for (let s = Math.max(0, base - reach2); s <= Math.min(target.length, base + reach2); s += 0.5) {
        const p = pointOf(target, s);
        const d = Math.hypot(p[0] - mx, p[1] - my);
        if (d < best.d && (!straight || roomAt(target, s))) best = { d, s };
      }
      return best;
    };
    const at = [nearestOn(40, true), nearestOn(160, true), nearestOn(40, false)].find((b) => b.d < Infinity)?.s ?? base;
    end = joinAt(onto, at);
    const h = atS(target, end.s).heading;
    const prev = path.at(-2) ?? meet;
    const side = Math.sign(
      ((prev % R) * ROADCELL + 8 - mx) * -Math.sin(h) + (Math.floor(prev / R) * ROADCELL + 8 - my) * Math.cos(h) || 1,
    );
    const j = nodes[end.node] ?? O;
    approach = [j[0] - Math.sin(h) * side * APPROACH, j[1] + Math.cos(h) * side * APPROACH];
    last = j;
  }
  const cells2 = path.slice(1, -1).map((c): XY => [(c % R) * ROADCELL + 8, Math.floor(c / R) * ROADCELL + 8]);
  // Out of its own square at the mouth facing its way, straight on for `SQUARE_LEAD`, so it meets the square square-on.
  const toward = cells2[Math.min(cells2.length - 1, 20)] ?? last;
  const first = exitFor(t, Math.atan2(toward[1] - spot.y, toward[0] - spot.x));
  if (first === undefined) throw new Error(`seed ${SEED}: ${spot.name}'s ring has no way out`);
  const from = leave(t, first);
  const lead = beyond(first.at, first.out, SQUARE_LEAD);
  const far = (p: XY, from: XY, d: number): boolean => Math.hypot(p[0] - from[0], p[1] - from[1]) > d;
  const route = simplify(
    [
      lead,
      ...cells2.filter(
        (p) => far(p, first.at, 1.5 * SQUARE_LEAD) && (approach === null || far(p, last, 1.5 * APPROACH)),
      ),
      ...(approach === null ? [] : [approach]),
    ],
    22,
  );
  const id = addWay("road", fit([first.at, ...route, last], ROAD_RADIUS), t, from, end.node);
  const way = ways[id];
  if (way === undefined) continue;
  const meetCost = network.cost[meet] ?? 0;
  for (let s = 0; s <= way.length; s += 4) {
    const c = cellOf(...pointOf(way, s));
    if ((network.way[c] ?? -2) === -2)
      [network.way[c], network.s[c], network.cost[c]] = [id, s, meetCost + ((way.length - s) / ROADCELL) * 0.8];
  }
  // Its ring is on the network now, so later roads may join it.
  onNetwork(t, meetCost + (way.length / ROADCELL) * 0.8);
}

// ---- Towns grown from their squares.
const BAD = N / 8;
const bad = new Uint8Array(BAD * BAD);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    const g = kindAt(x, y);
    if (
      g === G("water") ||
      g === G("shallows") ||
      g === G("rock") ||
      g === G("face") ||
      g === G("marsh") ||
      inlandAt(x, y) < 14
    )
      bad[(y >> 3) * BAD + (x >> 3)] = 1;
  }
const isBad = (x: number, y: number): boolean =>
  x < 0 || y < 0 || x >= N || y >= N || bad[(Math.floor(y) >> 3) * BAD + (Math.floor(x) >> 3)] === 1;
const badIn = (r: Rect): boolean => {
  for (let y = r.y; y < r.y + r.h + 7; y += 8)
    for (let x = r.x; x < r.x + r.w + 7; x += 8)
      if (isBad(Math.min(x, r.x + r.w - 1), Math.min(y, r.y + r.h - 1))) return true;
  return false;
};
/** The texels wholly inside a rectangle, which a site's levelling sets to one height. */
function texelsIn(r: Rect): number[] {
  const out: number[] = [];
  for (let j = Math.ceil(r.y / HEIGHT_STEP); j < Math.floor((r.y + r.h) / HEIGHT_STEP); j++)
    for (let i = Math.ceil(r.x / HEIGHT_STEP); i < Math.floor((r.x + r.w) / HEIGHT_STEP); i++) out.push(j * Q + i);
  return out;
}
const rise = (r: Rect): number => {
  const hs = texelsIn(r).map((t) => height[t] ?? 0);
  return Math.max(...hs) - Math.min(...hs);
};
const overlaps = (a: Rect, b: Rect, m: number): boolean =>
  a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
const laid: (Omit<Site, "id" | "name"> & { readonly far: number })[] = [];
const features: Feature[] = [];
/** A town's square, its houses and its ring street, which sites keep outside. */
const taken: Rect[] = towns.map(({ square: q }) => {
  const m = RING + ROOM.road / 2 + 1;
  return { x: q.x - m, y: q.y - m, w: q.w + 2 * m, h: q.h + 2 * m };
});
/** A rectangle `w` by `h` set back `back` from a way's point on side `side`, its gate the middle of the edge facing the way. */
function facing(p: XY, heading: number, side: number, back: number, w: number, h: number): { rect: Rect; gate: XY } {
  const [nx, ny] = [-Math.sin(heading) * side, Math.cos(heading) * side];
  if (Math.abs(nx) > Math.abs(ny)) {
    const [gx, gy] = [Math.round(p[0] + Math.sign(nx) * back), Math.round(p[1])];
    return { rect: { x: nx > 0 ? gx : gx - w, y: gy - h / 2, w, h }, gate: [gx, gy] };
  }
  const [gx, gy] = [Math.round(p[0]), Math.round(p[1] + Math.sign(ny) * back)];
  return { rect: { x: gx - w / 2, y: ny > 0 ? gy : gy - h, w, h }, gate: [gx, gy] };
}
/** Whether a point is a town's to build on: within its reach, and nearer its square than any other's, the capital's counting for more. */
function owns(id: number, x: number, y: number): boolean {
  const mine = spots[id];
  if (mine === undefined) return false;
  const by = (s: Spot): number => Math.hypot(s.x - x, s.y - y) / (s.kind === "capital" ? 1.5 : 1);
  return (
    Math.hypot(mine.x - x, mine.y - y) <= mine.plan.radius * REACH &&
    spots.every((s, i) => i === id || by(mine) <= by(s))
  );
}
interface Growth {
  readonly id: number;
  readonly spot: Spot;
  count: number;
}
/** The way the land asks a street at (x, y) heading `h` to go: along its contour where it slopes, wandering a little. */
function wanted(g: Growth, x: number, y: number, h: number, length: number, seed: number): number {
  const { plan } = g.spot;
  const [gx, gy] = [
    sample(height, x + 8, y) - sample(height, x - 8, y),
    sample(height, x, y + 8) - sample(height, x, y - 8),
  ];
  const contour = Math.atan2(gx, -gy);
  const along2 = Math.abs(wrap(contour - h)) < Math.PI / 2 ? contour : contour + Math.PI;
  const steep = clamp(Math.hypot(gx, gy) * 400);
  return h + plan.follow * steep * wrap(along2 - h) + plan.wander * (noise(length / 57, seed, 11) - 0.5) * 1.2;
}
/** Where a heading `h` bending at `k` reaches after `n` tiles from (x, y). */
function ahead(x: number, y: number, h: number, k: number, n: number): XY {
  if (Math.abs(k) < 1e-9) return [x + Math.cos(h) * n, y + Math.sin(h) * n];
  return [x + (Math.sin(h + k * n) - Math.sin(h)) / k, y - (Math.cos(h + k * n) - Math.cos(h)) / k];
}
const QUARTER = Math.PI / 2;
/** The least straight run of a street before it turns again, and how far the land must ask it to turn (radians). */
const RUN = 360;
const TURN_AT = 0.9;
/**
 * A street walked out from a point in square steps: straight runs along the map's axes, where courts stand square to it,
 * joined by quarter turns where the land asks it to follow a shore, a river or a slope, and away from what is in its way.
 */
function walk(g: Growth, start: XY, heading: number, most: number, skip: Skip, bridge = 0, straightFor = 0): Piece[] {
  const { plan } = g.spot;
  const fromSquare = (px: number, py: number): number => Math.hypot(px - g.spot.x, py - g.spot.y);
  const pieces: Piece[] = [];
  let [x, y, h, turned, wet, length, run] = [start[0], start[1], heading, 0, 0, 0, 0];
  const clear = (px: number, py: number): boolean => {
    if (px < 30 || py < 30 || px > N - 30 || py > N - 30 || !owns(g.id, px, py)) return false;
    if (fromSquare(px, py) < plan.square[0] / 2 + 30) return true;
    if (taken.some((r) => px > r.x - 12 && py > r.y - 12 && px < r.x + r.w + 12 && py < r.y + r.h + 12)) return false;
    return !wayNear(
      px,
      py,
      length < 140 || fromSquare(px, py) < 350 ? 60 : STREET_GAP,
      (w, s) => ways[w]?.kind === "spur" || skip(w, s),
    );
  };
  /** Whether a piece turning by `a` over `len` tiles, and three steps on past it, is clear (and dry but for a bridge). */
  const fits = (a: number, len: number): boolean => {
    const end = ahead(x, y, h, a / len, len);
    const points = [ahead(x, y, h, a / len, len / 2), end, ...[1, 2, 3].map((m) => ahead(...end, h + a, 0, STEP * m))];
    let used = wet;
    return points.every((p) => {
      used += isBad(...p) ? STEP : 0;
      return used <= bridge && clear(...p);
    });
  };
  while (length < most) {
    const straight = (bridge > 0 && length < 240) || length < straightFor;
    const off = wrap(Math.round(h / QUARTER) * QUARTER - h);
    const dev = wrap(wanted(g, x, y, h, length, g.id * 7.3 + start[0] / 50) - h);
    const turn = (a: number): [number, number] => [a, LANE_RADIUS * Math.abs(a)];
    const options: [number, number][] = straight
      ? [[0, STEP]]
      : Math.abs(off) > 1e-6
        ? [turn(off), [0, STEP], turn(off - Math.sign(off) * QUARTER)]
        : run >= RUN && Math.abs(dev) > TURN_AT
          ? [turn(Math.sign(dev) * QUARTER), [0, STEP], turn(-Math.sign(dev) * QUARTER)]
          : [[0, STEP], turn(Math.sign(dev || 1) * QUARTER), turn(-Math.sign(dev || 1) * QUARTER)];
    const chosen = options
      .filter(([a]) => Math.abs(turned + a) <= 1.5 * QUARTER + 1e-9)
      .find(([a, len]) => fits(a, len));
    if (chosen === undefined) break;
    const [a, len] = chosen;
    if (a === 0) pieces.push({ line: [x, y, ...ahead(x, y, h, 0, len)] });
    else {
      const [side, r] = [Math.sign(a), len / Math.abs(a)];
      const a0 = h - (side * Math.PI) / 2;
      pieces.push({ arc: [x - Math.sin(h) * r * side, y + Math.cos(h) * r * side, r, a0, a0 + a] });
    }
    [x, y] = ahead(x, y, h, a / len, len);
    [h, turned, length, run, wet] = [
      h + a,
      turned + a,
      length + len,
      a === 0 ? run + len : 0,
      wet + (isBad(x, y) ? len : 0),
    ];
  }
  return pieces;
}
/** A site (or a feature of `kind`) beside a way at `s` on `side`, if one fits there. */
/** A feature of `kind` beside a way at `s` on `side`, if one fits there. */
function feature(g: Growth, way: number, s: number, side: number, kind: FeatureKind): Rect | null {
  const w = ways[way];
  if (w === undefined) return null;
  const { x, y, heading } = atS(w, s);
  const [fw, fh] = FEATURE_SIZE[kind];
  for (const back of [8, 20, 40]) {
    const { rect } = facing([x, y], heading, side, back + ROOM[w.kind] / 2, fw, fh);
    if (
      !ownsRect(g.id, rect) ||
      taken.some((t) => overlaps(rect, t, 10)) ||
      wayInRect(rect, 3) ||
      (kind !== "pond" && badIn(rect))
    )
      continue;
    features.push({ kind, ...rect });
    taken.push(rect);
    return rect;
  }
  return null;
}
const ownsRect = (id: number, r: Rect): boolean =>
  [r.x, r.x + r.w].every((x) => [r.y, r.y + r.h].every((y) => owns(id, x, y)));
const AXES: readonly XY[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
/** A site whose gate, the middle of one edge, is at `gate`, lying out from it along axis `o`. */
const outFrom = (gate: XY, o: XY): Rect =>
  o[0] === 0
    ? { x: gate[0] - SITE.w / 2, y: o[1] > 0 ? gate[1] : gate[1] - SITE.h, ...SITE }
    : { x: o[0] > 0 ? gate[0] : gate[0] - SITE.w, y: gate[1] - SITE.h / 2, ...SITE };
/** Where a court's lane leaves from: a point, the axis it runs along, how far out its first sites may start, and the join. */
interface Anchor {
  readonly x: number;
  readonly y: number;
  readonly d: XY;
  readonly starts: readonly number[];
  readonly laneFrom: number;
  readonly near: Skip;
  readonly join: () => { readonly node: number; readonly lead: XY };
}
/**
 * A court off a way at `s` on `side`: a short dead-end lane square to the map with `n` sites packed round it, a pair
 * facing each other at each step along it and one or two at its head. Laid only if every site and the lane fit.
 */
function court(g: Growth, way: number, s: number, side: number, n: number, kind: Site["kind"]): Rect[] | null {
  const w = ways[way];
  if (w === undefined || !roomAt(w, s)) return null;
  const { x, y, heading } = atS(w, s);
  const normal: XY = [-Math.sin(heading) * side, Math.cos(heading) * side];
  const out = (a: XY): number => a[0] * normal[0] + a[1] * normal[1];
  const d = AXES.reduce((a, b) => (out(b) > out(a) ? b : a));
  // Nearly square off its way, so a ride turning in or out turns no more than a corner arc takes.
  if (out(d) < 0.87) return null;
  const joinHere = (): { node: number; lead: XY } => {
    const from = joinAt(way, s);
    return { node: from.node, lead: pointOf(w, from.s) };
  };
  const nearHere: Skip = (o, os) => o === way && Math.abs(os - s) < 30;
  const starts = [ROOM[w.kind] / 2 + 8, 30, 60];
  return lay(g, { x, y, d, starts, laneFrom: 12, near: nearHere, join: joinHere }, n, kind);
}
function lay(g: Growth, a: Anchor, n: number, kind: Site["kind"]): Rect[] | null {
  const { x, y, d } = a;
  const e: XY = [-d[1], d[0]];
  const [run, across] = d[0] === 0 ? [SITE.h, SITE.w] : [SITE.w, SITE.h];
  const heads = n % 2 === 1 || n < 4 ? 1 : 2;
  const pairs = (n - heads) / 2;
  const at = (t: number, off: number): XY => [
    Math.round(x + d[0] * t + e[0] * off),
    Math.round(y + d[1] * t + e[1] * off),
  ];
  for (const start of a.starts) {
    const end = start + pairs * (run + 8) - 8;
    const plots = [
      ...Array.from({ length: pairs * 2 }, (_, i) => {
        const [t, k] = [start + Math.floor(i / 2) * (run + 8) + run / 2, i % 2 === 0 ? 1 : -1];
        const gate = at(t, k * (ROOM.lane / 2 + 6));
        return { rect: outFrom(gate, [e[0] * k, e[1] * k]), gate, t };
      }),
      ...Array.from({ length: heads }, (_, h) => {
        const gate = at(end + 8, heads === 1 ? 0 : (h === 0 ? 1 : -1) * (across / 2 + 4));
        return { rect: outFrom(gate, d), gate, t: end };
      }),
    ];
    const lane = Array.from({ length: Math.ceil(end / 6) }, (_, i): XY => [x + d[0] * i * 6, y + d[1] * i * 6]).filter(
      (_, i) => i * 6 >= a.laneFrom && i * 6 <= end,
    );
    const site = (r: Rect): boolean =>
      ownsRect(g.id, r) &&
      !taken.some((t) => overlaps(r, t, 6)) &&
      !laid.some((l) => l.town !== g.id && overlaps(r, l, APART)) &&
      !wayInRect(r, 3) &&
      !badIn(r) &&
      rise(r) <= g.spot.plan.level;
    const clear = (p: XY): boolean =>
      !isBad(...p) &&
      !taken.some((r) => overlaps({ x: p[0], y: p[1], w: 0, h: 0 }, r, 4)) &&
      !wayNear(p[0], p[1], 6, a.near);
    if (!plots.every((p) => site(p.rect)) || !lane.every(clear)) continue;
    const { node: from, lead } = a.join();
    const id = addWay("lane", [{ line: [lead[0], lead[1], x + d[0] * end, y + d[1] * end] }], g.id, from);
    const laneWay = ways[id];
    for (const { rect, gate, t } of plots) {
      const j = joinAt(id, Math.hypot(x + d[0] * t - lead[0], y + d[1] * t - lead[1]));
      const to = laneWay === undefined ? lead : pointOf(laneWay, j.s);
      const node2 = node(gate);
      addWay("spur", [{ line: [gate[0], gate[1], to[0], to[1]] }], g.id, node2, j.node);
      laid.push({
        town: g.id,
        kind,
        ...rect,
        gate: { x: gate[0], y: gate[1] },
        node: node2,
        far: Math.hypot(gate[0] - g.spot.x, gate[1] - g.spot.y),
      });
      taken.push(rect);
    }
    if (kind === "home") g.count += plots.length;
    return plots.map((p) => p.rect);
  }
  return null;
}
/** How far along a way, from `s`, rectangles beside it reach, and a little more. */
function past(w: Way, s: number, rects: readonly Rect[]): number {
  const p = atS(w, s);
  const ahead2 = (r: Rect): number[] =>
    [r.x, r.x + r.w].flatMap((cx) =>
      [r.y, r.y + r.h].map((cy) => (cx - p.x) * Math.cos(p.heading) + (cy - p.y) * Math.sin(p.heading)),
    );
  return Math.max(0, ...rects.flatMap(ahead2)) + 12;
}
/** Courts along a way, both sides, with a green, pond or copse between each, while the town wants sites. */
function courts(g: Growth, way: number, want: number, from: number, to = Infinity): void {
  const w = ways[way];
  if (w === undefined) return;
  const { plan } = g.spot;
  for (const side of [1, -1])
    for (let s = from; s < Math.min(w.length - 20, to) && g.count < want;) {
      if (!owns(g.id, ...pointOf(w, s))) {
        s += 20;
        continue;
      }
      let got: Rect[] | null = null;
      for (
        let n = Math.max(3, Math.min(want - g.count, Math.round(between(...plan.court))));
        n >= 3 && got === null;
        n--
      )
        got = court(g, way, s, side, n, "home");
      if (got === null) {
        s += 16;
        continue;
      }
      // On past the court, then past a feature if one fits.
      s += past(w, s, got);
      const gap = feature(g, way, s, side, pick(plan.gaps));
      if (gap !== null) s += past(w, s, [gap]);
    }
}
/** A way cut back to the last thing on it (or taken out when nothing is), so no street runs on to serve nothing. */
function trim(i: number): void {
  const w = ways[i];
  if (w === undefined) return;
  // Its own end counts where something else was joined there (a court laid at the very end reuses that node).
  const used = (at: number): boolean => ways.some((o, k) => k !== i && o.joins.some((j) => j.node === at));
  const last = Math.max(
    0,
    ...w.joins
      .slice(1)
      .filter((j, k) => k > 0 || used(j.node))
      .map((j) => j.s),
  );
  if (last >= w.length - 1e-9) return;
  ways[i] =
    last === 0
      ? { ...w, pieces: [], length: 0, joins: [] }
      : { ...w, pieces: cut(w.pieces, 0, last), length: last, joins: w.joins.filter((_, k) => k !== 1) };
}
spots.forEach((spot, id) => {
  const g: Growth = { id, spot, count: 0 };
  const { plan } = spot;
  const town = towns[id];
  if (town === undefined) return;
  const want = Math.round(between(...plan.homes));
  // Sites start this far along a street from the ring.
  const inner = 12;
  const ring = rings[id] ?? -1;
  // The roads in already meet the ring; new streets go out from its exits still free.
  const onRing = new Set((ways[ring]?.joins ?? []).map((j) => j.node));
  const leaving = ways.flatMap((w, i) =>
    !fixed.has(i) && w.kind !== "square" && w.joins.some((j) => onRing.has(j.node)) ? [i] : [],
  );
  const own: number[] = [];
  /** A street out of the free exit facing nearest `heading`, driven at road pace so the farthest gate stays within a minute. */
  const street = (heading: number, bridge: number): number => {
    const e = exitFor(id, heading);
    if (e === undefined) return -1;
    const run = e.diagonal ? DIAGONAL : STEP;
    const out2 = beyond(e.at, e.out, run);
    if (e.diagonal && [0.25, 0.5, 0.75, 1].some((f) => isBad(...beyond(e.at, e.out, run * f)))) return -1;
    const rest = walk(g, out2, e.out, plan.radius, noSkip, bridge);
    if (rest.length < 3) return -1;
    own.push(addWay("road", [{ line: [...e.at, ...out2] }, ...rest], id, leave(id, e)));
    return own.at(-1) ?? -1;
  };
  if (spot.kind === "harbour") {
    // The quay: straight out from the exit facing the sea into the water, a stone pier at its end.
    const seaward = unframe(frameU(spot.x, spot.y), frameV(spot.x, spot.y) - 100);
    const e = exitFor(id, Math.atan2(seaward[1] - spot.y, seaward[0] - spot.x));
    let len = 40;
    while (e !== undefined && len < 900 && inlandAt(...beyond(e.at, e.out, len)) > -50) len += 4;
    if (e !== undefined && len < 900) {
      const [ex, ey] = beyond(e.at, e.out, len);
      addWay("lane", [{ line: [e.at[0], e.at[1], ex, ey] }], id, leave(id, e));
      const [qw, qh] = FEATURE_SIZE.quay;
      features.push({ kind: "quay", x: Math.round(ex - qw / 2), y: Math.round(ey - qh / 2), w: qw, h: qh });
    }
  }
  if (spot.kind === "crossing") {
    // The crossing's first street bridges the river.
    riverNear(spot.x, spot.y);
    street(Math.atan2((water[near.k]?.y ?? 0) - spot.y, (water[near.k]?.x ?? 0) - spot.x), 90);
  }
  // A street out of every exit still free; one that finds no room (into the sea, say) leaves its exit shut.
  for (const e of (exits[id] ?? []).filter((x) => !x.used)) street(e.out, 0);
  // Roads passing through the town's ground carry courts too.
  const passing = ways.flatMap((w, i) =>
    w.kind === "road" &&
    !leaving.includes(i) &&
    !own.includes(i) &&
    Array.from({ length: Math.ceil(w.length / 50) }, (_, k) => pointOf(w, k * 50)).some((p) => owns(id, ...p))
      ? [i]
      : [],
  );
  const outposts = (at: readonly { i: number; s: number }[]): boolean =>
    at.some(
      (p) =>
        court(g, p.i, p.s, 1, OUTPOSTS, "outpost") !== null || court(g, p.i, p.s, -1, OUTPOSTS, "outpost") !== null,
    );
  // The outposts: one court of four, as far out on the town's streets as one fits.
  /** The outposts' court: at the town's edge, on a road in before its own streets; new streets for it where none has room. */
  const placeOutposts = (): void => {
    const spots2 = [...leaving, ...own, ...passing].flatMap((i) => {
      const w = ways[i];
      return w === undefined
        ? []
        : Array.from({ length: Math.floor(w.length / 20) }, (_, k) => ({
            i,
            s: k * 20,
            far: Math.hypot(pointOf(w, k * 20)[0] - spot.x, pointOf(w, k * 20)[1] - spot.y),
          }));
    });
    const edge = spots2
      .filter((p) => {
        const w = ways[p.i];
        return w !== undefined && p.s > inner && owns(id, ...pointOf(w, p.s));
      })
      // On the roads before the town's own streets, which its homes grow along; farthest first.
      .toSorted((a, b) => Number(own.includes(a.i)) - Number(own.includes(b.i)) || b.far - a.far);
    let placed = outposts(edge);
    for (let more = 0; more < 8 && !placed; more++) {
      const i = street(exitFor(id, 0)?.out ?? 0, 0);
      const w = ways[i];
      if (w !== undefined)
        placed = outposts(
          Array.from({ length: Math.floor((w.length - inner) / 20) }, (_, k) => ({ i, s: w.length - k * 20 })),
        );
    }
    if (!placed) console.warn(`seed ${SEED}: ${spot.name} has no room for its outposts' court`);
  };
  const grow = (): void => {
    // Courts on the ring first, then nearest it on every street, so the town fronts its ring and thins outward.
    courts(g, ring, want, 0);
    for (const i of [...own, ...leaving]) courts(g, i, want, inner, inner + 450);
    for (const i of [...own, ...leaving]) courts(g, i, want, inner);
    for (const i of passing) courts(g, i, want, 0);
    for (let more = 0; more < 10 && g.count < want; more++) {
      const i = street(exitFor(id, 0)?.out ?? 0, 0);
      if (i >= 0) courts(g, i, want, inner);
    }
    // Side streets off every street of the town's own, those included as they are laid.
    const trunks = [...own];
    for (let o = 0; o < trunks.length && g.count < want; o++) {
      const i = trunks[o] ?? -1;
      const w = ways[i];
      if (w === undefined) continue;
      for (let s = inner + 100; s < w.length - 100 && g.count < want; s += 80)
        for (const side of [1, -1]) {
          if (g.count >= want || !roomAt(w, s)) break;
          const pieces = walk(
            g,
            pointOf(w, s),
            atS(w, s).heading + (side * Math.PI) / 2,
            plan.radius * 0.6,
            (other, os) => other === i && Math.abs(os - s) < STREET_GAP + 60,
            0,
            STEP,
          );
          if (pieces.length < 6) continue;
          own.push(addWay("road", pieces, id, joinAt(i, s).node));
          trunks.push(own.at(-1) ?? -1);
          courts(g, own.at(-1) ?? -1, want, 20);
        }
    }
  };
  // The outposts' court at the town's edge while there is room, then homes from the square out.
  placeOutposts();
  grow();
  if (g.count < want) console.warn(`seed ${SEED}: ${spot.name} grew ${g.count} of ${want} home sites`);
  for (const i of own) trim(i);
});

// ---- The ground under what was built: features, sites levelled and cleared, squares, then the ways over all.
function flatten(r: Rect): void {
  const ts = texelsIn(r);
  const mean = ts.reduce((n, t) => n + (height[t] ?? 0), 0) / ts.length;
  for (const t of ts) height[t] = mean;
}
for (const f of features) {
  const [rows, crop] = [random() < 0.5 ? 1 : 0, Math.floor(random() * 4)];
  for (let y = f.y; y < f.y + f.h; y++)
    for (let x = f.x; x < f.x + f.w; x++) {
      const e =
        Math.hypot((x - f.x - f.w / 2) / (f.w / 2), (y - f.y - f.h / 2) / (f.h / 2)) +
        0.15 * (noise(x / 9, y / 9, 41) - 0.5);
      if (f.kind === "quay") put(x, y, G("stone"));
      else if (f.kind === "field") put(x, y, G("field"), rows | (crop << 1));
      else if (f.kind === "green" && e < 1.05) put(x, y, G("green"));
      else if (f.kind === "pond" && e < 0.75) put(x, y, G("water"), 2);
      else if (f.kind === "pond" && e < 0.95) put(x, y, G("shallows"));
      else if (f.kind === "copse" && e < 0.95) put(x, y, G("trees"), 3);
    }
}
// Each site is grass (until its woods are laid, below), and where it stands in a wood, a ragged clearing opens round it.
for (const s of laid) {
  flatten(s);
  for (let y = s.y - 34; y < s.y + s.h + 34; y++)
    for (let x = s.x - 34; x < s.x + s.w + 34; x++) {
      const out = Math.hypot(Math.max(s.x - x, 0, x - s.x - s.w + 1), Math.max(s.y - y, 0, y - s.y - s.h + 1));
      if (out === 0 || (kindAt(x, y) === G("trees") && out + 16 * noise(x / 9, y / 9, 43) < 24)) put(x, y, G("grass"));
    }
}
towns.forEach((t, i) => {
  flatten(t.square);
  for (let y = t.square.y; y < t.square.y + t.square.h; y++)
    for (let x = t.square.x; x < t.square.x + t.square.w; x++)
      put(x, y, spots[i]?.plan.paved === true ? G("stone") : G("green"));
});
// ---- The edges: each way cut at its joins.
function cut(pieces: readonly Piece[], s0: number, s1: number): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const p of pieces) {
    const len = pieceLength(p);
    const [a, b] = [Math.max(s0, at) - at, Math.min(s1, at + len) - at];
    at += len;
    if (b - a < 1e-3) continue;
    if ("line" in p) {
      const [x0, y0, x1, y1] = p.line;
      const f = (t: number): XY => [x0 + ((x1 - x0) * t) / len, y0 + ((y1 - y0) * t) / len];
      out.push({ line: [...f(a), ...f(b)] });
    } else {
      const [cx, cy, r, a0, a1] = p.arc;
      const turn = Math.sign(a1 - a0);
      out.push({ arc: [cx, cy, r, a0 + (turn * a) / r, a0 + (turn * b) / r] });
    }
  }
  return out;
}
/** Pieces made to meet exactly: each starts where the reader puts the end of the one before, the first at `from`, a last straight run at `to`. */
function chain(pieces: readonly Piece[], from: XY, to: XY): Piece[] {
  let at = from;
  return pieces.map((p, i) => {
    const last = i === pieces.length - 1;
    let q: Piece;
    if ("line" in p) q = { line: [at[0], at[1], last ? to[0] : p.line[2], last ? to[1] : p.line[3]] };
    else {
      const [cx, cy, , a0, a1] = p.arc;
      const start = Math.atan2(at[1] - cy, at[0] - cx);
      q = { arc: [cx, cy, Math.hypot(at[0] - cx, at[1] - cy), start, start + (a1 - a0)] };
    }
    const end = along({ a: 0, b: 0, kind: "lane", pieces: [q] }, pieceLength(q));
    at = [end.x, end.y];
    return q;
  });
}
const edges: Edge[] = ways.flatMap((w) => {
  const joins = w.joins.toSorted((a, b) => a.s - b.s);
  return joins.slice(1).flatMap((j, i) => {
    const from = joins[i];
    if (from === undefined || j.s - from.s < 0.01 || from.node === j.node) return [];
    return [
      {
        a: from.node,
        b: j.node,
        kind: w.kind,
        pieces: chain(cut(w.pieces, from.s, j.s), nodes[from.node] ?? O, nodes[j.node] ?? O),
      },
    ];
  });
});

// ---- What stands in the towns: at the capital the hall on its square's north side, crates and a notice board beside it,
// a great redwood at its middle; a well at every other town's; lamps at a square's corners and mouths; houses fronting
// the square and along each street to its first plot. Nothing stands on a way, a gate, a plot, a feature or another
// thing, nor where its picture would reach over a way (a trap on the road is never under a roof).
const stands: Stand[] = [];
const wayAt: { x: number; y: number; r: number }[][] = Array.from({ length: WC * WC }, () => []);
for (const e of edges)
  for (let s = 0, l = edgeLength(e); s <= l; s += 0.5) {
    const p = along(e, s);
    // A square's way paints nothing, but a trap rides it: it keeps the room of a lane.
    wayAt[clamp(Math.floor(p.y / WAYCELL), 0, WC - 1) * WC + clamp(Math.floor(p.x / WAYCELL), 0, WC - 1)]?.push({
      x: p.x,
      y: p.y,
      r: Math.max(WIDTH[e.kind], WIDTH.lane) / 2 + 1,
    });
  }
const WET = new Set(["water", "shallows", "marsh", "rock", "face"].map((g) => G(g as Ground)));
function fits(r: Rect, reach: number, inSquare: boolean): boolean {
  const pic = { x: r.x, y: r.y - reach, w: r.w, h: r.h + reach };
  if (r.x < 1 || r.y - reach < 1 || r.x + r.w > N - 1 || r.y + r.h > N - 1) return false;
  for (let j = Math.floor((pic.y - 4) / WAYCELL); j <= (pic.y + pic.h + 4) / WAYCELL; j++)
    for (let i = Math.floor((pic.x - 4) / WAYCELL); i <= (pic.x + pic.w + 4) / WAYCELL; i++)
      for (const p of wayAt[clamp(j, 0, WC - 1) * WC + clamp(i, 0, WC - 1)] ?? [])
        if (p.x > pic.x - p.r && p.x < pic.x + pic.w + p.r && p.y > pic.y - p.r && p.y < pic.y + pic.h + p.r)
          return false;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (WET.has(kindAt(x, y))) return false;
  return (
    !laid.some((l) => overlaps(r, l, 1)) &&
    !features.some((f) => overlaps(r, f, 1)) &&
    !stands.some((o) => overlaps(r, o, 1)) &&
    (inSquare || !towns.some((t) => overlaps(r, t.square, 0)))
  );
}
function stand(kind: StandKind, x: number, y: number, look = 0, inSquare = false): boolean {
  const { w, h, reach } = STAND[kind];
  const r = { x: Math.round(x), y: Math.round(y), w, h };
  if (!fits(r, reach, inSquare)) return false;
  stands.push({ kind, ...r, look });
  return true;
}
const HOUSE = STAND.house;
const clay = (x: number, y: number): void => {
  const at = { x, y, w: 1, h: 1 };
  if (!laid.some((l) => overlaps(l, at, 0)) && !features.some((f) => overlaps(f, at, 0))) put(x, y, G("clay"));
};
const looks = (x: number, y: number): number => Math.floor(hash(x, y, 61) * 3);
/** A house, or a shed where no house fits. */
const home = (x: number, y: number): boolean => stand("house", x, y, looks(x, y)) || stand("shed", x + 0.5, y + 1, 0);
towns.forEach((t, id) => {
  const q = t.square;
  const [cx, cy] = [q.x + q.w / 2, q.y + q.h / 2];
  if (t.kind === "capital") {
    stand("redwood", cx - 1, cy - 1, 0, true);
    stand("hall", cx - 2, q.y - 1 - STAND.hall.h);
    stand("crates", cx + 3, q.y - 2);
    stand("board", cx - 5, q.y - 2);
  } else stand("well", cx - 1, cy - 1, 0, true);
  for (const [x, y] of [
    [q.x - 2, q.y - 2],
    [q.x + q.w + 1, q.y - 2],
    [q.x - 2, q.y + q.h + 1],
    [q.x + q.w + 1, q.y + q.h + 1],
  ] as const)
    stand("lamp", x, y);
  const open2 = mouths[id] ?? [];
  for (const m of open2) {
    const across = Math.abs(Math.cos(m.out)) > 0.5;
    const out = beyond(m.at, m.out, 2);
    for (const k of [-1, 1])
      for (const d of [4, 5, 6])
        if (
          across
            ? stand("lamp", out[0] - 0.5, m.at[1] + k * d - 0.5)
            : stand("lamp", m.at[0] + k * d - 0.5, out[1] - 0.5)
        )
          break;
  }
  // Houses fronting the square: north and south in rows, west and east in columns, a tile between each.
  for (let x = q.x; x + HOUSE.w <= q.x + q.w; x += HOUSE.w + 1) {
    home(x, q.y - 1 - HOUSE.h);
    home(x, q.y + q.h + 1);
  }
  for (let y = q.y; y + HOUSE.h <= q.y + q.h; y += HOUSE.h + 1) {
    home(q.x - 1 - HOUSE.w, y);
    home(q.x + q.w + 1, y);
  }
  // Along each way out of a mouth, both sides, until its first plot.
  for (const m of open2) {
    const i = ways.findIndex(
      (w) => w.kind !== "square" && (w.joins[0]?.node === m.node || w.joins.at(-1)?.node === m.node),
    );
    const w = ways[i];
    if (w === undefined) continue;
    const fromMouth = (d: number): { x: number; y: number; heading: number } => {
      const p = atS(w, w.joins[0]?.node === m.node ? d : w.length - d);
      return w.joins[0]?.node === m.node ? p : { ...p, heading: p.heading + Math.PI };
    };
    const room = WIDTH[w.kind] / 2 + 1;
    for (const k of [-1, 1])
      for (let d = RING + 1; d < Math.min(w.length, 120); d += 1) {
        const p = fromMouth(d);
        if (laid.some((l) => overlaps(l, { x: p.x, y: p.y, w: 0, h: 0 }, 12))) break;
        const [nx, ny] = [-Math.sin(p.heading) * k, Math.cos(p.heading) * k];
        const [x, y] =
          Math.abs(nx) > Math.abs(ny)
            ? [nx > 0 ? p.x + room : p.x - room - HOUSE.w, p.y - HOUSE.h / 2]
            : [p.x - HOUSE.w / 2, ny > 0 ? p.y + room + HOUSE.reach : p.y - room - HOUSE.h];
        if (home(x, y)) d += (Math.abs(nx) > Math.abs(ny) ? HOUSE.h : HOUSE.w) + 1;
      }
  }
  // The ground of the town, under and between its houses, is the packed clay of its yards, not grass.
  for (let y = q.y - RING; y < q.y + q.h + RING; y++)
    for (let x = q.x - RING; x < q.x + q.w + RING; x++)
      if (x < q.x || y < q.y || x >= q.x + q.w || y >= q.y + q.h) clay(x, y);
});
for (const o of stands)
  if (o.kind === "house" || o.kind === "shed")
    for (let y = o.y - 2; y < o.y + o.h + 2; y++) for (let x = o.x - 2; x < o.x + o.w + 2; x++) clay(x, y);

// Each way is painted on the centre line the graph publishes (`edges`): in every column it crosses, the `WIDTH` tiles
// whose middles lie nearest its line (in every row, where it runs nearer north and south), so a way is one width all
// along, centred within half a tile. A stretch ends square, at a gate or a square's side; where ways meet, a round
// fills the corner, but not at a square's mouth, which stays clean paving. A square's way paints nothing.
const PAINT_STEP = 0.1;
/** |cos| − |sin| of a heading within which (about 3° of the diagonal) a way is painted by columns and rows both. */
const DIAGONAL_BAND = Math.SQRT2 * Math.sin((3 * Math.PI) / 180);
const pave = (x: number, y: number): void => {
  const was = kindAt(x, y);
  if (was !== G("road")) put(x, y, G("road"), was === G("water") || was === G("shallows") ? 1 : 0);
};
const meets = new Map<number, number>();
for (const e of edges) for (const n of [e.a, e.b]) meets.set(n, (meets.get(n) ?? 0) + (e.kind === "square" ? 99 : 1));
for (const e of edges) {
  const wide = WIDTH[e.kind];
  if (wide === 0) continue;
  const length = edgeLength(e);
  // Each column (or row) the way crosses, painted once for each time it crosses, from the point nearest where the line
  // crosses its middle; within a few degrees of the diagonal by columns and rows both, so a bend crossing it has no seam.
  const runs = [true, false].map((flat) => ({ flat, c: NaN, best: Infinity, first: 0 }));
  const flush = (r: (typeof runs)[number]): void => {
    if (r.best <= PAINT_STEP / 2 + 1e-9)
      for (let k = r.first; k < r.first + wide; k++)
        if (r.flat) pave(r.c, k);
        else pave(k, r.c);
    [r.c, r.best] = [NaN, Infinity];
  };
  for (let k = 0; k <= Math.ceil(length / PAINT_STEP); k++) {
    const p = along(e, Math.min(k * PAINT_STEP, length));
    const [tx, ty] = [Math.cos(p.heading), Math.sin(p.heading)];
    const lean = Math.abs(tx) - Math.abs(ty);
    for (const r of runs) {
      if (r.flat ? lean < -DIAGONAL_BAND : lean > DIAGONAL_BAND) {
        flush(r);
        continue;
      }
      const [c, at, t, u] = r.flat ? [Math.floor(p.x), p.x, tx, ty] : [Math.floor(p.y), p.y, ty, tx];
      if (c !== r.c) flush(r);
      const off = Math.abs((c + 0.5 - at) / t);
      if (off < r.best)
        [r.c, r.best, r.first] = [c, off, Math.floor((r.flat ? p.y : p.x) + ((c + 0.5 - at) * u) / t - wide / 2 + 0.5)];
    }
  }
  for (const r of runs) flush(r);
  for (const n of [e.a, e.b]) {
    const at = nodes[n] ?? O;
    const meet = meets.get(n) ?? 0;
    if (meet > 1 && meet < 99)
      for (let y = Math.floor(at[1] - wide / 2); y <= at[1] + wide / 2; y++)
        for (let x = Math.floor(at[0] - wide / 2); x <= at[0] + wide / 2; x++)
          if (Math.hypot(x + 0.5 - at[0], y + 0.5 - at[1]) < wide / 2 - 0.5) pave(x, y);
  }
}

// ---- Names: a site's from what lies round it, none twice.
const WORDS: Record<"water" | "wood" | "rock" | "sand" | "open", readonly [string, string]> = {
  water: [
    "Heron Otter Mill Reed Willow Alder Kingfisher Still Swan Ferry",
    "Bank Ford Reach Bend Pool Mere Water Brook",
  ],
  wood: [
    "Oak Ash Birch Elm Hazel Alder Rowan Beech Holly Yew Dark Deep Old Green",
    "Wood Copse Grove Holt Spinney Shaw Hurst Thicket",
  ],
  rock: ["Grey Stony Flint Raven Hawk Windy High Rough", "Crag Scar Tor Edge Stones Knoll Rocks"],
  sand: ["Pale Sandy Yellow Golden Bright Wide", "Sands Dunes Links Shore"],
  open: [
    "Long Broad Little High Low Green Fair Old Windy Sunny Still Bright Oak Ash Birch Elm Hazel Rowan Fox Hare Lark Wren Owl Raven Badger Kestrel Linnet Thrush Robin Finch",
    "Field Lea Meadow Green Close Croft Acre Rise Down Hill End Lane",
  ],
};
const used = new Set(spots.map((t) => t.name));
const sites: Site[] = laid.map((l, id) => {
  const s = { town: l.town, kind: l.kind, x: l.x, y: l.y, w: l.w, h: l.h, gate: l.gate, node: l.node };
  const seen = new Map<number, number>();
  for (let y = s.y - 60; y < s.y + s.h + 60; y += 4)
    for (let x = s.x - 60; x < s.x + s.w + 60; x += 4)
      if (x >= 0 && y >= 0 && x < N && y < N) seen.set(kindAt(x, y), (seen.get(kindAt(x, y)) ?? 0) + 1);
  const all = [...seen.values()].reduce((a, b) => a + b, 0);
  const share = (...g: number[]): number => g.reduce((n, k) => n + (seen.get(k) ?? 0), 0) / all;
  const character =
    share(G("water"), G("shallows")) > 0.04
      ? "water"
      : share(G("sand")) > 0.08
        ? "sand"
        : share(G("rock"), G("face"), G("stone")) > 0.1
          ? "rock"
          : share(G("trees")) > 0.25
            ? "wood"
            : "open";
  const [before, after] = WORDS[character].map((words) => words.split(" "));
  let name = "";
  for (let k = 0; name === "" || used.has(name) || name.split(" ")[0] === name.split(" ")[1]; k++)
    name = `${before?.[Math.floor(hash(id, k, 41) * before.length)]} ${after?.[Math.floor(hash(id, k, 43) * after.length)]}`;
  used.add(name);
  return Object.assign({ id, name }, s);
});

// A free plot is woodland, as a member's land is until they clear it: inside its fence, the wood of its town (the
// hills' pine, the harbour's wet wood, the wood-edge's old wood, broadleaf elsewhere), with a verge of grass so plots
// read apart and its gate stays clear. Laid after the names, which go by the open ground round a site.
const WOOD: Readonly<Record<TownKind, number>> = {
  capital: 0,
  crossing: 0,
  harbour: 2,
  "wood-edge": 3,
  hills: 1,
  open: 0,
};
const VERGE = 3;
for (const s of laid) {
  const wood = WOOD[spots[s.town]?.kind ?? "open"];
  for (let y = s.y + VERGE; y < s.y + s.h - VERGE; y++)
    for (let x = s.x + VERGE; x < s.x + s.w - VERGE; x++) put(x, y, G("trees"), wood | ((wood === 2 ? 2 : 0) << 2));
}

// ---- PNG, 8-bit grey; each row filtered against the row above, which is most of what keeps the file small.
const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  let c = 0xffffffff;
  for (const b of out.subarray(4, 8 + data.length)) c = (CRC[(c ^ b) & 255] ?? 0) ^ (c >>> 8);
  view.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}
function png(side: number, grey: Uint8Array): Uint8Array {
  const raw = new Uint8Array((side + 1) * side);
  for (let y = 0; y < side; y++) {
    raw[y * (side + 1)] = 2;
    for (let x = 0; x < side; x++)
      raw[y * (side + 1) + 1 + x] = ((grey[y * side + x] ?? 0) - (y > 0 ? (grey[(y - 1) * side + x] ?? 0) : 0)) & 255;
  }
  const head = new Uint8Array(13);
  new DataView(head.buffer).setUint32(0, side);
  new DataView(head.buffer).setUint32(4, side);
  head[8] = 8;
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

// Only the nodes something uses, renumbered.
const usedNodes = [
  ...new Set([...edges.flatMap((e) => [e.a, e.b]), ...towns.map((t) => t.node), ...sites.map((s) => s.node)]),
].toSorted((a, b) => a - b);
const renumber = new Map(usedNodes.map((n, i) => [n, i]));
const to = (n: number): number => renumber.get(n) ?? -1;
const file: WorldFile = {
  size: SIZE,
  nodes: usedNodes.map((n) => nodes[n] ?? O),
  edges: edges.map((e) => ({ ...e, a: to(e.a), b: to(e.b) })),
  towns: towns.map((t) => ({ ...t, node: to(t.node) })),
  sites: sites.map((s) => ({ ...s, node: to(s.node) })),
  features,
  stands,
};
// One edge, town, site or feature a line, so a change to the country reads as a change to the things it changed.
const lines = Object.entries(file).map(
  ([k, v]) =>
    `"${k}": ${Array.isArray(v) ? `[\n${v.map((i) => JSON.stringify(i)).join(",\n")}\n]` : JSON.stringify(v)}`,
);
const text = `{\n${lines.join(",\n")}\n}\n`;
// Timed as a player is told: a ride from the capital's square to each gate.
const made = readWorld(text);
const lost = file.sites.filter((s) => reach(made, file.towns[0]?.node ?? 0).seconds[s.node] === Infinity);
if (lost.length > 0)
  throw new Error(
    `seed ${SEED}: no way to ${lost.map((s) => `${s.name} (${towns[s.town]?.name}, ${s.kind})`).join(", ")}`,
  );
const times = file.sites.map((s) => seconds(made, go(made, file.towns[0]?.node ?? 0, s.node, 0)));
const slowest = Math.max(...times);
const late = file.sites.filter((_, i) => (times[i] ?? Infinity) > 60);
if (late.length > 0)
  console.warn(
    `seed ${SEED}: ${late.length} gates over a minute, in ${[...new Set(late.map((s) => towns[s.town]?.name))].join(", ")}`,
  );
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "world.json"), text);
writeFileSync(join(OUT, "ground.png"), png(N, ground));
writeFileSync(
  join(OUT, "height.png"),
  png(
    Q,
    Uint8Array.from(height, (h) => Math.round(clamp(h) * 255)),
  ),
);
const homes = sites.filter((s) => s.kind === "home").length;
console.log(
  `seed ${SEED}: ${towns.map((t) => `${t.name} (${t.kind}) ${sites.filter((s) => s.town === t.id && s.kind === "home").length}`).join(", ")}; ${homes} home sites, ${sites.length - homes} outposts, ${features.length} features, ${file.nodes.length} nodes, ${edges.length} edges; farthest gate ${slowest.toFixed(1)} s`,
);
