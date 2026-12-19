/**
 * Guild City grew west from the redwood. Its old trade roads, the town's node and every estate are fixed.
 * These are walking streets and buildings on public ground. Nothing here changes a cart edge or an address.
 * Coordinates in the survey below are measured from the redwood. The finished lots use country tiles.
 */
import {
  addresses,
  civic,
  frontage,
  frontOf,
  isStore,
  shopsOf,
  type Store,
  type Use,
  uses,
  workshop,
} from "@sequoia-leaf/core/places.ts";
export { STORES, type Store, type Use } from "@sequoia-leaf/core/places.ts";
import { approachRoads, type HighStreet, trace } from "./high-street.ts";
import { bends, type Diversion, regradeRoads } from "./lanes.ts";
import type { RegionFile } from "./regions.ts";
import { type District, type Point, type Rect, SIZE, STAND, type Stand, type Town, TOWN_KINDS } from "./world.ts";

export const REDWOOD = { x: 2016, y: 1824 };
export const WEST_GATE = { x: REDWOOD.x - 51, y: REDWOOD.y - 8 };

export interface Building extends Rect {
  readonly town?: number;
  readonly use: Use;
  readonly ward: number;
  readonly look: number;
  readonly floors: number;
  readonly stage: number;
}
export type Shop = Building & { readonly use: Store };
export const shop = (lot: Building): lot is Shop => isStore(lot.use);
export function elevation(l: Building) {
  const w = l.w * 16;
  const f = frontOf(l.use);
  const trade = shop(l);
  const base = trade ? 39 : 31;
  const row = trade ? 24 : 21;
  const lift = base + (l.floors - 1) * row;
  const height = trade ? 34 : 24;
  const start = f.wing === "left" ? 22 : 0;
  const end = f.wing === "right" ? w - Math.round(w * 0.23) : w;
  const peak = lift + height;
  const chimney = f.flue ? Math.floor(w * f.flue) : start + Math.floor((end - start) * 0.18);
  return { start, end, base, row, lift, height, peak, chimney };
}

export function facadeBounds(l: Building): Rect {
  const at = door(l);
  const detached = frontOf(l.use).detached;
  const w = detached ? 42 + (l.look % 2) * 8 : l.w * 16 + 24;
  const h = detached ? 46 : elevation(l).peak + 13;
  return { x: at.x - w / 32, y: at.y - h / 16, w: w / 16, h: h / 16 };
}

export const door = (lot: Rect): Point => ({ x: lot.x + lot.w / 2, y: lot.y + lot.h });
export const WARDS = [
  { name: "West Gate", x: -51, y: -8 },
  { name: "Guild Green", x: 0, y: 0 },
  { name: "The Spindles", x: -146, y: -44 },
  { name: "Orchard Hill", x: -118, y: -128 },
  { name: "Kiln Bank", x: -224, y: 95 },
  { name: "South Steps", x: -46, y: 78 },
  { name: "Bell Lane", x: 97, y: -16 },
  { name: "High Common", x: -217, y: -275 },
  { name: "Wainwood", x: -369, y: 334 },
] as const;

export function wardAt(x: number, y: number): number {
  let nearest = Infinity;
  let ward = 0;
  for (const [i, w] of WARDS.entries()) {
    const d = (x - REDWOOD.x - w.x) ** 2 + (y - REDWOOD.y - w.y) ** 2;
    if (d < nearest) {
      nearest = d;
      ward = i;
    }
  }
  return ward;
}

// A walking street's stone in the country's drawing. The saved region never gets this detail.
export const SETTS = 0xf3;
export const PAVEMENT = 0xe3;
export const VERGE = 0xd0;
export const CITY_STAGES = [0, 3, 12, 36] as const;
export const cityStage = (orders: number): number => CITY_STAGES.findLastIndex((n) => n <= orders);

type Course = readonly (readonly [number, number])[];
// The old west road, green, hill, and branches out to the common and the wood. Houses find their own
// frontages along these and their side streets. Paired ways give walkers a second way out of each quarter.
const WAYS: readonly Course[] = [
  [
    [-22, 5],
    [-50, 5],
    [-82, 5],
    [-110, 13],
    [-131, 27],
    [-161, 32],
    [-195, 25],
    [-228, 30],
    [-242, 53],
    [-231, 80],
    [-214, 98],
    [-214, 132],
    [-239, 157],
    [-249, 188],
    [-253, 212],
    [-270, 247],
    [-290, 280],
    [-328, 299],
    [-369, 334],
    [-405, 349],
    [-450, 344],
    [-487, 357],
  ],
  [
    [-76, 5],
    [-77, -15],
    [-94, -35],
    [-142, -40],
    [-167, -52],
    [-203, -62],
    [-227, -56],
    [-244, -39],
    [-241, -5],
    [-228, 30],
  ],
  [
    [-25, -5],
    [-42, -25],
    [-76, -34],
    [-94, -35],
    [-111, -63],
    [-111, -93],
    [-118, -123],
    [-144, -133],
  ],
  [
    [-35, -22],
    [-37, -58],
    [-60, -78],
    [-86, -83],
    [-111, -93],
    [-139, -87],
    [-151, -58],
    [-142, -40],
    [-149, -18],
    [-166, 0],
    [-161, 32],
    [-142, 56],
    [-145, 87],
    [-166, 111],
    [-187, 129],
    [-214, 132],
  ],
  [
    [-97, 9],
    [-118, -9],
    [-149, -18],
    [-188, -18],
    [-209, -6],
    [-241, -5],
  ],
  [
    [-189, -56],
    [-188, -18],
    [-193, 8],
    [-195, 25],
    [-182, 55],
    [-189, 81],
    [-214, 98],
    [-240, 110],
    [-252, 139],
    [-239, 157],
  ],
  [
    [-242, 53],
    [-218, 56],
    [-182, 55],
    [-142, 56],
    [-122, 69],
    [-85, 70],
    [-62, 57],
    [-33, 50],
    [0, 62],
    [25, 61],
    [37, 45],
    [35, 18],
    [42, 5],
  ],
  [
    [-132, 27],
    [-112, 39],
    [-83, 34],
    [-60, 23],
    [-30, 29],
    [-16, 44],
    [-22, 74],
    [-46, 78],
    [-87, 95],
    [-129, 91],
    [-145, 87],
  ],
  [
    [-25, 5],
    [-42, 12],
    [-60, 23],
    [-62, 57],
    [-46, 78],
    [-31, 93],
    [-4, 104],
    [21, 91],
    [25, 61],
  ],
  [
    [25, 5],
    [52, 5],
    [77, 4],
    [97, -7],
    [119, -31],
    [144, -42],
    [164, -31],
    [155, -13],
    [130, -14],
    [97, -7],
  ],
  [
    [25, -9],
    [40, -27],
    [64, -33],
    [89, -26],
    [97, -7],
    [83, 10],
    [66, 29],
    [35, 18],
  ],
  [
    [-204, -62],
    [-231, -88],
    [-257, -105],
    [-267, -139],
    [-254, -167],
    [-222, -201],
    [-213, -241],
    [-217, -275],
    [-243, -297],
    [-278, -304],
    [-315, -322],
    [-336, -354],
  ],
  [
    [-243, -39],
    [-256, -75],
    [-257, -105],
  ],
  [
    [-213, -241],
    [-183, -259],
    [-150, -267],
    [-132, -296],
    [-158, -321],
    [-195, -326],
    [-217, -275],
    [-251, -257],
    [-288, -263],
    [-300, -283],
    [-278, -304],
  ],
  [
    [-249, 188],
    [-261, 214],
    [-278, 234],
    [-290, 280],
    [-323, 275],
    [-360, 286],
    [-385, 306],
    [-405, 349],
    [-434, 371],
    [-476, 390],
    [-510, 380],
    [-487, 357],
  ],
  [
    [-360, 286],
    [-369, 334],
    [-348, 359],
    [-350, 389],
    [-379, 410],
    [-420, 410],
    [-434, 371],
  ],
];

const greenTile = (x: number, y: number) => (y + REDWOOD.y) * SIZE + x + REDWOOD.x;
const groundKind = (b: number | undefined) => (b ?? 4) & 15;

/** The old market keeps its node, pitches and delivery road. The flags have worn away
 * between the stalls and around the roots. Three well-used walks cross the green. */
function guildGreen(ground: Uint8Array, sites: Uint8Array): void {
  for (let j = -19; j < 20; j++)
    for (let i = -23; i < 24; i++) {
      const n = greenTile(i, j);
      const kind = groundKind(ground[n]);
      if (sites[n] || (kind !== 0 && kind !== 3 && kind !== 12)) continue;
      const x = i + 0.5,
        y = j + 0.5;
      const wobble = Math.sin(x * 0.67 + y * 0.28) * 0.48 + Math.cos(x * 0.26 - y * 0.46) * 0.33;
      const circle = Math.abs(Math.hypot(x * 0.78, y) - 7.2) - 1.75;
      const west = Math.abs(y - 4.9 - Math.sin(x * 0.32) * 1.32) - 1.9;
      const hall = Math.abs(x + Math.sin(y * 0.48) * 1.35) - (y < -7 ? 2.45 : 1.65);
      const gate = Math.abs(y + 5.2 + Math.sin(x * 0.23) * 2.1) - 1.25;
      const walk = Math.min(circle, west, gate, y < -4 || y > 4 ? hall : Infinity) + wobble;
      const roots = Math.hypot(x * 0.68, y - 0.5) + wobble;
      if (roots > 3 && walk < 0.65) ground[n] = walk < -0.45 ? SETTS : PAVEMENT;
      else if (kind === 3 || (Math.abs(x) < 22 && Math.abs(y) < 17)) ground[n] = VERGE;
    }
}

/** First-region worker to page. Eight small numbers a lot, no DOM or generated terrain on the main thread. */
export function unpackCity(bytes: Int16Array | readonly number[]): Building[] {
  const lots: Building[] = [];
  for (let k = 0; k + 7 < bytes.length; k += 8) {
    const use = uses[bytes[k + 4] ?? -1];
    if (use)
      lots.push({
        x: bytes[k] ?? 0,
        y: bytes[k + 1] ?? 0,
        w: bytes[k + 2] ?? 0,
        h: bytes[k + 3] ?? 0,
        use,
        ward: bytes[k + 5] ?? 0,
        look: bytes[k + 6] ?? 0,
        stage: (bytes[k + 7] ?? 0) >> 4,
        floors: (bytes[k + 7] ?? 0) & 15,
      });
  }
  return lots;
}

const ACROSS = 256;
const AROUND = ACROSS / 2;
const ROAD = 5;
const paving = [ROAD, SETTS, PAVEMENT, VERGE, 0] as const;
const middleOf = ({ square: q }: Town): Point => ({ x: q.x + Math.floor(q.w / 2), y: q.y + Math.floor(q.h / 2) });

function meadowEdges(
  land: Uint8Array,
  plots: Uint8Array,
  stride: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const edges: number[] = [];
  for (let y = Math.max(3, y0); y < y1 && y < stride - 3; y++)
    for (let x = Math.max(3, x0); x < x1 && x < stride - 3; x++) {
      const k = x + y * stride;
      if (plots[k] || groundKind(land[k]) !== 1) continue;
      let woods = 0,
        edge = false;
      for (let b = -3; b <= 3; b++)
        for (let a = -3; a <= 3; a++) {
          const t = land[k + a + b * stride];
          if (groundKind(t) === 1) woods++;
          if (t === PAVEMENT || t === VERGE || t === SETTS || groundKind(t) === ROAD) edge = true;
        }
      if (edge && woods < 28) edges.push(k);
    }
  for (const k of edges) land[k] = 0;
}

export function marketLanes(
  street: HighStreet,
  ground: Uint8Array,
  sites: Uint8Array,
  stride: number,
  left = 0,
  top = 0,
) {
  const t = street.town,
    q = t.square,
    c = middleOf(t);
  const a = (x: number, y: number) => (y - top) * stride + x - left;
  const rx = q.w / 2 + 12,
    ry = q.h / 2 + 12;
  for (let dy = -ry; dy < ry; dy++)
    for (let dx = -rx; dx < rx; dx++) {
      const i = a(c.x + dx, c.y + dy),
        k = groundKind(ground[i]);
      if (sites[i]) continue;
      if (k === 5 && ![1, 2].includes((ground[i] ?? 0) >> 4)) ground[i] = 0;
      if (
        t.kind === "capital" ||
        Math.abs(dx + 0.5) > q.w / 2 ||
        Math.abs(dy + 0.5) > q.h / 2 ||
        !(k === 12 || ground[i] === 3)
      )
        continue;
      const wave = Math.sin((dx + dy) * 0.51 + t.id) * 0.7 + Math.sin(dy * 0.96 + t.id * 0.4) * 0.36;
      const u = dx + 0.5,
        v = dy + 0.5;
      const crossing = Math.hypot((u + 2.6 * Math.cos(t.id)) * 0.69, v - 2.6) - 3.4;
      const bank = Math.abs(u + v * 0.78 - 1.6 * Math.sin(t.id)) - 1.4;
      const d = Math.min(crossing, v < 3 ? bank : Infinity) + wave;
      ground[i] = d < -0.54 ? SETTS : d < 0.22 ? PAVEMENT : VERGE;
    }
  trace(street, (x, y, d, through) => {
    const i = a(x, y),
      g = ground[i] ?? 4;
    if (sites[i] || [4, 7, 8, 10].includes(groundKind(g))) return;
    if (through && d <= 1.09) {
      ground[i] = 53;
      return;
    }
    if (groundKind(g) === 5) return;
    const wear = d + 0.26 * Math.sin(x * 1.07 + y * 0.29) + 0.32 * Math.cos(y * 0.87 - x * 0.26);
    if (wear < 1.17) ground[i] = SETTS;
    else if (wear < 1.85 && g !== SETTS) ground[i] = PAVEMENT;
  });
  const x = c.x - left,
    y = c.y - top;
  if (stride === SIZE) meadowEdges(ground, sites, stride, x - rx - 7, y - ry - 7, x + rx + 7, y + ry + 7);
}

export interface StreetPlan {
  left: number;
  top: number;
  changes: readonly Diversion[];
  streets: readonly HighStreet[];
}
export function streetsOf(file: RegionFile): StreetPlan {
  return {
    left: file.at[0],
    top: file.at[1],
    changes: bends(file),
    streets: file.towns.map((town) => ({
      town,
      lanes: town.district ? [] : approachRoads(file, town).lanes,
    })),
  };
}
export function surfaceRoads(plan: StreetPlan, ground: Uint8Array, sites: Uint8Array, size: number) {
  regradeRoads(plan.changes, ground, sites, size, plan.left, plan.top);
}
export function surfaceStreets(
  { streets, left, top }: StreetPlan,
  ground: Uint8Array,
  sites: Uint8Array,
  size: number,
) {
  for (const street of streets) {
    const { town } = street;
    if (!town.district) marketLanes(street, ground, sites, size, left, top);
    else
      paveTown(town, (x, y, code) => {
        if (x < left || y < top || x >= left + size || y >= top + size) return;
        const i = (y - top) * size + x - left;
        if (code !== ROAD || groundKind(ground[i]) !== ROAD) ground[i] = code === ROAD ? 53 : code;
      });
  }
}
export function townLots(town: Town): Building[] {
  if (!town.district) return [];
  const { x, y } = middleOf(town);
  const lots = unpackCity(town.district.lots);
  for (const l of lots) Object.assign(l, { x: x + l.x, y: y + l.y, town: town.id });
  return lots;
}

export function paveTown(town: Town, put: (x: number, y: number, ground: number) => void): void {
  if (!town.district) return;
  const { x, y } = middleOf(town);
  for (const band of town.district.paths) {
    const first = band & 0xffff,
      n = (band >>> 16) & 255;
    const colour = paving[band >>> 24];
    if (colour === undefined) continue;
    const left = x - AROUND + (first % ACROSS);
    const top = y - AROUND + Math.floor(first / ACROSS);
    for (let i = 0; i < n; i++) put(left + i, top, colour);
  }
}

export function replacedStand(t: Town, s: Stand) {
  const q = t.square;
  return (
    (s.kind === "house" || s.kind === "shed" || s.kind === "crates" || s.kind === "lamp") &&
    s.x - 10 < q.x + q.w &&
    s.x + s.w + 10 > q.x &&
    s.y - 10 < q.y + q.h &&
    s.y + s.h + 10 > q.y
  );
}
function plantStreets(town: Town, land: Uint8Array, plots: Uint8Array, seed: number) {
  const anchors: number[] = [];
  const beds: number[] = [];
  const canopy = new Uint8Array(land.length);
  const wood = town.kind === "wood-edge";
  const high = town.kind === "hills";
  const roll = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  for (let k = 0; k < land.length; k++) {
    if (land[k] === PAVEMENT || land[k] === SETTS) anchors.push(k);
  }
  function plant(x: number, y: number, low: boolean) {
    if (x < 8 || y < 8 || x >= ACROSS - 8 || y >= ACROSS - 8) return;
    if (Math.abs(x - AROUND) < town.square.w / 2 + 1 && Math.abs(y - AROUND) < town.square.h / 2 + 3) return;
    const k = x + y * ACROSS,
      g = groundKind(land[k]);
    if (canopy[k] || (g !== 0 && g !== 2 && g !== 12) || land[k] === VERGE) return;
    const width = low ? 1 : 2,
      rise = low ? 2 : 5;
    for (let b = -rise; b <= 1; b++)
      for (let a = -width; a <= width; a++) {
        const i = k + b * ACROSS + a,
          h = land[i];
        if (plots[i] || h === VERGE || h === PAVEMENT || h === SETTS || groundKind(h) === ROAD) return;
        if (!low && b < 0 && groundKind(h) === 1) return;
      }
    const tall = roll() < (high ? 0.68 : wood ? 0.27 : 0.1);
    const look = low ? 6 + Math.floor(roll() * 3) : tall ? 4 + Math.floor(roll() * 2) : Math.floor(roll() * 4);
    beds.push(k | (look << 16));
    const gap = low ? 1 : 2;
    for (let j = -gap; j <= gap; j++) canopy.fill(1, k + j * ACROSS - gap, k + j * ACROSS + gap + 1);
  }
  const count = wood ? 440 : 365;
  for (let i = 0; i < count; i++) {
    const anchor = anchors[Math.floor(roll() * anchors.length)];
    if (anchor === undefined) break;
    const theta = roll() * Math.PI * 2;
    const distance = 2.6 + roll() * 13.8;
    const x = (anchor % ACROSS) + Math.cos(theta) * distance;
    const y = Math.floor(anchor / ACROSS) + Math.sin(theta) * distance;
    const n = 2 + Math.floor(roll() * 5);
    for (let j = 0; j < n; j++)
      plant(Math.round(x + (roll() - 0.5) * 8), Math.round(y + (roll() - 0.5) * 6), roll() < 0.33);
  }
  return beds;
}
export function townGardens(town: Town): Stand[] {
  const c = middleOf(town);
  return (town.district?.beds ?? []).map((bed) => {
    const i = bed & 65535,
      look = bed >>> 16,
      kind = look < 6 ? "grove" : "stock";
    const { w, h } = STAND[kind];
    const x = c.x - AROUND + (i % ACROSS),
      y = c.y - AROUND + Math.floor(i / ACROSS);
    return { kind, x: x + 0.5 - w / 2, y: y + 1 - h, w, h, look };
  });
}
export function layTown(
  town: Town,
  file: RegionFile,
  ground: Uint8Array,
  sites: Uint8Array,
  seed = town.id * 179,
): District {
  const c = middleOf(town);
  const x0 = c.x - file.at[0] - AROUND,
    y0 = c.y - file.at[1] - AROUND;
  const land = new Uint8Array(ACROSS * ACROSS).fill(4);
  const plots = new Uint8Array(land.length);
  for (let j = 0; j < ACROSS; j++) {
    if (y0 + j < 0 || y0 + j >= file.size) continue;
    const a = (y0 + j) * file.size + Math.max(0, x0),
      b = (y0 + j) * file.size + Math.min(file.size, x0 + ACROSS);
    const start = j * ACROSS + Math.max(-x0, 0);
    land.set(ground.subarray(a, b), start);
    plots.set(sites.subarray(a, b), start);
  }
  const original = land.slice();
  regradeRoads(bends(file), land, plots, ACROSS, c.x - AROUND, c.y - AROUND);
  marketLanes(approachRoads(file, town), land, plots, ACROSS, c.x - AROUND, c.y - AROUND);
  function protect(rect: Rect) {
    const l = AROUND + rect.x - c.x,
      t = AROUND + rect.y - c.y;
    if (l >= ACROSS || t >= ACROSS || l + rect.w <= 0 || t + rect.h <= 0) return;
    for (let j = Math.max(0, Math.floor(t)); j < Math.min(ACROSS, t + rect.h); j++) {
      plots.fill(1, j * ACROSS + Math.max(0, Math.floor(l)), j * ACROSS + Math.min(ACROSS, Math.ceil(l + rect.w)));
    }
  }
  for (const stand of file.stands) if (!replacedStand(town, stand)) protect(stand);
  for (const feature of file.features) if (feature.kind === "pond") protect(feature);
  const lots = plan(land, plots, seed, town);
  meadowEdges(land, plots, ACROSS, 5, 5, ACROSS - 5, ACROSS - 5);
  const paths: number[] = [];
  const visible = (i: number) => land[i] !== original[i] || (land[i] !== 0 && !plots[i]);
  for (let y = 1; y < ACROSS - 1; y++)
    for (let i = y * ACROSS + 1; i < (y + 1) * ACROSS - 1; i++) {
      const g = land[i];
      const colour = paving.findIndex((b) => b === g || (b === ROAD && groundKind(g) === ROAD));
      if (colour < 0 || !visible(i)) continue;
      let n = 1;
      while (i + n < (y + 1) * ACROSS - 1 && land[i + n] === g && visible(i + n)) n++;
      paths.push(i | (n << 16) | (colour << 24));
      i += n - 1;
    }
  return { lots, paths, beds: plantStreets(town, land, plots, seed) };
}

/** Lay the city on the *drawing copy* of the first region. A gate, road, plot or wet tile can never be built on. */
export function buildCity(ground: Uint8Array, sites: Uint8Array, seed = 3): Int16Array {
  if (ground.length !== SIZE * SIZE || sites.length !== ground.length) return new Int16Array();
  return Int16Array.from(plan(ground, sites, seed));
}
function plan(ground: Uint8Array, sites: Uint8Array, seed: number, town?: Town): number[] {
  let state = seed + 17;
  const roll = () => {
    state = (Math.imul(1664525, state) + 1013904223) | 0;
    return (state >>> 0) / 4294967296;
  };
  const n = town ? ACROSS : 960;
  const left = town ? AROUND : 624,
    top = town ? AROUND : 448;
  const origin = town ? { x: 0, y: 0 } : REDWOOD;
  const key = (x: number, y: number) => (y + top) * n + x + left;
  const tile = town ? key : greenTile;
  const centreW = town ? Math.ceil(town.square.w / 2) : 29;
  const centreH = town ? Math.ceil(town.square.h / 2) : 25;
  const central = (x: number, y: number) =>
    Math.abs(town ? x + 0.5 : x) < centreW && Math.abs(town ? y + 0.5 : y) < centreH;
  const ward = town ? TOWN_KINDS.indexOf(town.kind) : undefined;

  const taken = new Uint8Array(n * n);
  const lots: number[] = [];
  const fronts: Point[] = [];
  const free = (x: number, y: number) => {
    if (town ? x * x + y * y > 116 * 116 : x < -620 || x > 330 || y < -445 || y > 505) return false;
    const at = tile(x, y);
    const kind = groundKind(ground[at]);
    return !sites[at] && kind !== 4 && kind !== 7 && kind !== 8 && kind !== 10;
  };
  const pave = (x: number, y: number, r: number, main: boolean) => {
    for (let j = Math.floor(y - r); j <= y + r; j++)
      for (let i = Math.floor(x - r); i <= x + r; i++) {
        const d = (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2;
        if (d > r * r || !free(i, j) || (town ? central(i, j) : Math.abs(i) < 23 && Math.abs(j) < 19)) continue;
        const at = tile(i, j);
        if (groundKind(ground[at]) === 5 || taken[key(i, j)] === 2) continue;
        if (ground[at] !== SETTS) ground[at] = main && d < (r - 0.62) ** 2 ? SETTS : PAVEMENT;
        taken[key(i, j)] = 1;
      }
  };
  let atGreen = false;
  const canBuild = (x: number, y: number, w: number, h: number) => {
    for (let j = y - 1; j < y + h + 1; j++)
      for (let i = x - 1; i < x + w + 1; i++) {
        if (
          (!atGreen && central(i, j)) ||
          !free(i, j) ||
          groundKind(ground[tile(i, j)]) === 5 ||
          taken[key(i, j)] === 2 ||
          (i >= x && i < x + w && j >= y && j < y + h && taken[key(i, j)])
        )
          return false;
      }
    return true;
  };
  function add(cx: number, foot: number, w: number, h: number, use: Use, floors: number, stage = 0): boolean {
    const x = cx - w / 2,
      y = foot - h;
    if (!canBuild(x, y, w, h)) return false;
    const gx = x + origin.x,
      gy = y + origin.y;
    lots.push(
      gx,
      gy,
      w,
      h,
      uses.indexOf(use),
      ward ?? wardAt(gx + w / 2, gy + h),
      Math.floor(roll() * 24),
      stage * 16 + floors,
    );
    for (let j = y - 1; j <= foot; j++)
      for (let i = x - 1; i <= x + w; i++) {
        const path = j === foot || i < x || i === x + w || j < y;
        const k = key(i, j);
        // Two neighbours share one narrow alley. A laid path, including a neighbour's doorstep, stays open.
        if (taken[k] === 1) continue;
        taken[k] = path ? 3 : 2;
        const at = tile(i, j);
        if (!path || ground[at] !== PAVEMENT)
          ground[at] = j === foot && Math.abs(i + 0.5 - cx) < 1.5 ? PAVEMENT : VERGE;
      }
    return true;
  }
  if (!town) {
    // The door from Town faces the inn. All three are there on a guild's very first day.
    for (const s of addresses) if (!s.green) add(...s.site, s.id, s.rooms.length);
    // Close the backs of the shops with a crooked row up the slope. The green opens out to the south.
    add(-52, -23, 8, 5, frontage.row, 3);
    add(-61, -20, 6, 5, frontage.row, 2);
    add(-69, -13, 4, 4, frontage.row, 2);
    add(-44, -22, 6, 5, frontage.row, 2);
    add(-37, -20, 6, 5, frontage.row, 3);
    add(-32, -11, 4, 4, frontage.row, 2);
    add(-55, 1, 6, 4, frontage.row, 2);
    add(...workshop.site, workshop.id, 1);
    // The footpaths at the old gate split round the pear trees on their way to the trade road.
    const gate: Course[] = [
      [
        [-25, 0],
        [-34, -4],
        [-44, -4],
        [-51, -9],
        [-56, -8],
        [-59, -4],
        [-67, -2],
        [-75, 5],
      ],
      [
        [-38, -5],
        [-44, -11],
        [-45, -17],
        [-38, -25],
      ],
      [
        [-51, -9],
        [-50, -3],
        [-45, 2],
        [-46, 6],
      ],
      [
        [-57, -6],
        [-57, -13],
        [-63, -17],
        [-74, -17],
        [-80, -14],
      ],
    ];
    function way(points: Course, width: number) {
      let next = 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        if (!a || !b) continue;
        const [x, y] = a,
          [u, v] = b;
        const [px, py] = points[i - 2] ?? a,
          [qx, qy] = points[i + 1] ?? b;
        const length = Math.ceil(Math.hypot(u - x, v - y));
        for (let j = 0; j <= length; j++) {
          const f = j / length,
            s = f * f * (3 - 2 * f),
            k = ((1 - f) * f) / 2;
          const sx = x + (u - x) * s + k * ((u - px) * (1 - f) - (qx - x) * f);
          const sy = y + (v - y) * s + k * ((v - py) * (1 - f) - (qy - y) * f);
          if (!free(Math.floor(sx), Math.floor(sy))) continue;
          pave(sx, sy, width, true);
          if (--next <= 0) {
            fronts.push({ x: Math.round(sx), y: Math.round(sy) });
            next = 3 + Math.floor(roll() * 3);
          }
        }
      }
    }
    for (const [i, course] of WAYS.entries()) way(course, i === 0 ? 2.8 : 1.5 + roll() * 0.9);
    for (const path of gate) way(path, 1.9);
    for (const w of WARDS) if (w.name !== "Guild Green" && w.name !== "West Gate") pave(w.x, w.y, 4 + roll() * 3, true);
    // Short walks from the public doors. They join the curved ways regardless of the seed.
    for (let i = 0; i < lots.length; i += 8) {
      const x = (lots[i] ?? 0) + (lots[i + 2] ?? 0) / 2 - REDWOOD.x,
        y = (lots[i + 1] ?? 0) + (lots[i + 3] ?? 0) - REDWOOD.y;
      for (let d = 0; d < 14; d++) {
        if (taken[key(x, y + d)] === 1 || groundKind(ground[tile(x, y + d)]) === 5) break;
        pave(x + Math.sin(d * 0.42) * 0.7, y + d, 1.35, false);
      }
    }
  } else {
    const ways: Point[] = [];
    for (let y = -88; y <= 88; y++)
      for (let x = -88; x <= 88; x++) {
        const g = ground[tile(x, y)];
        if (g === PAVEMENT || g === SETTS) taken[key(x, y)] = 1;
        if (groundKind(g) !== ROAD || central(x, y) || !free(x, y)) continue;
        if (Math.hypot(x, y) > 68 + roll() * 18) continue;
        ways.push({ x, y });
      }
    const mainWalk: Point[] = [];
    for (let y = -25; y <= 25; y++)
      for (let x = -25; x <= 25; x++) {
        const g = ground[tile(x, y)];
        if (g === PAVEMENT || g === SETTS || groundKind(g) === ROAD) mainWalk.push({ x, y });
      }
    const start = roll() * Math.PI * 2;
    const frontDoor = (use: Use, w: number, h: number, floors: number, toward: Point, radius: number) => {
      let best: { x: number; y: number; reach: Point; cost: number } | undefined;
      for (let y = toward.y - radius; y <= toward.y + radius; y++) {
        for (let x = toward.x - radius; x <= toward.x + radius; x++) {
          const cost = Math.hypot(x - toward.x, y - toward.y);
          if ((best && cost >= best.cost) || !canBuild(x - w / 2, y - h, w, h)) continue;
          for (const p of mainWalk) {
            const dx = p.x - x,
              dy = p.y - y;
            if (dy < -1 || Math.abs(dx) > 10 || dy > 11) continue;
            const score = cost + Math.hypot(dx, dy) * 1.24 + Math.abs(dx) * 0.45;
            if ((best && score >= best.cost) || !free(p.x, p.y)) continue;
            let clear = true;
            const span = Math.max(Math.abs(dx), Math.abs(dy), 1);
            for (let j = 0; j <= span; j++) {
              const u = x + Math.round((j * dx) / span),
                v = y + Math.round((j * dy) / span);
              if (!free(u, v) || taken[key(u, v)] === 2 || (v < y && Math.abs(u - x) < w / 2)) {
                clear = false;
                break;
              }
            }
            if (clear) best = { x, y, reach: p, cost: score };
          }
        }
      }
      if (!best || !add(best.x, best.y, w, h, use, floors)) return false;
      const { x, y, reach } = best;
      const span = Math.ceil(Math.hypot(x - reach.x, y - reach.y));
      for (let j = 0; j < span; j++) {
        const t = j / span;
        const u = x + (reach.x + 0.5 - x) * t,
          v = y + 0.5 + (reach.y - y) * t;
        pave(u, v, 1.18, false);
        mainWalk.push({ x: Math.floor(u), y: Math.floor(v) });
      }
      return true;
    };
    for (const shopfront of shopsOf(town.kind)) {
      const [x, y, w, h] = shopfront.site;
      const to = { x: x + Math.round(roll() * 6 - 3), y: y + Math.round(roll() * 4 - 2) };
      if (!frontDoor(shopfront.id, w, h, shopfront.rooms.length, to, 11))
        frontDoor(shopfront.id, w, h, shopfront.rooms.length, to, 33);
    }
    let skyline = false;
    for (let i = 0; i < 32; i++) {
      const angle = start + i * 2.39996323;
      const reach = 13 + 0.43 * i + roll() * 5;
      const to = { x: Math.round(Math.cos(angle) * reach), y: Math.round(2 + Math.sin(angle) * reach * 0.8) };
      const wide = roll() < 0.38,
        use = !skyline && i < 4 ? frontage.tower : wide && roll() < 0.37 ? frontage.plant : frontage.row;
      const placed = frontDoor(
        use,
        wide ? 8 : roll() < 0.5 ? 6 : 4,
        wide ? 5 : 4,
        frontOf(use).tower ? 4 : roll() < 0.39 ? 3 : 2,
        to,
        5,
      );
      if (placed && frontOf(use).tower) skyline = true;
    }
    const turn = Math.PI * 2;
    const spread = 5 + Math.floor(roll() * 3);
    const phase = roll() * turn;
    for (let i = 0; i < spread; i++) {
      const angle = phase + (turn * (i + roll() * 0.35)) / spread;
      const x = Math.cos(angle) * 24,
        y = Math.sin(angle) * 20;
      const cost = (p: Point) => (p.x - x) ** 2 + (p.y - y) ** 2;
      const fork = ways.reduce<Point | undefined>((best, p) => (!best || cost(p) < cost(best) ? p : best), undefined);
      if (!fork) continue;
      const reach = 24 + Math.floor(roll() * 27),
        drift = roll() * 1.8 - 0.9;
      let u = fork.x + 0.5,
        v = fork.y + 0.5;
      for (let j = 0; j < reach; j++) {
        const t = angle + Math.sin(j * 0.13 + i) * 0.37 + (drift * j) / reach;
        u += Math.cos(t);
        v += Math.sin(t);
        const a = Math.floor(u),
          b = Math.floor(v);
        if (!free(a, b) || central(a, b) || taken[key(a, b)] === 2) break;
        pave(u, v, 1.52 + Math.sin(t) * 0.18, true);
        if (j % 5 === 3) fronts.push({ x: a, y: b });
      }
    }
    for (const { x, y } of ways) {
      if (roll() > (Math.hypot(x, y) < 48 ? 0.59 : 0.2)) continue;
      if (fronts.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < 18)) continue;
      fronts.push({ x, y });
    }
  }
  // Side lanes run from the spine out to small courts. Stop at a property line instead of cutting through.
  for (const { x, y } of fronts.slice()) {
    if (town ? roll() > 0.31 : roll() > 0.26 || (Math.abs(x) < 85 && Math.abs(y) < 25)) continue;
    const angle = roll() * Math.PI * 2;
    const length = town ? 13 + Math.floor(roll() * 21) : 19 + Math.floor(roll() * 35);
    const bend = (roll() - 0.5) * 1.6;
    let u = x,
      v = y;
    for (let j = 0; j < length; j++) {
      const t = angle + (bend * j) / length;
      u += Math.cos(t);
      v += Math.sin(t);
      const ix = Math.floor(u),
        iy = Math.floor(v);
      if (!free(ix, iy) || taken[key(ix, iy)] === 2 || central(ix, iy)) break;
      pave(u, v, 1.45, false);
      if (j % 6 === 5) fronts.push({ x: ix, y: iy });
      if (j === length - 1) pave(u, v, town ? 1.65 + roll() * 0.55 : 3 + roll() * 2, true);
    }
  }
  // Keep the frontages reached by the streets, including stretches of the old trade roads between them.
  const linked = new Uint8Array(taken.length);
  const queue = new Int32Array(taken.length);
  let length = 0;
  function link(k: number) {
    if (linked[k] || k < 0 || k >= taken.length) return;
    const x = (k % n) - left,
      y = Math.floor(k / n) - top;
    if (taken[k] !== 1 && (groundKind(ground[tile(x, y)]) !== 5 || !free(x, y))) return;
    linked[k] = 1;
    queue[length++] = k;
  }
  if (town) {
    for (let y = -23; y <= 23; y++)
      for (let x = -23; x <= 23; x++) if (groundKind(ground[tile(x, y)]) === ROAD) link(key(x, y));
  } else link(key(WEST_GATE.x - REDWOOD.x, WEST_GATE.y - REDWOOD.y));
  for (let i = 0; i < length; i++) {
    const k = queue[i] ?? 0;
    link(k - 1);
    link(k + 1);
    link(k - n);
    link(k + n);
  }
  // Pull the house up to a street, allowing for the street's curve and for courtyards between groups.
  for (const { x, y } of fronts) {
    if (!linked[key(x, y)]) continue;
    const small = roll() < 0.45;
    const w = small ? 4 : roll() < 0.65 ? 6 : 8,
      h = small ? 3 : 5;
    const first = Math.floor(roll() * 4);
    for (let d = 0; d < 4; d++) {
      const side = (first + d) % 4;
      const gap = 2 + Math.floor(roll() * 3);
      const cx = x + (side === 1 ? w / 2 + gap : side === 3 ? -w / 2 - gap : 0);
      const foot = y + (side === 0 ? -gap : side === 2 ? gap + h : Math.floor(h / 2));
      const area = ward ?? wardAt(cx + REDWOOD.x, foot + REDWOOD.y);
      const industrial = area === 2 || area === 4;
      const use = small
        ? frontage.small
        : roll() < 0.09 && !town
          ? frontage.tower
          : industrial && roll() < 0.48
            ? frontage.plant
            : frontage.row;
      const later = roll();
      const u = side === 1 ? cx - w / 2 - 1 : side === 3 ? cx + w / 2 : x,
        v = side === 0 ? foot : side === 2 ? foot - h - 1 : y;
      let clear = true;
      for (let j = 1; j < gap; j++) {
        const a = x + Math.sign(u - x) * j,
          b = y + Math.sign(v - y) * j;
        if (!free(a, b) || taken[key(a, b)] === 2) {
          clear = false;
          break;
        }
      }
      if (
        !clear ||
        !add(
          cx,
          foot,
          w,
          h,
          use,
          small ? 1 : frontOf(use).tower ? 4 : 2 + Math.floor(roll() * 2),
          later < 0.7 ? 0 : later < 0.82 ? 1 : later < 0.93 ? 2 : 3,
        )
      )
        continue;
      for (let j = 1; j < gap; j++) pave(x + Math.sign(u - x) * j + 0.5, y + Math.sign(v - y) * j + 0.5, 1.1, false);
      if (roll() < 0.4) break;
    }
  }
  // Fill the pinched sites along the lanes, then let a second row face their shared back alleys.
  // Starting at connected streets (never a bare patch of land) keeps the fringe ragged and every door reachable.
  const sides: Course[] = [
    [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ],
    [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ],
  ];
  for (let row = 0; row < 2; row++) {
    const edges = row ? lots.length : length;
    for (let i = 0; i < edges; i += row ? 8 : 1) {
      const k = queue[i] ?? 0;
      if (!row && taken[k] !== 1 && (!town || groundKind(ground[k]) !== ROAD)) continue;
      const x = row ? (lots[i] ?? 0) - origin.x - 1 : (k % n) - left;
      const y = row ? (lots[i + 1] ?? 0) - origin.y - 1 : Math.floor(k / n) - top;
      const far = town ? Math.hypot(x, y) > 47 : x < -255 || y < -156 || y > 115 || x > 90;
      if (
        roll() >
        (town ? (row ? (far ? 0.22 : 0.78) : far ? 0.18 : 0.67) : row ? (far ? 0.15 : 0.73) : far ? 0.16 : 0.45)
      )
        continue;
      if (!town && x > -67 && x < -32 && y > -21 && y < 3) continue;
      const wide = roll() < 0.48;
      const w = wide ? 4 + Math.floor(roll() * 2) * 2 : 3;
      const h = wide ? 4 : 3;
      for (const [dx, dy] of sides[roll() < 0.5 ? 0 : 1] ?? []) {
        const a = x + (dx === -1 ? -w : dx === 1 ? 1 : -Math.floor(w / 2));
        const b = y + (dy === -1 ? 0 : dy === 1 ? h + 1 : Math.ceil(h / 2));
        const stage = roll() < (far ? 0.66 : 0.86) ? 0 : 1 + Math.floor(roll() * 3);
        if (add(a + w / 2, b, w, h, wide ? frontage.row : frontage.small, wide ? 2 + Math.floor(roll() * 2) : 1, stage))
          break;
      }
    }
  }
  if (town) return lots;
  guildGreen(ground, sites);
  // Fill the old shop row last, so rebuilding the centre never moves a door elsewhere.
  atGreen = true;
  add(-16, -12, 4, 4, frontage.row, 2);
  add(-10, -13, 6, 4, frontage.row, 2);
  add(11, -12, 6, 4, frontage.row, 2);
  add(17, -11, 4, 4, frontage.row, 2);
  add(-15, -5, 4, 4, frontage.row, 2);
  add(19, -4, 6, 5, frontage.row, 3);
  add(-18, 13, 6, 5, frontage.row, 3);
  add(-11, 12, 6, 4, frontage.row, 2);
  add(-5, 15, 4, 4, frontage.row, 2);
  add(4, 15, 4, 4, frontage.row, 2);
  add(10, 12, 4, 4, frontage.row, 2);
  add(18, 13, 6, 5, frontage.row, 3);
  for (const s of civic) add(...s.site, s.id, s.rooms.length);
  return lots;
}
