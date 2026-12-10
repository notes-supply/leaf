// The land maker: a country made from a seed. Ground first (heights, a coast with a bay and a headland, a river falling
// from the hills to the sea), then towns where the ground suits each kind, roads between them routed over the ground,
// and each town grown from its square along lanes that bend with the land.
//
// The first region (no `grown` in the plan) is the country as it was first made: 4,096 tiles a side, seven towns round
// Guild Town (seed 3 made data/, byte for byte). Each region grown after it (`grow.ts`) is made the same way on its own
// square of `REGION` tiles, round one town, and joined to the regions made before it at its edges: their heights along
// them, the roads they bring in, the rivers they send on.
import { type Flow, type From, movedPiece, REGION, type RegionFile, type Side, SIDES, type XY } from "./regions.ts";
import { go, seconds } from "./ride.ts";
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
  PACE,
  type Piece,
  pieceLength,
  reach,
  type Rect,
  roadOver,
  type Site,
  SIZE,
  STAND,
  type Stand,
  type StandKind,
  type Town,
  type TownKind,
  WIDTH,
  type World,
  type WorldFile,
} from "./world.ts";

type Skip = (way: number, s: number) => boolean;
const O: XY = [0, 0];
const G = (g: Ground): number => GROUNDS.indexOf(g);
const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
const smooth = (t: number): number => clamp(t) ** 2 * (3 - 2 * clamp(t));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** A road laid by a region over the land of one made before it, to its edge (`grow.ts`): its old node, and its pieces from there in. */
export interface Link {
  /** The made region's node it leaves from, and where that is (world tiles). */
  readonly node: number;
  readonly at: XY;
  /**
   * Its stretches from that node in, each ending where the next begins: a node of its own, where a later road may join
   * it. None where that node is a made region's port on the edge itself: this region's road starts there.
   */
  readonly stretches: readonly (readonly Piece[])[];
}
/** What a region grown after the first is made with: where it is, and what the regions made before it fix at its edges. */
export interface RegionPlan {
  readonly region: number;
  /** Its square of the lattice: its north-west tile is `cell` times `REGION`. */
  readonly cell: XY;
  /** For each side with a made region across it, that region's height texels along it (0 to 1), the row or column beside it. */
  readonly sides: Readonly<Partial<Record<Side, Float32Array>>>;
  /** The sides no region holds yet, which a river may leave by. */
  readonly open: Readonly<Record<Side, boolean>>;
  /** Roads the regions made before bring to its edge, each ending on it square on. */
  readonly links: readonly Link[];
  /** The sides it lays a road out to the middle of (`RegionFile.ports`), for the region made beyond each later. */
  readonly ports: readonly Side[];
  /** Rivers they send over its edge. */
  readonly inflows: readonly Flow[];
  readonly from: From;
  /** Where the towns made before stand (their squares' middles, world tiles): a new one stands 1,000 tiles from each. */
  readonly towns: readonly XY[];
  /** The names of the towns and sites made before, none of which is used again. */
  readonly names: ReadonlySet<string>;
}
export interface Plan {
  readonly seed: number;
  /** None for the first region. */
  readonly grown?: RegionPlan;
  /** Called often while it works, so a caller may rest it (a worker keeping to its share of a core). */
  readonly pace?: () => void;
}
/** A region made: its file's text (the first's is world.json), and its pictures a byte a tile (heights a byte a texel). */
export interface Made {
  readonly text: string;
  readonly ground: Uint8Array;
  readonly sites: Uint8Array;
  readonly height: Uint8Array;
  readonly report: string;
  readonly warnings: readonly string[];
}

/** Chance from a 32-bit seed: the same numbers in the same order, every time. */
export function chance(seed: number): () => number {
  let state = Math.imul(seed, 2654435761) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The world's smooth noise, by world tile: the same everywhere for one seed, so land made on either side of an edge agrees. */
export function noiseOf(seed: number): {
  readonly hash: (x: number, y: number, s: number) => number;
  readonly noise: (x: number, y: number, s: number) => number;
  readonly fbm: (x: number, y: number, scale: number, s: number, octaves?: number) => number;
} {
  const hash = (x: number, y: number, s: number): number => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s + seed * 7919, 1442695041)) | 0;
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
  return { hash, noise, fbm };
}

// ---- What each kind of town is like.
interface TownPlan {
  /** How far from its square a town grows, and how many home sites it has (least and most; outposts besides). */
  readonly radius: number;
  readonly homes: XY;
  readonly square: XY;
  readonly paved: boolean;
  /** How much a site's ground may rise across it before it is levelled into a terrace (height, 0 to 1). */
  readonly level: number;
}
const PLANS: Record<TownKind, TownPlan> = {
  capital: {
    radius: 980,
    homes: [48, 52],
    square: [28, 20],
    paved: true,
    level: 0.1,
  },
  harbour: {
    radius: 820,
    homes: [18, 22],
    square: [20, 14],
    paved: true,
    level: 0.14,
  },
  crossing: {
    radius: 700,
    homes: [18, 22],
    square: [20, 14],
    paved: true,
    level: 0.16,
  },
  hills: {
    radius: 740,
    homes: [18, 22],
    square: [20, 14],
    paved: true,
    level: 0.24,
  },
  "wood-edge": {
    radius: 700,
    homes: [18, 22],
    square: [20, 14],
    paved: false,
    level: 0.1,
  },
  open: {
    radius: 700,
    homes: [18, 22],
    square: [20, 14],
    paved: false,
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
/** A grown region's town's name: one of its kind's that no town has yet, else one made from the parts of its kind's. */
const PARTS: Record<TownKind, readonly [string, string]> = {
  capital: ["Guild", "Town"],
  harbour: ["Herring Salt Gull Crab Sea Brine Tern Shell Kelp Mackerel Whelk", "mouth by haven wick holme port quay"],
  crossing: ["Willow Stone Ferry Ash Bridge Alder Reed Otter Heron Mill Wade", "ford bridge well wick bury ham"],
  hills: ["Stone High Raven Wind Grey Crag Hawk Cold Fell Moor Black", "crag tor scar hill fell edge top"],
  "wood-edge": ["Elm Oak Ash Hazel Birch Holly Rowan Beech Yew Alder Thorn", "wood hurst grove holt ley shaw den"],
  open: ["Broad Corn Wheat Meadow Barley Hay Oat Rye Clover Lark Long", "field ton ley bury combe don worth stead"],
};
function townName(kind: TownKind, taken: ReadonlySet<string>): string {
  const own = NAMES[kind].find((n) => !taken.has(n));
  if (own !== undefined) return own;
  const [firsts, lasts] = PARTS[kind].map((p) => p.split(" "));
  for (const last of lasts ?? []) for (const first of firsts ?? []) if (!taken.has(first + last)) return first + last;
  for (let k = 2; ; k++) if (!taken.has(`${NAMES[kind][0]} ${k}`)) return `${NAMES[kind][0]} ${k}`;
}
const FEATURE_SIZE: Record<FeatureKind, XY> = {
  green: [110, 80],
  pond: [70, 54],
  copse: [120, 90],
  field: [200, 130],
  quay: [10, 18],
};
const OUTPOSTS = 4;
/** Tiles in from the coast a harbour's cell is looked for, and from its square's middle to the nearest sea, after. */
const HARBOUR_INLAND = 60;
const HARBOUR_SHORE = 26;
/** How far from the capital a town's square may stand, in tiles: its farthest gate stays within a minute's ride. */
const FARTHEST = 1650;
const ROAD_RADIUS: XY = [40, 300];
/** How far back from where it joins another road a road comes in square on. */
const APPROACH = 160;
/** How far past its plan's radius a town may build, where no nearer town claims the ground. */
const REACH = 1.3;

const lineHeading = (l: readonly number[]): number => Math.atan2((l[3] ?? 0) - (l[1] ?? 0), (l[2] ?? 0) - (l[0] ?? 0));
export const unit = (a: XY, b: XY): XY => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};
/** Pieces through points, each corner an arc as wide as the runs either side allow up to `radii[1]`; a corner without room for `radii[0]` is dropped. */
export function fit(start: readonly XY[], radii: XY): Piece[] {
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
export function simplify(points: readonly XY[], eps: number): XY[] {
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

/** A binary heap of cells, cheapest first. */
export class Heap {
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
export function cut(pieces: readonly Piece[], s0: number, s1: number): Piece[] {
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
/** The world's frame, from its seed's first draws: the side the sea lies along, the first region's bay and headland on
 * the coast, and how far in from the world's edge the shore runs. */
export interface Frame {
  readonly SIDE: number;
  readonly BAY: { readonly u: number; readonly depth: number; readonly width: number };
  readonly HEAD: { readonly u: number; readonly out: number; readonly width: number };
  readonly SHORE: number;
  /** Where the first region's hills rise highest, in `u` and `v`. */
  readonly HILLS: { readonly u: number; readonly v: number };
}
export function frameOf(random: () => number): Frame {
  const between = (a: number, b: number): number => a + (b - a) * random();
  const SIDE = Math.floor(random() * 4);
  const BAY = { u: between(1100, 3000), depth: between(380, 520), width: between(200, 280) };
  let headU = between(500, 3600);
  while (Math.abs(headU - BAY.u) < 800) headU = between(500, 3600);
  const HEAD = { u: headU, out: between(260, 360), width: between(90, 140) };
  const SHORE = between(420, 540);
  const pick2 = (a: number, b: number): number => ([a, b] as const)[Math.floor(random() * 2)] ?? a;
  const HILLS = { u: pick2(between(700, 1300), between(2800, 3400)), v: between(3450, 3750) };
  return { SIDE, BAY, HEAD, SHORE, HILLS };
}
/** A world tile's place in the frame: `u` along the sea's side of the world, `v` in from it. */
export const frameUV = (side: number, x: number, y: number): XY => [
  side === 0 || side === 2 ? y : x,
  side === 0 ? SIZE - x : side === 1 ? SIZE - y : side === 2 ? x : y,
];
/**
 * The height of the land at a world tile before any river cuts it or anything is built (0 to 1): the sea's level at
 * sea; rising inland; rolling; the first region's hills; and past the first region, high ground wherever the widest of
 * the world's swells rises, its crest broken by ridges, none by the sea.
 */
export function landHeight(
  { SIDE, HILLS }: Pick<Frame, "SIDE" | "HILLS">,
  { fbm }: ReturnType<typeof noiseOf>,
  x: number,
  y: number,
  inland: number,
  past: boolean,
): number {
  const [u, v] = frameUV(SIDE, x, y);
  const hill = Math.exp(-((Math.hypot(u - HILLS.u, v - HILLS.v) / 900) ** 2));
  const ridge = 1 - Math.abs(2 * fbm(x, y, 280, 21) - 1);
  // Uplands fall away toward the sea, so the shore lies low as the first region's does.
  const uplands = past
    ? 0.35 * smooth((fbm(x, y, 1600, 91, 3) - 0.55) / 0.2) * (0.5 + 0.5 * ridge) * smooth(inland / 600)
    : 0;
  return inland < 0
    ? SEA_LEVEL
    : 0.12 +
        0.2 * smooth(inland / 1800) +
        0.16 * (fbm(x, y, 700, 1, 5) - 0.5) +
        0.62 * hill * (0.5 + 0.5 * ridge) +
        uplands;
}
/** The sea's level in the heights: the coast's foot, where every river ends. */
export const SEA_LEVEL = 0.1;
/** What the land at a tile is made of, for `lieOf` (a caller fills one in place for each tile in turn). */
export interface Lie {
  x: number;
  y: number;
  /** Tiles in from the shore, under 0 at sea. */
  inland: number;
  h: number;
  /** Tiles to the nearest water of a river, and that water's half width (Infinity and 0 with none). */
  river: number;
  half: number;
  grain: number;
  lumps: number;
  damp: number;
  woods: number;
  /** Whether it lies on the first region's headland, where the shore is rock. */
  head: boolean;
}
const groundByte = (g: Ground, detail = 0): number => G(g) | (detail << 4);
/** The ground byte (`groundOf`) of land before anything is built on it; `slope` its rise over a hundred tiles at a tile. */
export function lieOf(l: Readonly<Lie>, slope: (x: number, y: number) => number): number {
  const { inland, h, river, half, grain, lumps, damp } = l;
  const wet = river < 40 ? 3 : river < 110 ? 2 : damp > 0.62 ? 1 : 0;
  const wood = l.woods + 0.1 * (grain - 0.5) + (river < 260 ? 0.06 : 0) - (h > 0.62 ? 0.2 : 0);
  const at = groundByte;
  if (inland < 0) {
    const depth = Math.min(7, Math.floor(-inland / 12));
    return at(depth < 2 ? "shallows" : "water", depth);
  }
  if (river < half) return at("water", Math.min(7, 2 + Math.floor(half - river)) | 8);
  if (river < half + 2) return at("shallows", 1 | 8);
  if (inland < 60 && l.head && grain > 0.35) return at("rock");
  if (inland < 10 + 8 * grain) return at("sand");
  // A river's bank: a broken strip of clay a tile or so past its shallows; the grass or marsh it runs through elsewhere.
  if (river < half + 3.5 && grain > 0.62) return at("clay");
  if (h > 0.78 + 0.08 * lumps + 0.02 * grain) return at(slope(l.x, l.y) > 0.9 ? "face" : "rock");
  if (h > 0.6 && lumps + 0.1 * grain > 0.7 + 0.4 * (0.78 - h)) return at("stone");
  if (h < 0.17 && wet >= 2 && damp + 0.2 * grain > 0.58) return at("marsh");
  if (wood > 0.6) return at("trees", (h > 0.5 ? 1 : wet >= 2 && wood < 0.68 ? 2 : wood > 0.7 ? 3 : 0) | (wet << 2));
  return at("grass", (h > 0.7 ? 3 : h > 0.55 ? 2 : damp < 0.4 ? 1 : 0) | (wet << 2));
}
/** How far in from the world's edge the shore runs at `u` along it, before a grown region's own bay: tiles. */
export const coastLine = (
  { BAY, HEAD, SHORE }: Pick<Frame, "BAY" | "HEAD" | "SHORE">,
  fbm: (x: number, y: number, scale: number, s: number) => number,
  u: number,
): number =>
  SHORE +
  BAY.depth * Math.exp(-(((u - BAY.u) / BAY.width) ** 2)) -
  HEAD.out * Math.exp(-(((u - HEAD.u) / HEAD.width) ** 2)) +
  90 * (fbm(u, 0, 500, 3) - 0.5);
/**
 * How far in from the world's edge the shore runs at `u` along it: the first region's line along it, and past it a
 * coast of its own, nothing at the first region's corners and wholly so half a region's width on. Long sweeps; bays and
 * headlands of every size where the land's own noise rises and falls, a headland taking a share of the way to the edge
 * (so never running straight along it); coves; rocks. One line, wherever it is drawn.
 */
export function coastAt(
  frame: Pick<Frame, "BAY" | "HEAD" | "SHORE">,
  { fbm }: ReturnType<typeof noiseOf>,
  u: number,
): number {
  const line = Math.max(30, coastLine(frame, fbm, u));
  const past = smooth(Math.max(-u, u - SIZE) / (REGION / 2));
  if (past === 0) return line;
  const sweep = 560 * (fbm(u, 0, 3000, 61, 4) - 0.5);
  const bay = 560 * clamp((fbm(u, 0, 1300, 63, 4) - 0.52) / 0.18) ** 1.6;
  const coves = 140 * (fbm(u, 0, 240, 71, 3) - 0.5) + 36 * (fbm(u, 0, 30, 73, 2) - 0.5);
  const head = 0.75 * clamp((0.48 - fbm(u, 0, 1000, 67, 4)) / 0.18) ** 1.6;
  const at = Math.max(30, line + past * (sweep + bay + coves));
  return at - past * head * Math.max(0, at - 120);
}
/** How far inland a world tile lies, in tiles (under 0 at sea), by the coast's line (`coastAt`). */
export function inlandOf(seed: number): (x: number, y: number) => number {
  const frame = frameOf(chance(seed));
  const noises = noiseOf(seed);
  const s = frame.SIDE;
  return (x, y) => {
    const [u, v] = [s === 0 || s === 2 ? y : x, s === 0 ? SIZE - x : s === 1 ? SIZE - y : s === 2 ? x : y];
    return v - coastAt(frame, noises, u);
  };
}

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
const noSkip: Skip = () => false;
const beyond = (at: XY, out: number, d: number): XY => [at[0] + Math.cos(out) * d, at[1] + Math.sin(out) * d];
const overlaps = (a: Rect, b: Rect, m: number): boolean =>
  a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
const far2 = (p: XY, q: XY, d: number): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) > d;

/** The heading in over each side of a region. */
const INWARD: Readonly<Record<Side, number>> = { n: Math.PI / 2, s: -Math.PI / 2, w: 0, e: Math.PI };
/** A step over a side of a region, out of it. */
const stepOver = (side: Side): XY => (side === "n" ? [0, -1] : side === "s" ? [0, 1] : side === "w" ? [-1, 0] : [1, 0]);

/** Texels over which a grown region's heights come to those of a region made beside it. */
export const BLEND = 96;
/**
 * Heights on a square grid `n` a side meet those of each made region beside it (`sides`: theirs along each edge, the
 * row or column beside it, one a cell): over the last `band` cells before a made edge they come to theirs, exactly on
 * the edge. The difference along the edge is carried in by its mean over a span as wide as the cell is far from the
 * edge, so only its broad shape reaches far in and none of its detail is drawn out across the land. Near a corner with
 * two made beside it, each pulls the more the nearer its edge, wholly on it.
 */
export function meetEdges(
  height: Float32Array,
  n: number,
  sides: Readonly<Partial<Record<Side, ArrayLike<number>>>>,
  band: number,
): void {
  const edgeAt = (side: Side, k: number): number =>
    side === "n" ? k : side === "s" ? (n - 1) * n + k : side === "w" ? k * n : k * n + n - 1;
  const made = SIDES.flatMap((side) => {
    const theirs = sides[side];
    if (theirs === undefined) return [];
    const sums = new Float64Array(n + 1);
    for (let k = 0; k < n; k++) sums[k + 1] = (sums[k] ?? 0) + (theirs[k] ?? 0) - (height[edgeAt(side, k)] ?? 0);
    return [{ side, theirs, sums }];
  });
  if (made.length === 0) return;
  const was = Float32Array.from(height);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = was[j * n + i] ?? 0;
      let [sum, pull] = [h, 1];
      for (const { side, theirs, sums } of made) {
        const [d, k] = side === "n" ? [j, i] : side === "s" ? [n - 1 - j, i] : side === "w" ? [i, j] : [n - 1 - i, j];
        if (d >= band) continue;
        const [lo, hi] = [Math.max(0, k - d), Math.min(n, k + d + 1)];
        const to = d === 0 ? (theirs[k] ?? h) : h + ((sums[hi] ?? 0) - (sums[lo] ?? 0)) / (hi - lo);
        const w = 1 - smooth(d / band);
        const f = w / Math.max(1e-9, 1 - w);
        [sum, pull] = [sum + f * to, pull + f];
      }
      height[j * n + i] = sum / pull;
    }
}

/**
 * An edge of the made world facing land not yet made: from `from` to `to` (world tiles, along a row or column), and the
 * made region's heights along it (0 to 1), its texels beside the edge, one each `HEIGHT_STEP` tiles from `from`.
 */
export interface MadeEdge {
  readonly from: XY;
  readonly to: XY;
  readonly heights: ArrayLike<number>;
}

/**
 * Wild land: a square of the lattice as it lies before any region is made there, from the world's seed alone, a cell
 * every `step` tiles: its ground bytes (`groundOf`) and heights (0 to 1), row by row from the north-west. Its coast,
 * hills, woods and ground are those a region made there would have (`landHeight`, `lieOf`). Near the made world's
 * edges (`edges`) its heights come to the made land's, exactly on each edge, as a grown region's do (`meetEdges`): by
 * the difference along the edge, carried out by its mean over a span as wide as the place is far from it, and round
 * an edge's end as round its middle. The pull is a function of the place alone, never of which square it is in, so
 * wild squares side by side, by a made region's corner too, meet each other as the land runs. No river, road or site:
 * those come when a region is made there. So a page may draw the land past the regions made with no line between.
 */
export function wildLand(
  seed: number,
  cell: XY,
  step: number,
  edges: readonly MadeEdge[] = [],
): { readonly n: number; readonly ground: Uint8Array; readonly height: Float32Array } {
  const frame = frameOf(chance(seed));
  const noises = noiseOf(seed);
  const { noise, fbm } = noises;
  const n = REGION / step;
  const [ax, ay] = [cell[0] * REGION, cell[1] * REGION];
  const at = (k: number): number => k * step + step / 2;
  const inland = (x: number, y: number): number => {
    const [u, v] = frameUV(frame.SIDE, x, y);
    return v - coastAt(frame, noises, u);
  };
  const wild = (x: number, y: number): number => landHeight(frame, noises, x, y, inland(x, y), true);
  const height = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height[j * n + i] = wild(ax + at(i), ay + at(j));
  // Each made edge within reach of this square: its line, and the difference between the made land and the wild along
  // it, half a texel out from it on the wild side (where the wild's first texel beside it lies), as running sums.
  const band = BLEND * HEIGHT_STEP;
  const near = edges.flatMap((e) => {
    const [x0, x1, y0, y1] = [
      Math.min(e.from[0], e.to[0]),
      Math.max(e.from[0], e.to[0]),
      Math.min(e.from[1], e.to[1]),
      Math.max(e.from[1], e.to[1]),
    ];
    if (x1 < ax - band || x0 > ax + REGION + band || y1 < ay - band || y0 > ay + REGION + band) return [];
    const across = e.from[1] === e.to[1];
    const length = across ? x1 - x0 : y1 - y0;
    const texels = Math.round(length / HEIGHT_STEP);
    // The wild side: away from the made land, which lies the side of the edge its texels were read from.
    const out = across ? (ay + REGION / 2 > y0 ? 1 : -1) : ax + REGION / 2 > x0 ? 1 : -1;
    const sums = new Float64Array(texels + 1);
    for (let k = 0; k < texels; k++) {
      const a = (k + 0.5) * HEIGHT_STEP;
      const [x, y] = across ? [x0 + a, y0 + (out * HEIGHT_STEP) / 2] : [x0 + (out * HEIGHT_STEP) / 2, y0 + a];
      sums[k + 1] = (sums[k] ?? 0) + (e.heights[k] ?? 0) - wild(x, y);
    }
    return [{ across, x0, y0, length, texels, out, sums }];
  });
  if (near.length > 0)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [x, y] = [ax + at(i), ay + at(j)];
        const h = height[j * n + i] ?? 0;
        let [sum, pull] = [h, 1];
        for (const e of near) {
          const [along2, off] = e.across ? [x - e.x0, (y - e.y0) * e.out] : [y - e.y0, (x - e.x0) * e.out];
          // Behind the edge is made land, not wild: nothing of this square lies there.
          if (off < 0) continue;
          const past = Math.max(0, -along2, along2 - e.length);
          const d = Math.hypot(past, off);
          if (d >= band) continue;
          const k = Math.min(e.texels - 1, Math.max(0, Math.floor(along2 / HEIGHT_STEP)));
          const r = Math.floor(d / HEIGHT_STEP);
          const [lo, hi] = [Math.max(0, k - r), Math.min(e.texels, k + r + 1)];
          const to = h + ((e.sums[hi] ?? 0) - (e.sums[lo] ?? 0)) / (hi - lo);
          const w = 1 - smooth(d / band);
          const f = w / Math.max(1e-9, 1 - w);
          [sum, pull] = [sum + f * to, pull + f];
        }
        height[j * n + i] = sum / pull;
      }
  const h = (i: number, j: number): number =>
    height[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] ?? 0;
  const slope = (i: number, j: number): number =>
    Math.hypot(h(i + 1, j) - h(i - 1, j), h(i, j + 1) - h(i, j - 1)) * (100 / (2 * step));
  const ground = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, y] = [ax + at(i), ay + at(j)];
      const [u] = frameUV(frame.SIDE, x, y);
      ground[j * n + i] = lieOf(
        {
          x: i,
          y: j,
          inland: inland(x, y),
          h: h(i, j),
          river: Infinity,
          half: 0,
          grain: noise(x / 14, y / 14, 3),
          lumps: noise(x / 45, y / 45, 5),
          damp: fbm(x, y, 300, 5),
          woods: fbm(x, y, 380, 19),
          head: Math.abs(u - frame.HEAD.u) < frame.HEAD.width * 0.9,
        },
        slope,
      );
    }
  return { n, ground, height };
}

/** A region of the country made from a plan (`Plan`): the first, or one grown after it. */
export function makeLand(asked: Plan): Made {
  const SEED = asked.seed;
  const grown = asked.grown;
  const pace = asked.pace ?? ((): void => undefined);
  const warnings: string[] = [];
  const warn = (said: string): void => {
    warnings.push(said);
  };
  /** Tiles a side of this region, and where its north-west tile lies in the world. */
  const N = grown === undefined ? SIZE : REGION;
  const Q = N / HEIGHT_STEP;
  const [AX, AY] = grown === undefined ? O : [grown.cell[0] * REGION, grown.cell[1] * REGION];
  /** The world's index of this region's first site and town (none before the first's). */
  const [SITE0, TOWN0] = grown === undefined ? [0, 0] : [grown.from.sites, grown.from.towns];

  // ---- Chance, all from the seed: the first region's from the seed alone; a grown region's from it and its place, once
  // the world's frame (its sea's side, coast and hills, drawn first from the seed's own) is known.
  let random = chance(SEED);
  const between = (a: number, b: number): number => a + (b - a) * random();
  function pick<T>(items: readonly T[]): T {
    const item = items[Math.floor(random() * items.length)];
    if (item === undefined) throw new Error("nothing to pick from");
    return item;
  }
  const noises = noiseOf(SEED);
  const { hash, noise, fbm } = noises;

  // ---- The ground. The sea lies along one side of the first region, and on along that side of the world: `u` runs
  // along it and `v` in from it, in world tiles. A region's own tiles are numbered from its north-west corner; `AX` and
  // `AY` (none for the first) set them in the world.
  const W = SIZE;
  const frame = frameOf(random);
  const { SIDE, BAY, HEAD, SHORE, HILLS } = frame;
  const frameU = (x: number, y: number): number => (SIDE === 0 || SIDE === 2 ? y + AY : x + AX);
  const frameV = (x: number, y: number): number =>
    SIDE === 0 ? W - (x + AX) : SIDE === 1 ? W - (y + AY) : SIDE === 2 ? x + AX : y + AY;
  const unframe = (u: number, v: number): XY => {
    const [x, y] = SIDE === 0 ? [W - v, u] : SIDE === 1 ? [u, W - v] : SIDE === 2 ? [v, u] : [u, v];
    return [x - AX, y - AY];
  };
  /** Where this region's `u` begins. */
  const U0 = SIDE === 0 || SIDE === 2 ? AY : AX;
  const COAST = Float32Array.from({ length: N }, (_, k) =>
    grown === undefined
      ? Math.max(30, coastLine({ BAY, HEAD, SHORE }, fbm, k + U0))
      : coastAt({ BAY, HEAD, SHORE }, noises, k + U0),
  );
  const inlandAt = (x: number, y: number): number =>
    frameV(x, y) - (COAST[clamp(Math.floor(frameU(x, y)) - U0, 0, N - 1)] ?? 0);
  const atSea = (x: number, y: number): boolean => inlandAt(x, y) < 0;
  // The rest of a grown region's chance is its own: from the seed and its place.
  if (grown !== undefined) random = chance((hash(grown.cell[0], grown.cell[1], 409) * 4294967296) >>> 0);
  const height = new Float32Array(Q * Q);
  const moist = new Float32Array(Q * Q);
  const woods = new Float32Array(Q * Q);
  for (let j = 0; j < Q; j++)
    for (let i = 0; i < Q; i++) {
      const [x, y] = [i * HEIGHT_STEP + 2 + AX, j * HEIGHT_STEP + 2 + AY];
      height[j * Q + i] = landHeight(frame, noises, x, y, inlandAt(x - AX, y - AY), grown !== undefined);
      moist[j * Q + i] = fbm(x, y, 300, 5);
      woods[j * Q + i] = fbm(x, y, 380, 19);
    }
  const blendEdges = (): void => {
    if (grown !== undefined) meetEdges(height, Q, grown.sides, BLEND);
  };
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
  /** Water along a curve: meanders laid on it, its level falling and its width growing from end to end. */
  function riverAlong(
    curve: readonly XY[],
    swing: number,
    halves: XY,
    levels: XY,
    main: boolean,
    cutAt = (s: number): number => smooth(s / 700),
    margin = 20,
    under?: (x: number, y: number, reach: number) => number,
  ): Water[] {
    const lengths = curve.map((p, k) => Math.hypot(p[0] - (curve[k - 1] ?? p)[0], p[1] - (curve[k - 1] ?? p)[1]));
    const total = lengths.reduce((a, b) => a + b, 0);
    const [wave, phase] = [between(420, 640), between(0, 6.28)];
    const out: Water[] = [];
    let [s, next, last] = [0, 0, Infinity];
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
      const [x, y] = inside([p[0] - ((p[1] - q[1]) / step) * off, p[1] + ((p[0] - q[0]) / step) * off], margin);
      const t = s / total;
      const planned = levels[1] + (levels[0] - levels[1]) * (1 - t) ** 1.3;
      const half = halves[0] + (halves[1] - halves[0]) * t;
      // Where `under` says how low the land lies within reach of its banks, the water never stands above it, and never
      // rises downstream.
      const level =
        under === undefined ? planned : Math.max(SEA_LEVEL, Math.min(planned, last, under(x, y, half + 8) - 0.004));
      last = level;
      out.push({
        x,
        y,
        level,
        half,
        main,
        cut: cutAt(s),
      });
    });
    water.push(...out);
    return out;
  }
  /** A river on one long bend from `from` to `to`, `bend` tiles aside at its middle. */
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
    return riverAlong(curve, swing, halves, levels, main);
  }
  // A grown region's ground meets its neighbours' before its rivers are laid over it, so they run on land as it will lie.
  blendEdges();
  /** Rivers a grown region sends over its edge, for the regions made beside it later. */
  const outflows: Flow[] = [];
  if (grown === undefined) {
    const spring = inside(unframe(HILLS.u + between(-200, 200), HILLS.v - between(150, 350)), 60);
    const mouth = unframe(BAY.u, (COAST[Math.floor(BAY.u)] ?? 0) - 60);
    const main = river(
      spring,
      mouth,
      pick([-1, 1]) * between(250, 550),
      between(70, 110),
      [3, 7],
      [sample(height, ...spring), SEA_LEVEL],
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
  } else growRivers(grown);
  // Where a grown region's rivers go: the way out over each side, the side a point is nearest, the shore nearest it.
  function sideOf(p: XY): Side {
    const d = [p[1], N - p[1], p[0], N - p[0]];
    return SIDES[d.indexOf(Math.min(...d))] ?? "n";
  }
  // The shore nearest a point, a little out to sea; null where this region has none in reach.
  function shoreNear(from: XY): XY | null {
    let [best, at] = [Infinity, null as XY | null];
    for (let y = 32; y < N - 32; y += 16)
      for (let x = 32; x < N - 32; x += 16) {
        if (inlandAt(x, y) > -40 || inlandAt(x, y) < -120) continue;
        const d = Math.hypot(x - from[0], y - from[1]);
        if (d < best) [best, at] = [d, [x, y]];
      }
    return at;
  }
  /**
   * A grown region's rivers: each that comes in over its edge carries on, and where none does a spring rises in its high
   * ground (most often). Each runs to the sea where this region has a shore, else out over an edge facing the sea that no
   * region holds yet (its middle half, so it never runs along a made one), else over any such edge, else into a mere.
   */
  function growRivers(g: RegionPlan): void {
    const seaward = unframe(0, -1);
    const seaDir = unit(unframe(0, 0), seaward);
    // The river's way out: the sea, an open edge facing it, any open edge, or none (a mere).
    const outTo = (from: XY, came: Side | null): { at: XY; heading: XY | null; sea: boolean } => {
      const sea = shoreNear(from);
      if (sea !== null) return { at: sea, heading: null, sea: true };
      const sides = SIDES.filter((side) => g.open[side] && side !== came).toSorted((a, b) => {
        const [ta, tb] = [stepOver(a), stepOver(b)];
        return tb[0] * seaDir[0] + tb[1] * seaDir[1] - (ta[0] * seaDir[0] + ta[1] * seaDir[1]);
      });
      const side = sides[0];
      if (side === undefined) {
        const [cx, cy] = [N / 2 + between(-N / 6, N / 6), N / 2 + between(-N / 6, N / 6)];
        return { at: [cx, cy], heading: null, sea: false };
      }
      const along2 = between(N / 4, (3 * N) / 4);
      const at: XY = side === "n" ? [along2, 0] : side === "s" ? [along2, N] : side === "w" ? [0, along2] : [N, along2];
      return { at, heading: stepOver(side), sea: false };
    };
    const runs: { from: XY; heading: XY | null; level: number; half: number; came: Side | null }[] = g.inflows.map(
      (f) => {
        const at: XY = [f.x - AX, f.y - AY];
        return {
          from: at,
          heading: [Math.cos(f.heading), Math.sin(f.heading)],
          level: f.level,
          half: f.half,
          came: sideOf(at),
        };
      },
    );
    if (runs.length === 0 && random() < 0.75) {
      // A spring where the ground is highest, away from the edges.
      let [top, at] = [-Infinity, null as XY | null];
      for (let j = 64; j < Q - 64; j += 4)
        for (let i = 64; i < Q - 64; i += 4)
          if ((height[j * Q + i] ?? 0) > top)
            [top, at] = [height[j * Q + i] ?? 0, [i * HEIGHT_STEP + 2, j * HEIGHT_STEP + 2]];
      if (at !== null && top > 0.36) runs.push({ from: at, heading: null, level: top, half: 2.5, came: null });
    }
    for (const r of runs) {
      const out = outTo(r.from, r.came);
      const len = Math.hypot(out.at[0] - r.from[0], out.at[1] - r.from[1]);
      if (len < 200) continue;
      const dir = unit(r.from, out.at);
      const [h0, h1] = [r.heading ?? dir, out.heading ?? (out.sea ? seaDir : dir)];
      const aside = pick([-1, 1]) * between(0.1, 0.3) * len;
      const p1: XY = [r.from[0] + (h0[0] * len) / 3 - dir[1] * aside, r.from[1] + (h0[1] * len) / 3 + dir[0] * aside];
      const p2: XY = [out.at[0] - (h1[0] * len) / 3 - dir[1] * aside, out.at[1] - (h1[1] * len) / 3 + dir[0] * aside];
      const curve = Array.from({ length: 4001 }, (_, k): XY => {
        const [t, u] = [k / 4000, 1 - k / 4000];
        return [
          u ** 3 * r.from[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * out.at[0],
          u ** 3 * r.from[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * out.at[1],
        ];
      });
      // Down to the sea's level at a mouth; at an edge, by the share of the way to the shore it has come.
      const inlandFrom = Math.max(1, inlandAt(...r.from));
      const level = out.sea
        ? SEA_LEVEL
        : out.heading === null
          ? Math.max(SEA_LEVEL + 0.02, r.level - 0.06)
          : SEA_LEVEL + (r.level - SEA_LEVEL) * clamp(inlandAt(...out.at) / inlandFrom, 0.3, 0.85);
      const halves: XY = [r.half, Math.min(9, r.half + (len / N) * 3)];
      const came = r.came !== null;
      const laid = riverAlong(
        curve,
        between(50, 90),
        halves,
        [r.level, level],
        true,
        (s) => (came ? 1 : smooth(s / 700)),
        0,
        // The lowest land at the point and round it at `away`, where its banks will be.
        (x, y, away) => {
          let low = sample(height, x, y);
          for (let k = 0; k < 8; k++)
            low = Math.min(
              low,
              sample(height, x + away * Math.cos((k * Math.PI) / 4), y + away * Math.sin((k * Math.PI) / 4)),
            );
          return low;
        },
      );
      // A river that ends inland ends in a mere: its water widening round its end.
      if (out.heading === null && !out.sea) {
        const end = laid.at(-1);
        if (end !== undefined)
          for (let k = 1; k <= 12; k++)
            water.push({
              ...end,
              x: end.x + dir[0] * k * 4,
              y: end.y + dir[1] * k * 4,
              half: end.half + 3 * k,
              cut: 1,
            });
      }
      if (out.heading !== null)
        outflows.push({
          x: out.at[0] + AX,
          y: out.at[1] + AY,
          level: laid.at(-1)?.level ?? level,
          half: halves[1],
          heading: Math.atan2(out.heading[1], out.heading[0]),
        });
    }
  }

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
    if (w === undefined || d >= 240) continue;
    // The first region's valleys are cut wholly within 8 tiles of the water; a grown region's come to it over 16 more.
    const near2 = grown === undefined ? (d < w.half + 8 ? 1 : 0) : smooth((w.half + 24 - d) / 16);
    const fallen = h + (w.level + (Math.max(h, w.level) - w.level) * smooth(d / 240) - h) * Math.max(w.cut, near2);
    // A grown region's valleys only ever cut down: land lower than a river beside it is left as it lies.
    if (grown === undefined || fallen < h) height[t] = fallen;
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
  blendEdges();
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
    Math.hypot(
      sample(height, x + 6, y) - sample(height, x - 6, y),
      sample(height, x, y + 6) - sample(height, x, y - 6),
    ) *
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
  const lie: Lie = {
    x: 0,
    y: 0,
    inland: 0,
    h: 0,
    river: 0,
    half: 0,
    grain: 0,
    lumps: 0,
    damp: 0,
    woods: 0,
    head: false,
  };
  for (let y = 0; y < N; y++) {
    pace();
    for (let x = 0; x < N; x++) {
      const inland = inlandAt(x, y);
      riverNear(x, y);
      const grain = noise((x + AX) / 14, (y + AY) / 14, 3);
      // One record for every tile, filled in place: a new one a tile would be four million to collect.
      lie.x = x;
      lie.y = y;
      lie.inland = inland;
      lie.h = sample(height, x, y);
      lie.river = near.d;
      lie.half = water[near.k]?.half ?? 0;
      lie.grain = grain;
      lie.lumps = noise((x + AX) / 45, (y + AY) / 45, 5);
      lie.damp = sample(moist, x, y);
      lie.woods = sample(woods, x, y);
      lie.head = Math.abs(frameU(x, y) - HEAD.u) < HEAD.width * 0.9;
      ground[y * N + x] = lieOf(lie, slopeAt);
      count(cells, (y >> 6) * C + (x >> 6), 1 / CELL ** 2, kindAt(x, y), inland < 0);
      count(roadCells, (y >> 4) * R + (x >> 4), 1 / ROADCELL ** 2, kindAt(x, y), inland < 0);
    }
  }

  // ---- Where each town stands: the 64-tile cell whose ground best suits its kind, clear of the others.
  interface Spot {
    readonly kind: TownKind;
    readonly name: string;
    readonly plan: TownPlan;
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
  /** Where a harbour looks to stand along the coast: the first region's bay, a grown region's middle. */
  const bayU = grown === undefined ? BAY.u : U0 + N / 2;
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
          Math.abs(inlandAt(x, y) - HARBOUR_INLAND) / 50 -
          Math.abs(frameU(x, y) - bayU) / 700 -
          // Nearer the capital, so its streets have more of the minute.
          Math.hypot(x - (spots[0]?.x ?? x), y - (spots[0]?.y ?? y)) / 700 -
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
  /**
   * A grown region's town is of the kind its land makes it: a harbour on a shore, a crossing on a wide river, a hill town
   * on high ground, a town at a wood's edge among woods; else an open town. Judged on the land a town may stand on.
   */
  function kindHere(): TownKind {
    let [sea, trees, high, n] = [0, 0, 0, 0];
    for (let c = 0; c < C * C; c++) {
      const [x, y] = [cellX(c), cellY(c)];
      if (Math.min(x, y, N - x, N - y) < 380) continue;
      [sea, trees, high, n] = [
        sea + (cells.sea[c] ?? 0),
        trees + (cells.trees[c] ?? 0),
        high + (cellHeight[c] ?? 0),
        n + 1,
      ];
    }
    const wide = water.some((w) => w.half >= 4.5 && Math.min(w.x, w.y, N - w.x, N - w.y) > 500);
    // A harbour where one may stand: squares a town may stand on within a short street of the shore.
    let shore = 0;
    for (let c = 0; c < C * C; c++) {
      const [x, y] = [cellX(c), cellY(c)];
      const inland = inlandAt(x, y);
      if (Math.min(x, y, N - x, N - y) >= 380 && inland >= HARBOUR_INLAND - 15 && inland < 200) shore++;
    }
    if (shore >= 6 || sea / n > 0.04) return "harbour";
    if (wide) return "crossing";
    if (high / n > 0.5) return "hills";
    if (trees / n > 0.3) return "wood-edge";
    return "open";
  }
  /** Towns made before, in this region's tiles, which a grown region's town stands apart from as the first's do. */
  const elsewhere = (grown?.towns ?? []).map(([x, y]): XY => [x - AX, y - AY]);
  for (const kind of grown === undefined ? ORDER : [kindHere()]) {
    const plan = PLANS[kind];
    const capital = spots[0];
    let best: { x: number; y: number; score: number } | null = null;
    for (let c = 0; c < C * C; c++) {
      const [x, y] = [cellX(c), cellY(c)];
      if (
        Math.min(x, y, N - x, N - y) < (kind === "capital" ? 900 : 380) ||
        inlandAt(x, y) < (kind === "harbour" ? HARBOUR_INLAND - 15 : 60)
      )
        continue;
      if (capital !== undefined && Math.hypot(x - capital.x, y - capital.y) > FARTHEST) continue;
      // Towns stand apart enough that each has its own ground; what lies between is shared by nearness (`owns`).
      if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < (s.kind === "capital" ? 1350 : 1000))) continue;
      if (elsewhere.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 1000)) continue;
      const score = suits(kind, x, y, plan.radius) + 0.6 * random();
      if (best === null || score > best.score) best = { x, y, score };
    }
    if (best === null) throw new Error(`seed ${SEED}: nowhere for a ${kind} town`);
    const name =
      grown === undefined
        ? pick(NAMES[kind].filter((n) => !spots.some((s) => s.name === n)))
        : townName(kind, grown.names);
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
  // A harbour's square stands back from its nearest shore by its ring and a short quay street: its quay is built from there.
  for (const s of spots.filter((t) => t.kind === "harbour")) {
    let [sea, best] = [s as { x: number; y: number }, Infinity];
    for (let dy = -200; dy <= 200; dy += 2)
      for (let dx = -200; dx <= 200; dx += 2)
        if (Math.hypot(dx, dy) < best && atSea(s.x + dx, s.y + dy))
          [sea, best] = [{ x: s.x + dx, y: s.y + dy }, Math.hypot(dx, dy)];
    if (best === Infinity) continue;
    const [dx, dy] = [(s.x - sea.x) / best, (s.y - sea.y) / best];
    [s.x, s.y] = [Math.round(sea.x + dx * HARBOUR_SHORE), Math.round(sea.y + dy * HARBOUR_SHORE)];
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
  const RING = 11;
  const RING_RADIUS = 13;
  interface Exit {
    readonly at: XY;
    readonly out: number;
    readonly s: number;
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
    const [x0, y0, x1, y1, r, cx] = [
      q.x - RING,
      q.y - RING,
      q.x + q.w + RING,
      q.y + q.h + RING,
      RING_RADIUS,
      q.x + q.w / 2,
    ];
    const arc = (ax: number, ay: number, a0: number): Piece => ({ arc: [ax, ay, r, a0, a0 + Math.PI / 2] });
    const ring = addWay(
      "lane",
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
    exits[id] = sides.map(([at, out]) => ({ at, out, s: sOn(w, at) % w.length, used: false }));
    mouths[id] = [
      [q.x, n[1]],
      [cx, q.y + q.h],
      [q.x + q.w, n[1]],
    ].map(([mx = 0, my = 0], k): Mouth => {
      const e = exits[id]?.[k] ?? { at: O, out: 0, s: 0 };
      const m = node([mx, my]);
      fixed.add(addWay("lane", [{ line: [e.at[0], e.at[1], mx, my] }], id, joinAt(ring, e.s).node, m));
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
    // A little noise, so where the ground is even a road still wanders as it would have been walked.
    return (
      1 +
      14 * slopeAt(x, y) +
      1.5 * (roadCells.trees[c] ?? 0) +
      8 * (roadCells.rough[c] ?? 0) +
      bridge +
      2.5 * noise((x + AX) / 220, (y + AY) / 220, 47)
    );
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
  const SQUARE_LEAD = 100;
  /** A town's ring on the network once a road reaches it, so later roads may join it there. */
  function onNetwork(t: number, cost: number): void {
    const w = ways[rings[t] ?? -1];
    if (w === undefined) return;
    for (let s = 0; s <= w.length; s += 4) {
      const c = cellOf(...pointOf(w, s));
      if ((network.way[c] ?? -2) === -2) [network.way[c], network.s[c], network.cost[c]] = [rings[t] ?? -1, s, cost];
    }
  }
  const capitalCell = cellOf(capital.x, capital.y);
  onNetwork(0, 0);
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
  /**
   * A road from `goal` to the network, the cheapest way over the ground, joining it where it first meets it: into a town
   * at its ring's free exit facing the way it comes, or onto the way it met. It leaves by `out` (a town's ring exit facing
   * its way, or a road coming in over the region's edge), straight on for `SQUARE_LEAD`, so it meets a square square-on.
   * The network's cost where it now reaches, or null where no road was laid.
   */
  function layRoad(goal: XY, t: number, out: (toward: XY) => { at: XY; out: number; node: number }): number | null {
    const path = cheapest(cellOf(goal[0], goal[1]));
    const meet = path.at(-1) ?? capitalCell;
    const onto = network.way[meet] ?? -1;
    const target = ways[onto];
    let end = { s: 0, node: towns[0]?.node ?? 0 };
    /** Where the road turns to meet the way it joins square on, so a ride turning onto it takes no hairpin. */
    let approach: XY | null = null;
    let last: XY = nodes[end.node] ?? O;
    const into = rings.indexOf(onto);
    const prev = path.at(-2) ?? meet;
    const town2 = spots[into];
    const exit =
      town2 === undefined
        ? undefined
        : exitFor(into, Math.atan2(Math.floor(prev / R) * ROADCELL + 8 - town2.y, (prev % R) * ROADCELL + 8 - town2.x));
    if (exit !== undefined && town2 !== undefined) {
      // Into a town at its ring's free exit facing the way it comes, along that exit's axis.
      [end, approach, last] = [{ s: 0, node: leave(into, exit) }, beyond(exit.at, exit.out, SQUARE_LEAD), exit.at];
    } else if (target !== undefined) {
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
      const at =
        [nearestOn(40, true), nearestOn(160, true), nearestOn(40, false)].find((b) => b.d < Infinity)?.s ?? base;
      end = joinAt(onto, at);
      const h = atS(target, end.s).heading;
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
    const first = out(toward);
    const from = first.node;
    const lead = beyond(first.at, first.out, SQUARE_LEAD);
    const route = simplify(
      [
        lead,
        ...cells2.filter(
          (p) =>
            far2(p, first.at, 1.5 * Math.hypot(lead[0] - first.at[0], lead[1] - first.at[1])) &&
            (approach === null || far2(p, last, 1.5 * Math.hypot(approach[0] - last[0], approach[1] - last[1]))),
        ),
        ...(approach === null ? [] : [approach]),
      ],
      12,
    );
    const id = addWay("road", fit([first.at, ...route, last], ROAD_RADIUS), t, from, end.node);
    const way = ways[id];
    if (way === undefined) return null;
    const meetCost = network.cost[meet] ?? 0;
    for (let s = 0; s <= way.length; s += 4) {
      const c = cellOf(...pointOf(way, s));
      if ((network.way[c] ?? -2) === -2)
        [network.way[c], network.s[c], network.cost[c]] = [id, s, meetCost + ((way.length - s) / ROADCELL) * 0.8];
    }
    return meetCost + (way.length / ROADCELL) * 0.8;
  }
  for (const t of spots
    .map((_, i) => i)
    .slice(1)
    .toSorted((a, b) => fromCapital(spots[a] ?? capital) - fromCapital(spots[b] ?? capital))) {
    const spot = spots[t];
    const town = towns[t];
    if (spot === undefined || town === undefined) continue;
    const cost = layRoad([spot.x, spot.y], t, (toward) => {
      const first = exitFor(t, Math.atan2(toward[1] - spot.y, toward[0] - spot.x));
      if (first === undefined) throw new Error(`seed ${SEED}: ${spot.name}'s ring has no way out`);
      return { at: first.at, out: first.out, node: leave(t, first) };
    });
    // Its ring is on the network now, so later roads may join it.
    if (cost !== null) onNetwork(t, cost);
  }
  /**
   * A grown region's roads in from the regions made before it: from where each comes over its edge, on to the network
   * (its town first), nearest the town first. Each ends at its own node on the edge, which the road laid over the land
   * beyond it (`Grown.links`) ends at too.
   */
  const entries = (grown?.links ?? []).map((l) => {
    const last = l.stretches.at(-1);
    const end =
      last === undefined
        ? null
        : along({ a: 0, b: 0, kind: "road", pieces: last }, edgeLength({ a: 0, b: 0, kind: "road", pieces: last }));
    const at: XY = end === null ? [l.at[0] - AX, l.at[1] - AY] : [Math.round(end.x - AX), Math.round(end.y - AY)];
    return { link: l, at, out: end?.heading ?? INWARD[sideOf(at)], node: node(at) };
  });
  for (const e of entries.toSorted(
    (a, b) =>
      Math.hypot(a.at[0] - capital.x, a.at[1] - capital.y) - Math.hypot(b.at[0] - capital.x, b.at[1] - capital.y),
  ))
    layRoad(e.at, 0, () => ({ at: e.at, out: e.out, node: e.node }));
  /**
   * A grown region's ports: a road out to the middle of each side it is asked to (one no region holds yet, with land
   * beyond), ending square on at its edge, where the region made there later begins its own road. On dry ground about
   * the middle of the side, nearest a place its hash picks.
   */
  const ports = (grown?.ports ?? []).flatMap((side) => {
    const want = Math.round(
      N * (0.4 + 0.2 * hash(grown?.cell[0] ?? 0, grown?.cell[1] ?? 0, 411 + SIDES.indexOf(side))),
    );
    for (let k = 0; k <= N / 4; k += 16)
      for (const a of [want - k, want + k]) {
        const at: XY = side === "n" ? [a, 0] : side === "s" ? [a, N] : side === "w" ? [0, a] : [N, a];
        const inside2: XY = [at[0] + Math.cos(INWARD[side]) * 24, at[1] + Math.sin(INWARD[side]) * 24];
        if (inlandAt(...inside2) < 60 || !Number.isFinite(roadCost[cellOf(...inside2)] ?? Infinity)) continue;
        const n = node(at);
        if (layRoad(at, 0, () => ({ at, out: INWARD[side], node: n })) === null) continue;
        return [{ node: n, at }];
      }
    warn(`seed ${SEED}: no port to the ${side}`);
    return [];
  });

  // ---- Towns grown from their squares.
  const BAD = N / 8;
  const bad = new Uint8Array(BAD * BAD);
  const BAD_GROUND = new Set([G("water"), G("shallows"), G("rock"), G("face"), G("marsh")]);
  /**
   * A grown region builds nothing near its edges: 100 tiles from an edge with a region made beyond it (whose sites may
   * come near its own edge), 56 from one without (the region made there later keeps its 100), so no two towns' sites come
   * within 100 tiles of each other over an edge. The first region has no such margin.
   */
  const MARGIN: Readonly<Record<Side, number>> =
    grown === undefined
      ? { n: 0, s: 0, w: 0, e: 0 }
      : {
          n: grown.open.n ? 56 : 100,
          s: grown.open.s ? 56 : 100,
          w: grown.open.w ? 56 : 100,
          e: grown.open.e ? 56 : 100,
        };
  const atEdge = (x: number, y: number): boolean =>
    grown !== undefined && (y < MARGIN.n || N - 1 - y < MARGIN.s || x < MARGIN.w || N - 1 - x < MARGIN.e);
  /** Whether nothing is built on a tile: water, rock, marsh, the shore, or a grown region's margin. */
  const tileBad = (x: number, y: number): boolean =>
    BAD_GROUND.has(kindAt(x, y)) || inlandAt(x, y) < 14 || atEdge(x, y);
  for (let y = 0; y < N; y++) {
    pace();
    for (let x = 0; x < N; x++) if (tileBad(x, y)) bad[(y >> 3) * BAD + (x >> 3)] = 1;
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
  const laid: (Omit<Site, "id" | "name" | "faces" | "yard"> & { readonly far: number })[] = [];
  const features: Feature[] = [];
  /** A town's square, its houses and its ring street, which sites keep outside. */
  const taken: Rect[] = towns.map(({ square: q }) => {
    const m = RING + ROOM.road / 2 + 1;
    return { x: q.x - m, y: q.y - m, w: q.w + 2 * m, h: q.h + 2 * m };
  });

  /** Seconds a town's farthest gate keeps clear of the minute, and what a start, a stop or a corner costs a ride. */
  const SPARE = 5;
  const TURN_COST = 0.5;
  /** Seconds from the capital's node to every node, at each way's pace, along the ways laid so far. */
  function secondsFromCapital(): Map<number, number> {
    const next = new Map<number, [number, number][]>();
    for (const w of ways) {
      const js = w.joins.toSorted((a, b) => a.s - b.s);
      for (let k = 1; k < js.length; k++) {
        const [a, b] = [js[k - 1], js[k]];
        if (a === undefined || b === undefined) continue;
        const t = (b.s - a.s) / PACE[w.kind] + TURN_COST;
        next.set(a.node, [...(next.get(a.node) ?? []), [b.node, t]]);
        next.set(b.node, [...(next.get(b.node) ?? []), [a.node, t]]);
      }
    }
    const best = new Map<number, number>([[towns[0]?.node ?? 0, 0]]);
    const open = [towns[0]?.node ?? 0];
    while (open.length > 0) {
      open.sort((a, b) => (best.get(b) ?? 0) - (best.get(a) ?? 0));
      const at = open.pop() ?? 0;
      for (const [to, t] of next.get(at) ?? []) {
        const d = (best.get(at) ?? 0) + t;
        if (d < (best.get(to) ?? Infinity)) {
          best.set(to, d);
          open.push(to);
        }
      }
    }
    return best;
  }
  const secs = secondsFromCapital();
  /**
   * A harbour's quay, built from the shore outward: a quay street from one of its ring's free exits, along its axis, to
   * the shore (no further than `QUAY_STREET` from the square), then a pier `FEATURE_SIZE.quay` across out over the
   * shallows from where the street meets the sea, never within two tiles of deep water, its end at sea and all of it
   * within `QUAY_REACH` of the square. The nearest shore wins, then the longest pier. Null where no exit has the sea that
   * near.
   */
  const QUAY_STREET = 30;
  /** Whether deep water (the sea's, two depth steps out) lies under a rectangle or a tile beside it. */
  function deepBy(r: Rect): boolean {
    for (let y = r.y - 1; y <= r.y + r.h; y++)
      for (let x = r.x - 1; x <= r.x + r.w; x++) {
        const b = ground[y * N + x] ?? 0;
        if ((b & 15) === G("water") && b >> 4 < 8 && b >> 4 >= 2) return true;
      }
    return false;
  }
  const QUAY_REACH = 40;
  function quayFor(id: number): { exit: Exit; end: XY; rect: Rect } | null {
    const [wide, long] = FEATURE_SIZE.quay;
    let best: { exit: Exit; end: XY; rect: Rect; shore: number; len: number } | null = null;
    for (const e of exits[id] ?? []) {
      if (e === undefined || e.used) continue;
      const [ux, uy] = [Math.round(Math.cos(e.out)), Math.round(Math.sin(e.out))];
      const row = (d: number): XY[] =>
        Array.from({ length: wide }, (_, k): XY => {
          const c = beyond(e.at, e.out, d);
          const off = k - (wide - 1) / 2;
          return [c[0] - uy * off, c[1] + ux * off];
        });
      // Where its line meets the sea; a beach may run under its first rows, its end is at sea, whole.
      let shore = 1;
      while (shore <= QUAY_STREET - RING && !atSea(...beyond(e.at, e.out, shore))) shore++;
      if (shore > QUAY_STREET - RING) continue;
      const rectOf = (len: number): Rect => {
        const ends = [...row(shore), ...row(shore + len - 1)];
        const [xs, ys] = [ends.map((p) => p[0]), ends.map((p) => p[1])];
        const [x0, y0] = [Math.floor(Math.min(...xs)), Math.floor(Math.min(...ys))];
        return { x: x0, y: y0, w: Math.floor(Math.max(...xs)) - x0 + 1, h: Math.floor(Math.max(...ys)) - y0 + 1 };
      };
      // As long as it may be, then shorter till no deep water lies under it or a tile beside it.
      let len = Math.min(long, QUAY_REACH - 1 - RING - shore);
      while (len >= 6 && (!row(shore + len - 1).every(([x, y]) => atSea(x, y)) || deepBy(rectOf(len)))) len--;
      if (len < 6) continue;
      if (best !== null && (shore > best.shore || (shore === best.shore && len <= best.len))) continue;
      best = { exit: e, end: beyond(e.at, e.out, shore + len - 1), rect: rectOf(len), shore, len };
    }
    return best === null ? null : { exit: best.exit, end: best.end, rect: best.rect };
  }

  // ---- Towns grown as villages. Farmsteads are scattered over good ground round each town, thicker near its heart and
  // at road crossings, each its stamp's box with room to grow round it. A lane runs to each from the ways already laid,
  // the cheapest way over the land (round woods, along valleys), stopping where it first meets a way, so lanes fork and
  // share their first stretch. Nearest the heart first, within the minute; a town's farthest four are its outposts.
  /** The stamps a site may hold, 4 tiles clear all round (`packages/country/src/stamp.ts`): the homestead, rings 2 and 3. */
  const STAMPS: readonly XY[] = [
    [48 + 8, 36 + 8],
    [80 + 8, 60 + 8],
    [112 + 8, 84 + 8],
  ];
  /** Tiles from a gate to its stamp's box, and from a gate out to where its lane may first turn. */
  const GATE_BACK = 3;
  const GATE_RUN = 20;
  /** The tightest arc a lane is laid with: tighter, a bend near the diagonal cannot be painted one width. */
  const LANE_RADIUS = 22;
  /** From a join out to where a lane may first turn, so it meets the way it joins near square on. */
  const JOIN_RUN = 36;
  /** Each laid site's stamp, the area it grows to, and the way from its gate into its box. */
  const stampOf: number[] = [];
  const target: number[] = [];
  const inward: XY[] = [];
  /** Whether a lane may cross a tile on a bridge: a river's water, away from the sea. */
  const bridged = (x: number, y: number): boolean =>
    [G("water"), G("shallows")].includes(kindAt(x, y)) && inlandAt(x, y) >= 60;
  /** How a lane's 8-tile cell costs to cross: up a slope and through a wood dearer, a little noise so none runs straight. */
  const laneCost = new Float32Array(BAD * BAD);
  {
    const [trees, wetCell, hard] = [new Uint16Array(BAD * BAD), new Uint8Array(BAD * BAD), new Uint8Array(BAD * BAD)];
    for (let y = 0; y < N; y++) {
      pace();
      for (let x = 0; x < N; x++) {
        const c = (y >> 3) * BAD + (x >> 3);
        if (kindAt(x, y) === G("trees")) trees[c] = (trees[c] ?? 0) + 1;
        if (bridged(x, y)) wetCell[c] = 1;
        else if (tileBad(x, y)) hard[c] = 1;
      }
    }
    laneCost.forEach((_, c) => {
      const [x, y] = [(c % BAD) * 8 + 4, Math.floor(c / BAD) * 8 + 4];
      laneCost[c] =
        hard[c] === 1
          ? Infinity
          : 1 +
            18 * slopeAt(x, y) +
            3 * ((trees[c] ?? 0) / 64) +
            1.2 * noise((x + AX) / 48, (y + AY) / 48, 51) +
            14 * (wetCell[c] ?? 0);
    });
  }
  /** The ways a lane may meet, by cell: the way and how far along it; and the cells no lane may cross. */
  const net = new Int32Array(BAD * BAD).fill(-1);
  const netS = new Float32Array(BAD * BAD);
  const blocked = new Uint8Array(BAD * BAD);
  const pending = new Uint8Array(BAD * BAD);
  /** Tiles a laid stamp's box covers (and a tile round it), which no lane crosses. */
  const coreAt = new Uint8Array(N * N);
  function onNet(id: number, toGate = false): void {
    const w = ways[id];
    if (w === undefined) return;
    // A lane's last stretch is its farmstead's way in: nothing joins it there.
    for (let s = 0; s <= w.length - (toGate ? 30 : 0); s += 2) {
      const [x, y] = pointOf(w, s);
      const c = (Math.floor(y) >> 3) * BAD + (Math.floor(x) >> 3);
      if ((net[c] ?? 0) < 0) [net[c], netS[c]] = [id, s];
    }
  }
  ways.forEach((w, i) => {
    if ((w.kind === "road" || w.kind === "lane") && (!fixed.has(i) || rings.includes(i))) onNet(i);
  });
  const cellsIn = (r: Rect, m: number, f: (c: number) => void): void => {
    for (let j = Math.max(0, (r.y - m) >> 3); j <= Math.min(BAD - 1, (r.y + r.h + m) >> 3); j++)
      for (let i = Math.max(0, (r.x - m) >> 3); i <= Math.min(BAD - 1, (r.x + r.w + m) >> 3); i++) f(j * BAD + i);
  };
  for (const r of taken) cellsIn(r, 0, (c) => (blocked[c] = 1));
  /** Junctions on the roads outside the towns, where hamlets gather. */
  const crossings: XY[] = ways
    .flatMap((w) => (w.kind === "road" ? w.joins.filter((j) => j.s > 1 && j.s < w.length - 1) : []))
    .map((j) => nodes[j.node] ?? O)
    .filter(([x, y]) => !taken.some((r) => overlaps(r, { x, y, w: 0, h: 0 }, 40)));
  /** Whether (x, y) is a town's with `m` tiles to spare before another's land begins, the capital's counting for more. */
  function ownsBy(id: number, x: number, y: number, m: number): boolean {
    const mine = spots[id];
    if (mine === undefined) return false;
    const by = (s: Spot): number => Math.hypot(s.x - x, s.y - y) / (s.kind === "capital" ? 1.5 : 1);
    return (
      // Past the least margin, the reach's edge wanders as the border does.
      Math.hypot(mine.x - x, mine.y - y) <= mine.plan.radius * REACH - Math.max(0, m - APART_BY) &&
      spots.every((s, i) => i === id || by(mine) + m <= by(s))
    );
  }
  /** The cheapest 8-tile cells from `from` to the nearest way (Dijkstra, given up past `limit`), the way's cell first. */
  function laneCells(from: XY, limit: number): number[] | null {
    const start = (Math.floor(from[1]) >> 3) * BAD + (Math.floor(from[0]) >> 3);
    const dist = new Float32Array(BAD * BAD).fill(Infinity);
    const prev = new Int32Array(BAD * BAD).fill(-1);
    const done = new Uint8Array(BAD * BAD);
    const heap = new Heap(dist);
    dist[start] = 0;
    heap.push(start);
    const nearNet = (c: number): boolean => {
      const [i, j] = [c % BAD, Math.floor(c / BAD)];
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++)
          if ((net[clamp(j + dj, 0, BAD - 1) * BAD + clamp(i + di, 0, BAD - 1)] ?? -1) >= 0) return true;
      return false;
    };
    for (let c = heap.pop(); c >= 0; c = heap.pop()) {
      if (done[c] === 1) continue;
      done[c] = 1;
      if ((net[c] ?? -1) >= 0 && c !== start) {
        const path = [c];
        for (let p = prev[c] ?? -1; p >= 0; p = prev[p] ?? -1) path.push(p);
        return path;
      }
      if ((dist[c] ?? 0) > limit) return null;
      const [i, j] = [c % BAD, Math.floor(c / BAD)];
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const [ni, nj] = [i + di, j + dj];
          if ((di === 0 && dj === 0) || ni < 0 || nj < 0 || ni >= BAD || nj >= BAD) continue;
          const n = nj * BAD + ni;
          const way = (net[n] ?? -1) >= 0;
          if (!way && (blocked[n] === 1 || !Number.isFinite(laneCost[n] ?? Infinity))) continue;
          const here = c === start ? 1 : (laneCost[c] ?? 1);
          const step =
            ((here + (way ? 1 : (laneCost[n] ?? 1))) / 2) * Math.hypot(di, dj) +
            (!way && nearNet(n) ? 3 : 0) +
            6 * (pending[n] ?? 0);
          if ((dist[c] ?? 0) + step < (dist[n] ?? 0)) {
            [dist[n], prev[n]] = [(dist[c] ?? 0) + step, c];
            heap.push(n);
          }
        }
    }
    return null;
  }
  /** The headings of the ways leaving a node. */
  function waysAt(n: number): number[] {
    const out: number[] = [];
    for (const w of ways)
      for (const j of w.joins) {
        if (j.node !== n) continue;
        if (j.s > 0.01) out.push(atS(w, Math.max(0, j.s - 0.5)).heading + Math.PI);
        if (j.s < w.length - 0.01) out.push(atS(w, Math.min(w.length, j.s + 0.5)).heading);
      }
    return out;
  }
  /** Seconds from the capital to `s` along way `id`, by its nearest timed join. */
  const timeOn = (id: number, s: number): number => {
    const w = ways[id];
    return Math.min(
      ...(w?.joins ?? []).map((j) => (secs.get(j.node) ?? Infinity) + Math.abs(j.s - s) / PACE[w?.kind ?? "lane"]),
    );
  };
  const centre = (c: number): XY => [(c % BAD) * 8 + 4, Math.floor(c / BAD) * 8 + 4];
  interface Stead {
    readonly box: Rect;
    readonly gate: XY;
    readonly out: XY;
    readonly stamp: number;
    readonly target: number;
    readonly r: number;
    readonly rho: number;
  }
  /** A lane from the ways to a farmstead's gate, laid if it is clear and the gate within the minute: the seconds, or null. */
  function layLane(st: Stead, town: number): { node: number; t: number } | null {
    const outAt: XY = [st.gate[0] + st.out[0] * GATE_RUN, st.gate[1] + st.out[1] * GATE_RUN];
    const path = laneCells(outAt, 260);
    const meet = path?.[0];
    if (path === null || meet === undefined) return null;
    const wi = net[meet] ?? -1;
    const w = ways[wi];
    if (w === undefined) return null;
    const m = centre(meet);
    const base = netS[meet] ?? 0;
    const from = centre(path[1] ?? meet);
    const sideAt = (t: number): number => {
      const [p, ht] = [pointOf(w, t), atS(w, t).heading];
      return Math.sign((from[0] - p[0]) * -Math.sin(ht) + (from[1] - p[1]) * Math.cos(ht)) || 1;
    };
    let s = -1;
    let best = Infinity;
    for (let t = Math.max(0, base - 90); t <= Math.min(w.length, base + 90); t += 0.5) {
      const p = pointOf(w, t);
      const d = Math.hypot(p[0] - m[0], p[1] - m[1]);
      // A join of its own away from the others (one within two tiles would move its start off its first straight).
      if (d < best && roomAt(w, t) && !w.joins.some((j) => Math.abs(j.s - t) < 2)) [best, s] = [d, t];
    }
    // Or a join already there, exactly, as a crossroads: up to 4 ways a node, each at least 50° from the others.
    for (const j of w.joins) {
      const p = pointOf(w, j.s);
      const d = Math.hypot(p[0] - m[0], p[1] - m[1]);
      if (d >= best || Math.abs(j.s - base) > 90 || !roomAt(w, j.s)) continue;
      const ht = atS(w, j.s).heading + (sideAt(j.s) * Math.PI) / 2;
      const ways2 = waysAt(j.node);
      if (ways2.length < 4 && ways2.every((a) => Math.abs(wrap(a - ht)) >= (50 * Math.PI) / 180)) [best, s] = [d, j.s];
    }
    if (s < 0) return null;
    const meetAt = pointOf(w, s);
    const h = atS(w, s).heading;
    const side = sideAt(s);
    const lead: XY = [meetAt[0] - Math.sin(h) * side * JOIN_RUN, meetAt[1] + Math.cos(h) * side * JOIN_RUN];
    // Nothing near the lead or the gate's run, so the arcs there have room and the lane meets its way square on.
    const mid = path
      .slice(1)
      .map(centre)
      .filter((p) => far2(p, meetAt, 1.5 * JOIN_RUN) && far2(p, lead, JOIN_RUN) && far2(p, outAt, GATE_RUN));
    // Clear of the water, every other way, every stamp's box and square; nearer the cells' line if the first fit is not.
    const clearOf = (pieces: Piece[]): string | null => {
      const e = { a: 0, b: 0, kind: "lane" as const, pieces };
      const len = pieces.reduce((n, p) => n + pieceLength(p), 0);
      for (let d = 0; d <= len; d += 1) {
        const p = along(e, d);
        const [tx, ty] = [Math.floor(p.x), Math.floor(p.y)];
        if (tileBad(tx, ty) && !bridged(tx, ty)) return "wet";
        if (coreAt[Math.floor(p.y) * N + Math.floor(p.x)] === 1) return "over a box";
        if (d < len - 2 && overlaps(st.box, { x: p.x, y: p.y, w: 0, h: 0 }, 2.9)) return "own box";
        if (d > 8 && taken.some((r) => overlaps(r, { x: p.x, y: p.y, w: 0, h: 0 }, -2))) return "square";
        if (d > JOIN_RUN / 2 && d < len - 4 && wayNear(p.x, p.y, ROOM.lane / 2 + 3, noSkip)) return "by a way";
      }
      return null;
    };
    let pieces: Piece[] = [];
    let bad2: string | null = "no fit";
    for (const eps of [6, 3, 1.5]) {
      const pts = simplify([lead, ...mid, outAt], eps);
      // A turn too sharp to take on an arc just past the lead is split in two, so the lead's square run is kept.
      const next = pts[1] ?? outAt;
      const [u, v] = [unit(meetAt, lead), unit(lead, next)];
      if (u[0] * v[0] + u[1] * v[1] < 0.2 && far2(next, lead, 2 * JOIN_RUN)) {
        const half = unit(O, [u[0] + v[0], u[1] + v[1]]);
        pts.splice(1, 0, [lead[0] + half[0] * JOIN_RUN, lead[1] + half[1] * JOIN_RUN]);
      }
      pieces = fit([meetAt, ...pts, st.gate], [LANE_RADIUS, 60]);
      // It leaves the way it joins near square on, so the way's paint and the lane's do not run together.
      const first = pieces[0];
      const leaves = first !== undefined && "line" in first ? lineHeading(first.line) : NaN;
      bad2 = Math.abs(Math.cos(leaves - h)) > 0.26 || Number.isNaN(leaves) ? "aslant" : clearOf(pieces);
      if (bad2 === null) break;
    }
    if (bad2 !== null) return null;
    const len = pieces.reduce((n, p) => n + pieceLength(p), 0);
    const t = timeOn(wi, s) + len / PACE.lane + 2 * TURN_COST;
    if (t > 60 - SPARE - 3.5) return null;
    const j = joinAt(wi, s);
    if (!secs.has(j.node)) secs.set(j.node, timeOn(wi, s));
    const gateNode = node(st.gate);
    secs.set(gateNode, t);
    onNet(addWay("lane", pieces, town, j.node, gateNode), true);
    return { node: gateNode, t };
  }
  const wetIn = (r: Rect): boolean => {
    for (let y = r.y - 3; y < r.y + r.h + 3; y++)
      for (let x = r.x - 3; x < r.x + r.w + 3; x++)
        if ([G("water"), G("shallows"), G("marsh"), G("face"), G("rock")].includes(kindAt(x, y))) return true;
    return false;
  };
  /** How much nearer its own town's square than another's a site's every tile is (the capital's distance counted less). */
  const APART_BY = 150;
  /**
   * The larger stamps' quota, laid first so no chance starves it: twice the private yards that reach each ring (of 45,
   * 9 reach ring 2's 80 by 60 and 5 ring 3's 112 by 84, counted 2026-12-09), two spare of each, spread over the towns
   * by their homes. A site holding 112 by 84 holds 80 by 60 too.
   */
  const QUOTA: readonly number[] = grown === undefined ? [0, 2 * (9 - 5) + 2, 2 * 5 + 2] : [0, 2, 2];
  /** Home sites the country must have: the floor of 140 counts those the land maker takes (it refuses about 1 in 40), and a few over. */
  const HOMES = grown === undefined ? 150 : (spots[0]?.plan.homes[0] ?? 18);
  const TOWN_LEAST = 4;
  /** Home sites a town by the water had no room for, taken up by the towns after it (never past the capital's). */
  let short = 0;
  let capitalHomes = 0;
  /** Every farmstead's box laid so far, in every town. */
  const placed: Rect[] = [];
  const plannedOf = spots.map((sp) => Math.round(between(...sp.plan.homes)) + OUTPOSTS);
  const plannedAll = plannedOf.reduce((n, v) => n + v, 0);
  /** Each town's share of a quota, by its homes, the capital's rounded up. */
  const shareOf = (id: number, q: number): number =>
    (id === 0 ? Math.ceil : Math.round)((q * (plannedOf[id] ?? 0)) / plannedAll);
  interface Grower {
    readonly id: number;
    readonly mine: { st: Stead; node: number; t: number }[];
    readonly more: (upTo: number) => void;
  }
  const growers: Grower[] = spots.flatMap((spot, id): Grower[] => {
    const town = towns[id];
    if (town === undefined) return [];
    const { plan } = spot;
    if (spot.kind === "harbour") {
      const q = quayFor(id);
      if (q === null) warn(`seed ${SEED}: ${spot.name} has no shore for a quay`);
      else {
        onNet(addWay("lane", [{ line: [q.exit.at[0], q.exit.at[1], q.end[0], q.end[1]] }], id, leave(id, q.exit)));
        features.push({ kind: "quay", ...q.rect });
        cellsIn(q.rect, 4, (c) => (blocked[c] = 1));
      }
    }
    const planned = plannedOf[id] ?? 0;
    const want = planned + (id === 0 ? 0 : Math.max(0, Math.min(short, capitalHomes - 1 - plan.homes[1])));
    const reachOut = plan.radius * REACH;
    // The farmsteads: each its stamp and its own target area, wider out; spaced by their areas, so near the heart and
    // at crossings, where they are small, they gather into hamlets. The closer pass (small farmsteads, any ground,
    // nearest the capital first) is for a town the first left short, and the country short of its homes.
    // `tight`: the last pass for a town still short of its least, farmsteads as close as lanes between them allow.
    const scatter = (many: number, stamp: number, close: boolean, tight = false): Stead[] => {
      const steads: Stead[] = [];
      for (let k = 0; k < 40000 && steads.length < many; k++) {
        const [r, a] = [reachOut * Math.sqrt(random()), random() * 2 * Math.PI];
        const [x, y] = [spot.x + r * Math.cos(a), spot.y + r * Math.sin(a)];
        const nearX = Math.min(Infinity, ...crossings.map((c) => Math.hypot(c[0] - x, c[1] - y)));
        const thick = close ? 1 : 0.1 + Math.exp(-r / (0.25 * reachOut)) + 0.9 * Math.exp(-nearX / 140);
        if (random() > thick) continue;
        const out = r / reachOut;
        const [w, h] = STAMPS[stamp] ?? [0, 0];
        const box = { x: Math.round(x - w / 2), y: Math.round(y - h / 2), w, h };
        const spread = close
          ? 1.6 + random()
          : Math.max(1.6, (1.5 + 2.6 * out - (nearX < 220 ? 0.4 : 0)) * Math.exp((random() - 0.5) * 1.2));
        const area = Math.round(w * h * (stamp > 0 ? Math.min(spread, 2.2) : spread));
        const rho = Math.sqrt(area / Math.PI);
        if (
          ![box.x, box.x + w].every((bx) =>
            [box.y, box.y + h].every((by) => ownsBy(id, bx, by, tight ? 110 : APART_BY)),
          ) ||
          badIn({ x: box.x - 6, y: box.y - 6, w: w + 12, h: h + 12 }) ||
          rise(box) > plan.level ||
          wetIn(box) ||
          taken.some((o) => overlaps(box, o, 24)) ||
          wayInRect(box, 10) ||
          placed.some((o) => overlaps(box, o, tight ? 10 : 16)) ||
          steads.some(
            (o) =>
              overlaps(box, o.box, tight ? 10 : 16) ||
              !far2(
                [x, y],
                [o.box.x + o.box.w / 2, o.box.y + o.box.h / 2],
                (tight ? 0.35 : close ? 0.5 : 0.8) * (rho + o.rho),
              ),
          )
        )
          continue;
        // Its gate on the side facing the heart, somewhere along it.
        const [dx, dy] = [spot.x - x, spot.y - y];
        const across = Math.abs(dx) / w > Math.abs(dy) / h;
        const slide = (random() - 0.5) * 0.6;
        const o: XY = across ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
        const gate: XY = across
          ? [dx > 0 ? box.x + w + GATE_BACK : box.x - GATE_BACK, Math.round(y + slide * (h - 12))]
          : [Math.round(x + slide * (w - 12)), dy > 0 ? box.y + h + GATE_BACK : box.y - GATE_BACK];
        // Ordered for laying: out from the heart, or (the closer pass) out from the capital.
        const order = close ? Math.hypot(x - (spots[0]?.x ?? 0), y - (spots[0]?.y ?? 0)) : r;
        steads.push({ box, gate, out: o, stamp, target: area, r: order, rho });
      }
      return steads.toSorted((p, q) => p.r - q.r);
    };
    const mine: { st: Stead; node: number; t: number }[] = [];
    const lay = (steads: readonly Stead[], upTo: number, gap = 16): void => {
      for (const st of steads) cellsIn(st.box, 0, (c) => (pending[c] = 1));
      for (const st of steads) {
        pace();
        cellsIn(st.box, 0, (c) => (pending[c] = 0));
        if (mine.length >= upTo || wayInRect(st.box, 6) || placed.some((o) => overlaps(st.box, o, gap))) continue;
        const got = layLane(st, id);
        if (got === null) continue;
        mine.push({ st, ...got });
        placed.push(st.box);
        cellsIn(st.box, 2, (c) => (blocked[c] = 1));
        for (let y = st.box.y - 4; y <= st.box.y + st.box.h + 3; y++)
          for (let x = st.box.x - 4; x <= st.box.x + st.box.w + 3; x++) coreAt[y * N + x] = 1;
      }
    };
    // The quota's large sites first, the largest first; then the farmsteads.
    const [q2, q1] = [shareOf(id, QUOTA[2] ?? 0), shareOf(id, QUOTA[1] ?? 0)];
    lay(scatter(q2 * 8, 2, false), q2);
    lay(scatter(q1 * 8, 1, false), mine.length + q1);
    lay(scatter(want * 4, 0, false), want);
    if (mine.length < 10 + OUTPOSTS) lay(scatter(want * 4, 0, true), 10 + OUTPOSTS);
    if (mine.length < TOWN_LEAST + OUTPOSTS) lay(scatter(400, 0, true, true), TOWN_LEAST + OUTPOSTS, 10);
    short = Math.max(0, short + planned - mine.length);
    if (id === 0) capitalHomes = mine.length - OUTPOSTS;
    if (mine.length < want)
      warn(`seed ${SEED}: ${spot.name} has room for ${mine.length - OUTPOSTS} of ${want - OUTPOSTS} home sites`);
    return [{ id, mine, more: (upTo) => lay(scatter(upTo * 3, 0, true), upTo) }];
  });
  // The country short of its homes: closer farmsteads, the capital first and furthest ahead, until it has them.
  const homesNow = (): number => growers.reduce((n, g) => n + g.mine.length - OUTPOSTS, 0);
  for (let round = 0; round < 4 && homesNow() < HOMES; round++)
    for (const g of growers) {
      if (homesNow() >= HOMES) break;
      const cap = g.id === 0 ? Infinity : (growers[0]?.mine.length ?? 0) - 1;
      g.more(Math.min(cap, g.mine.length + Math.ceil((HOMES - homesNow()) / 2)));
    }
  for (const { id, mine } of growers) {
    const spot = spots[id];
    if (spot === undefined) continue;
    // Its farthest four homesteads are its outposts.
    const outposts = new Set(
      mine
        .filter((m) => m.st.stamp === 0)
        .toSorted((a, b) => b.t - a.t)
        .slice(0, OUTPOSTS),
    );
    if (outposts.size < OUTPOSTS) warn(`seed ${SEED}: ${spot.name} has no room for its outposts`);
    if (mine.length - OUTPOSTS < TOWN_LEAST) warn(`seed ${SEED}: ${spot.name} has ${mine.length - OUTPOSTS} homes`);
    for (const m of mine) {
      laid.push({
        town: id,
        kind: outposts.has(m) ? "outpost" : "home",
        ...m.st.box,
        gate: { x: m.st.gate[0], y: m.st.gate[1] },
        node: m.node,
        far: Math.hypot(m.st.gate[0] - spot.x, m.st.gate[1] - spot.y),
      });
      stampOf.push(m.st.stamp);
      target.push(m.st.target);
      inward.push([-m.st.out[0], -m.st.out[1]]);
    }
  }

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
          0.15 * (noise((x + AX) / 9, (y + AY) / 9, 41) - 0.5);
        // A quay is timber: there is no timber ground, so road laid as a bridge over the shallows, drawn as planks.
        if (f.kind === "quay") put(x, y, G("road"), 2);
        else if (f.kind === "field") put(x, y, G("field"), rows | (crop << 1));
        else if (f.kind === "green" && e < 1.05) put(x, y, G("green"));
        else if (f.kind === "pond" && e < 0.75) put(x, y, G("water"), 2);
        else if (f.kind === "pond" && e < 0.95) put(x, y, G("shallows"));
        else if (f.kind === "copse" && e < 0.95) put(x, y, G("trees"), 3);
      }
  }
  // ---- Each site's outline, cut from the land (`sites.png`): all grown at once from inside their gates over dry ground
  // clear of every way, square and feature, eight ways round, each step dearer across a change of ground (a wood's edge,
  // a brow) and by a little noise, so edges follow the land and the neighbours; each to its own area. A site's stamp's
  // box and its way in cost nothing, so every site holds its stamp whatever its neighbours take.
  const owner = new Uint8Array(N * N);
  const shut = new Uint8Array(N * N);
  const shutIn = (x0: number, y0: number, x1: number, y1: number): void => {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(N - 1, y1); y++)
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(N - 1, x1); x++) shut[y * N + x] = 1;
  };
  for (const w of ways) {
    const r = w.kind === "spur" ? WIDTH.spur / 2 + 0.5 : WIDTH[w.kind] / 2 + 1.5;
    for (let d = 0; d <= w.length; d += 0.5) {
      const [x, y] = pointOf(w, d);
      for (let ty = Math.floor(y - r); ty <= y + r; ty++)
        for (let tx = Math.floor(x - r); tx <= x + r; tx++)
          if (tx >= 0 && ty >= 0 && tx < N && ty < N && Math.hypot(tx + 0.5 - x, ty + 0.5 - y) < r)
            shut[ty * N + tx] = 1;
    }
  }
  for (const t of towns)
    shutIn(
      t.square.x - RING - 3,
      t.square.y - RING - 3,
      t.square.x + t.square.w + RING + 3,
      t.square.y + t.square.h + RING + 3,
    );
  for (const f of features) shutIn(f.x - 2, f.y - 2, f.x + f.w + 2, f.y + f.h + 2);
  const WETS = new Set([G("water"), G("shallows"), G("marsh"), G("face")]);
  /** The tiles from a site's gate in to its box, from which it grows and by which it stays in one piece. */
  const seedsOf = (i: number): number[] => {
    const l = laid[i];
    const v = inward[i];
    if (l === undefined || v === undefined) return [];
    return [1, 2, 3, 4].map((d) => Math.round(l.gate.y + v[1] * d) * N + Math.round(l.gate.x + v[0] * d));
  };
  /** Tiles to the nearest way, up to `NEAR_WAY`: a site grows faster along its lane than away from it. */
  const NEAR_WAY = 48;
  const wayDist = new Uint8Array(N * N).fill(NEAR_WAY);
  {
    let ring: number[] = [];
    for (let t = 0; t < N * N; t++) if (shut[t] === 1) [wayDist[t], ring[ring.length]] = [0, t];
    for (let d = 1; d < NEAR_WAY && ring.length > 0; d++) {
      const next: number[] = [];
      for (const t of ring)
        for (const n of [t - 1, t + 1, t - N, t + N])
          if (n >= 0 && n < N * N && (wayDist[n] ?? 0) > d) [wayDist[n], next[next.length]] = [d, n];
      ring = next;
    }
  }
  /** Each stamp's box and its way in from the gate, by tile: its site's, whatever else the site takes. */
  const boxOf = new Uint8Array(N * N);
  const dry = (t: number): boolean =>
    shut[t] === 0 && !WETS.has((ground[t] ?? 0) & 15) && !atEdge(t % N, Math.floor(t / N));
  laid.forEach((l, i) => {
    for (let y = l.y; y < l.y + l.h; y++) for (let x = l.x; x < l.x + l.w; x++) boxOf[y * N + x] = i + 1;
    const v = inward[i] ?? [0, 0];
    for (let d = 0; d <= GATE_BACK + 1; d++)
      for (let k = -2; k <= 2; k++) {
        const [x, y] = [Math.floor(l.gate.x + v[0] * d - v[1] * k), Math.floor(l.gate.y + v[1] * d + v[0] * k)];
        if (boxOf[y * N + x] === 0) boxOf[y * N + x] = i + 1;
      }
  });
  // ---- The land's enclosures: what its own lines leave whole. The lines are a wood's edge, a stream, a lane or road,
  // the brow of a slope (bands of height), and a few long wandering lines across the flat. A site is made of whole
  // enclosures round its yard; what nobody takes near a lane is fields, pasture and copses, hedged along the same lines.
  const nearTown = new Uint8Array(C * C);
  for (let c = 0; c < C * C; c++)
    nearTown[c] = towns.some(
      (t) => Math.hypot(t.square.x - cellX(c), t.square.y - cellY(c)) < (spots[t.id]?.plan.radius ?? 0) * REACH,
    )
      ? 1
      : 0;
  /** Each tile's enclosure (an index into `enclosures`), or -1 on a way, water, or far from any town. */
  const enclosure = new Int32Array(N * N).fill(-1);
  const enclosures: { area: number; x: number; y: number; wood: boolean; lane: number; start: number }[] = [];
  /** The tiles of each enclosure, one after another (`start` and `area` say where). */
  let enclosed = new Int32Array(0);
  {
    const label = new Int32Array(N * N).fill(-1);
    for (let y = 0; y < N; y++) {
      pace();
      for (let x = 0; x < N; x++) {
        const t = y * N + x;
        if (nearTown[(y >> 6) * C + (x >> 6)] === 0 || !dry(t)) continue;
        // Each line meanders a little as it goes, so none runs long and straight across the flat.
        const [gx, gy] = [x + AX, y + AY];
        const bend = 0.9 * noise(gx / 22, gy / 22, 76) + 0.5 * noise(gx / 50, gy / 50, 77) - 0.7;
        const brow = Math.floor(sample(height, x, y) * 30 + 0.8 * noise(gx / 90, gy / 90, 72) + bend);
        const across = Math.floor(fbm(gx, gy, 260, 73, 2) * 15 + bend);
        const along3 = Math.floor(fbm(gx, gy, 240, 75, 2) * 15 - bend);
        label[t] = ((brow * 32 + across) * 32 + along3) * 2 + (kindAt(x, y) === G("trees") ? 1 : 0);
      }
    }
    const stack: number[] = [];
    for (let t0 = 0; t0 < N * N; t0++) {
      if ((t0 & 0xffff) === 0) pace();
      if ((label[t0] ?? -1) < 0 || (enclosure[t0] ?? 0) >= 0) continue;
      const id = enclosures.length;
      const e = { area: 0, x: 0, y: 0, wood: ((label[t0] ?? 0) & 1) === 1, lane: NEAR_WAY, start: 0 };
      enclosures.push(e);
      enclosure[t0] = id;
      stack.push(t0);
      while (stack.length > 0) {
        const t = stack.pop() ?? 0;
        [e.area, e.x, e.y, e.lane] = [
          e.area + 1,
          e.x + (t % N),
          e.y + Math.floor(t / N),
          Math.min(e.lane, wayDist[t] ?? 0),
        ];
        for (const n of [t - 1, t + 1, t - N, t + N])
          if (n >= 0 && n < N * N && enclosure[n] === -1 && label[n] === label[t0]) {
            enclosure[n] = id;
            stack.push(n);
          }
      }
      [e.x, e.y] = [e.x / e.area, e.y / e.area];
    }
    let at = 0;
    for (const e of enclosures) [e.start, at] = [at, at + e.area];
    enclosed = new Int32Array(at);
    const fill = new Int32Array(enclosures.length);
    for (let t = 0; t < N * N; t++) {
      const k = enclosure[t] ?? -1;
      if (k < 0) continue;
      enclosed[(enclosures[k]?.start ?? 0) + (fill[k] ?? 0)] = t;
      fill[k] = (fill[k] ?? 0) + 1;
    }
  }
  const tilesOf = (k: number): Int32Array => {
    const e = enclosures[k];
    return e === undefined ? new Int32Array(0) : enclosed.subarray(e.start, e.start + e.area);
  };
  // ---- Each site's outline (`sites.png`): its box and way in, then whole enclosures, those round its box first, then
  // the nearest its gate, in turn with its neighbours, until it has its own area. An enclosure much larger than a site
  // still needs, or reaching into another town's land, is left to the country.
  {
    const taker = new Int32Array(enclosures.length).fill(-1);
    const had = new Float64Array(laid.length);
    for (let t = 0; t < N * N; t++) {
      const b = boxOf[t] ?? 0;
      if (b > 0 && dry(t)) [owner[t], had[b - 1]] = [b, (had[b - 1] ?? 0) + 1];
    }
    const heap: [number, number, number][] = [];
    const push = (c: number, k: number, i: number): void => {
      heap.push([c, k, i]);
      for (let j = heap.length - 1; j > 0;) {
        const up = (j - 1) >> 1;
        if ((heap[up]?.[0] ?? 0) <= c) break;
        [heap[j], heap[up]] = [heap[up] ?? [0, 0, 0], heap[j] ?? [0, 0, 0]];
        j = up;
      }
    };
    const pop = (): [number, number, number] => {
      const top = heap[0] ?? [0, 0, 0];
      const last = heap.pop() ?? [0, 0, 0];
      if (heap.length > 0) {
        heap[0] = last;
        for (let j = 0; ;) {
          const [l, r] = [2 * j + 1, 2 * j + 2];
          let m = j;
          if (l < heap.length && (heap[l]?.[0] ?? 0) < (heap[m]?.[0] ?? 0)) m = l;
          if (r < heap.length && (heap[r]?.[0] ?? 0) < (heap[m]?.[0] ?? 0)) m = r;
          if (m === j) break;
          [heap[j], heap[m]] = [heap[m] ?? [0, 0, 0], heap[j] ?? [0, 0, 0]];
          j = m;
        }
      }
      return top;
    };
    /** Seconds-free cost of an enclosure to a site: how far its middle lies from the gate, in the site's own size. */
    const cost = (k: number, i: number): number => {
      const [e, l] = [enclosures[k], laid[i]];
      return e === undefined || l === undefined
        ? Infinity
        : Math.hypot(e.x - l.gate.x, e.y - l.gate.y) / Math.sqrt(target[i] ?? 4000);
    };
    /** How far a box's land reaches from its middle at a heading: a smooth, uneven round, its own for each site. */
    const reachAt = (i: number, a: number): number => {
      const l = laid[i];
      if (l === undefined) return 0;
      const base = Math.hypot(l.w, l.h) / 2 + 6 + 0.35 * Math.sqrt((target[i] ?? 0) / Math.PI);
      // Never inside its box's corners.
      return Math.max(
        Math.hypot(l.w, l.h) / 2 + 4,
        base * (0.8 + 0.5 * noise(Math.cos(a) * 1.6 + (i + SITE0) * 3.1, Math.sin(a) * 1.6, 141)),
      );
    };
    const distToBox = (i: number, x: number, y: number): number => {
      const l = laid[i];
      if (l === undefined) return Infinity;
      return Math.hypot(Math.max(l.x - x, 0, x - (l.x + l.w - 1)), Math.max(l.y - y, 0, y - (l.y + l.h - 1)));
    };
    // First, each enclosure about a box goes to that box's site: one about two boxes split tile by tile to the nearer;
    // one much larger than its site needs, only so far as the site's uneven round reaches from its box's middle.
    const about = new Map<number, Set<number>>();
    laid.forEach((l, i) => {
      for (let y = l.y - 1; y <= l.y + l.h; y++)
        for (let x = l.x - 1; x <= l.x + l.w; x++) {
          const k = enclosure[y * N + x] ?? -1;
          if (k >= 0) about.set(k, (about.get(k) ?? new Set()).add(i));
        }
    });
    for (const [k, boxes2] of about) {
      const e = enclosures[k];
      if (e === undefined) continue;
      const sites2 = [...boxes2];
      const whole = sites2.every((i) => e.area <= 1.2 * Math.max(0, (target[i] ?? 0) - (had[i] ?? 0)));
      for (const t of tilesOf(k)) {
        if (owner[t] !== 0 || boxOf[t] !== 0) continue;
        const [x, y] = [t % N, Math.floor(t / N)];
        // The nearer box, by a distance that wanders, so the wall between two sites bends; never within 3 of a box.
        const far3 = (j: number): number => {
          const d = distToBox(j, x, y);
          return d + Math.min(14, Math.max(0, d - 3)) * (noise((x + AX) / 9, (y + AY) / 9, 151 + j + SITE0) - 0.5);
        };
        const i = sites2.reduce((m, j) => (far3(j) < far3(m) ? j : m), sites2[0] ?? 0);
        const l = laid[i];
        if (l === undefined) continue;
        const [dx, dy] = [x - (l.x + l.w / 2), y - (l.y + l.h / 2)];
        if (!whole && Math.hypot(dx, dy) > reachAt(i, Math.atan2(dy, dx))) continue;
        // About its box a little nearer the border than further out, so the box is never its edge there.
        if (!ownsBy(l.town, x, y, APART_BY - 25)) continue;
        [owner[t], had[i]] = [i + 1, (had[i] ?? 0) + 1];
      }
      if (whole) taker[k] = sites2[0] ?? 0;
      // On from here: what lies beside it, for each site it went to.
      for (const i of sites2)
        for (const t of tilesOf(k))
          if (owner[t] === i + 1)
            for (const n of [t - 1, t + 1, t - N, t + N]) {
              const m = enclosure[n] ?? -1;
              if (m >= 0 && m !== k && !about.has(m)) push(0.01 + cost(m, i), m, i);
            }
    }
    while (heap.length > 0) {
      const [c, k, i] = pop();
      const e = enclosures[k];
      const l = laid[i];
      if (e === undefined || l === undefined || (taker[k] ?? 0) >= 0 || (had[i] ?? 0) >= (target[i] ?? 0)) continue;
      // Then the nearest its gate, none past what it still needs and half.
      if (about.has(k) || e.area > 1.5 * ((target[i] ?? 0) - (had[i] ?? 0)) + 1500) continue;
      const tiles = tilesOf(k);
      // Only the part of it in its town's own land; none of it if that is under half.
      const mine = tiles.filter((t) => ownsBy(l.town, t % N, Math.floor(t / N), APART_BY));
      if (mine.length * 2 < tiles.length) continue;
      taker[k] = i;
      for (const t of mine) if (owner[t] === 0 && boxOf[t] === 0) [owner[t], had[i]] = [i + 1, (had[i] ?? 0) + 1];
      for (const t of tiles)
        for (const n of [t - 1, t + 1, t - N, t + N]) {
          const m = enclosure[n] ?? -1;
          if (m >= 0 && m !== k && (taker[m] ?? 0) < 0) push(c + 0.01 + cost(m, i), m, i);
        }
    }
  }
  // Each site in one piece side to side: what it holds joined to its gate only by a corner goes back to the country.
  function onePiece(): void {
    const kept = new Uint8Array(N * N);
    laid.forEach((_, i) => {
      const stack: number[] = [];
      for (const t of seedsOf(i)) if (owner[t] === i + 1 && kept[t] === 0) [kept[t], stack[stack.length]] = [1, t];
      while (stack.length > 0) {
        const t = stack.pop() ?? 0;
        for (const n of [t - 1, t + 1, t - N, t + N])
          if (n >= 0 && n < N * N && owner[n] === i + 1 && kept[n] === 0) {
            kept[n] = 1;
            stack.push(n);
          }
      }
    });
    for (let t = 0; t < N * N; t++) if (kept[t] === 0) owner[t] = 0;
  }
  // A flat a land line happened to draw, over 20 tiles along a row or column and following no way, water, wood or shore,
  // gets a round bump at its middle: out into open ground, or in where a neighbour is.
  function bumpFlats(cutIn: boolean): void {
    const follows = new Set([G("road"), G("water"), G("shallows"), G("sand"), G("marsh"), G("trees")]);
    for (let pass = 0; pass < 3; pass++) {
      const bumps: [number, number, number, number][] = [];
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const)
        for (let a = 8; a < N - 8; a++) {
          pace();
          let [run, kept, site] = [0, 0, 0];
          for (let b = 8; b <= N - 8; b++) {
            const [x, y] = dy === 0 ? [a, b] : [b, a];
            const t = y * N + x;
            const o = b < N - 8 ? (owner[t] ?? 0) : 0;
            const edge = o > 0 && owner[t + dy * N + dx] !== o;
            if (edge && o === site) run++;
            if (!edge || o !== site) {
              if (run > 20 && kept * 4 < run * 3) {
                const m = Math.floor(run / 2);
                bumps.push([dy === 0 ? x : x - m, dy === 0 ? y - m : y, site, dx * 10 + dy]);
              }
              [run, kept, site] = [edge ? 1 : 0, 0, edge ? o : 0];
            }
            if (edge)
              for (let d = 1; d <= 2; d++)
                if (follows.has(kindAt(x + dx * d, y + dy * d))) {
                  kept++;
                  break;
                }
          }
        }
      for (const [x, y, o, dir] of bumps) {
        const [dx, dy] = [Math.trunc(dir / 10), dir % 10];
        const [cx, cy] = [x + dx * 2, y + dy * 2];
        let grew = 0;
        const room: number[] = [];
        for (let v = -6; v <= 6; v++)
          for (let u = -6; u <= 6; u++) {
            const t = (cy + v) * N + cx + u;
            const town = laid[o - 1]?.town ?? 0;
            if (
              u * u + v * v <= 36 &&
              owner[t] === 0 &&
              dry(t) &&
              boxOf[t] === 0 &&
              ownsBy(town, cx + u, cy + v, APART_BY - 25)
            )
              room.push(t);
          }
        // A bump whole or none: a part of one would leave a sliver.
        if (room.length >= 60) {
          for (const t of room) owner[t] = o;
          grew = room.length;
        }
        if (grew > 0 || !cutIn) continue;
        for (let v = -5; v <= 5; v++)
          for (let u = -5; u <= 5; u++) {
            const t = (y - dy * 2 + v) * N + x - dx * 2 + u;
            if (u * u + v * v <= 25 && owner[t] === o && boxOf[t] !== o) owner[t] = 0;
          }
      }
    }
  }
  /** The least width a part of a site has: an opening of this radius takes off what is narrower (about twice it). */
  const NARROW = 4;
  /** What an opening of radius `NARROW` takes off a site (a spike, a sliver, an arm) goes back to the country; its box and way in stay. */
  function narrowOff(): void {
    const DISC = [] as [number, number][];
    for (let dy = -NARROW; dy <= NARROW; dy++)
      for (let dx = -NARROW; dx <= NARROW; dx++) if (dx * dx + dy * dy <= NARROW * NARROW + 1) DISC.push([dx, dy]);
    const core = new Uint8Array(N * N);
    for (let y = NARROW; y < N - NARROW; y++) {
      pace();
      for (let x = NARROW; x < N - NARROW; x++) {
        const t = y * N + x;
        const o = owner[t] ?? 0;
        if (o > 0 && DISC.every(([dx, dy]) => owner[t + dy * N + dx] === o)) core[t] = 1;
      }
    }
    for (let y = NARROW; y < N - NARROW; y++)
      for (let x = NARROW; x < N - NARROW; x++) {
        const t = y * N + x;
        const o = owner[t] ?? 0;
        if (o === 0 || core[t] === 1 || boxOf[t] === o) continue;
        if (!DISC.some(([dx, dy]) => core[t + dy * N + dx] === 1 && owner[t + dy * N + dx] === o)) owner[t] = 0;
      }
  }
  // No part of a site narrower than about 8 tiles: what an opening of radius 4 takes off (a spike, a sliver, an arm) goes back
  // to the country, its box and way in kept. Then a hole in a site is the site's: under 40 tiles if it is not water, and
  // up to 400 if it is open ground; a copse, a pond or a rock stays.
  {
    narrowOff();
    const seen = new Uint8Array(N * N);
    for (let t0 = N; t0 < N * N - N; t0++) {
      if ((t0 & 0xffff) === 0) pace();
      if (owner[t0] !== 0 || seen[t0] === 1 || !dry(t0)) continue;
      // The open tiles joined to this one, up to 40; whose sites they touch.
      const hole = [t0];
      const by = new Set<number>();
      seen[t0] = 1;
      for (let k = 0; k < hole.length && hole.length <= 400; k++) {
        const t = hole[k] ?? 0;
        for (const n of [t - 1, t + 1, t - N, t + N]) {
          const o = owner[n] ?? 0;
          if (o > 0) by.add(o);
          else if (seen[n] === 0 && dry(n)) [seen[n], hole[hole.length]] = [1, n];
          else if (!dry(n)) by.add(-1);
        }
      }
      const open = hole.filter((t) => kindAt(t % N, Math.floor(t / N)) === G("grass")).length;
      const small = hole.length <= 40 || (hole.length <= 400 && open * 10 >= hole.length * 9);
      if (small && by.size === 1 && !by.has(-1)) for (const t of hole) owner[t] = [...by][0] ?? 0;
    }
  }
  bumpFlats(true);
  narrowOff();
  bumpFlats(false);
  onePiece();
  // ---- Between the sites, what nobody took near a lane: an open enclosure is a field (its rows one way or the other,
  // one of four crops), a copse where it is small, or left as pasture; where two meet, a tile of hedge stays grass.
  for (const [k, e] of enclosures.entries()) {
    if (e.wood || e.lane > 24 || e.area < 300 || e.area > 40000) continue;
    const tiles = tilesOf(k);
    if (tiles.some((t) => (owner[t] ?? 0) > 0)) continue;
    const r = random();
    const use = r < 0.6 ? 1 + Math.floor(random() * 8) : r < 0.72 && e.area < 6000 ? 9 : 0;
    if (use === 0) continue;
    for (const t of tiles) {
      const [x, y] = [t % N, Math.floor(t / N)];
      if (kindAt(x, y) !== G("grass") || [t + 1, t + N].some((n) => (enclosure[n] ?? -1) !== k)) continue;
      if (use <= 8) put(x, y, G("field"), (use - 1) & 7);
      else put(x, y, G("trees"), 3);
    }
  }
  /** Each site's box, round its outline. */
  function boxes(): { x0: number; y0: number; x1: number; y1: number }[] {
    const out = laid.map(() => ({ x0: N, y0: N, x1: -1, y1: -1 }));
    for (let t = 0; t < N * N; t++) {
      const b = out[(owner[t] ?? 0) - 1];
      if (b === undefined) continue;
      const [x, y] = [t % N, Math.floor(t / N)];
      [b.x0, b.y0, b.x1, b.y1] = [Math.min(b.x0, x), Math.min(b.y0, y), Math.max(b.x1, x), Math.max(b.y1, y)];
    }
    return out;
  }
  let outline = boxes();
  /** Whether a site holds a box `w` by `h` wholly inside its outline (summed counts over its box). */
  function holdsBox(i: number, w: number, h: number): boolean {
    const b = outline[i];
    if (b === undefined || b.x1 < 0) return false;
    const [bw, bh] = [b.x1 - b.x0 + 1, b.y1 - b.y0 + 1];
    if (bw < w || bh < h) return false;
    const sum = new Int32Array((bw + 1) * (bh + 1));
    for (let y = 0; y < bh; y++) {
      let row = 0;
      for (let x = 0; x < bw; x++) {
        row += owner[(b.y0 + y) * N + b.x0 + x] === i + 1 ? 1 : 0;
        sum[(y + 1) * (bw + 1) + x + 1] = row + (sum[y * (bw + 1) + x + 1] ?? 0);
      }
    }
    const at = (x: number, y: number): number => sum[y * (bw + 1) + x] ?? 0;
    for (let y = 0; y + h <= bh; y++)
      for (let x = 0; x + w <= bw; x++)
        if (at(x + w, y + h) - at(x, y + h) - at(x + w, y) + at(x, y) === w * h) return true;
    return false;
  }
  let holding = STAMPS.map(([w, h]) => laid.filter((_, i) => holdsBox(i, w, h)).length);
  const tight = laid.filter((l, i) => l.kind === "home" && !holdsBox(i, ...(STAMPS[0] ?? [0, 0]))).length;
  if (tight > 0) warn(`seed ${SEED}: ${tight} home sites do not hold the homestead`);
  // Each site level across its outline: the texels whose middles lie on it.
  const texelsOf = new Map<number, number[]>();
  for (let j = 0; j < Q; j++)
    for (let i = 0; i < Q; i++) {
      const o = owner[(j * HEIGHT_STEP + 2) * N + i * HEIGHT_STEP + 2] ?? 0;
      if (o > 0) {
        const ts = texelsOf.get(o) ?? [];
        ts.push(j * Q + i);
        texelsOf.set(o, ts);
      }
    }
  for (const ts of texelsOf.values()) {
    const mean = ts.reduce((n, t) => n + (height[t] ?? 0), 0) / ts.length;
    for (const t of ts) height[t] = mean;
  }
  towns.forEach((t, i) => {
    flatten(t.square);
    for (let y = t.square.y; y < t.square.y + t.square.h; y++)
      for (let x = t.square.x; x < t.square.x + t.square.w; x++)
        put(x, y, spots[i]?.plan.paved === true ? G("stone") : G("green"));
  });
  // Each town's heart an irregular green round its square, where its lanes meet.
  towns.forEach((t, id) => {
    const [cx, cy] = [t.square.x + t.square.w / 2, t.square.y + t.square.h / 2];
    const r = t.kind === "capital" ? 70 : 48;
    for (let y = Math.floor(cy - 2 * r); y < cy + 2 * r; y++)
      for (let x = Math.floor(cx - 2 * r); x < cx + 2 * r; x++) {
        const i = y * N + x;
        const a = Math.atan2(y - cy, x - cx);
        const edge = r * (0.6 + 0.8 * noise(Math.cos(a) * 2 + (id + TOWN0) * 7, Math.sin(a) * 2, 81));
        if (Math.hypot(x - cx, (y - cy) * 1.2) < edge && owner[i] === 0 && dry(i)) put(x, y, G("green"));
      }
  });
  // ---- The edges: each way cut at its joins.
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
  const WET = new Set((["water", "shallows", "marsh", "rock", "face"] as const).map((g) => G(g)));
  function fits(r: Rect, up: number, inSquare: boolean): boolean {
    const pic = { x: r.x, y: r.y - up, w: r.w, h: r.h + up };
    if (r.x < 1 || r.y - up < 1 || r.x + r.w > N - 1 || r.y + r.h > N - 1) return false;
    for (let j = Math.floor((pic.y - 4) / WAYCELL); j <= (pic.y + pic.h + 4) / WAYCELL; j++)
      for (let i = Math.floor((pic.x - 4) / WAYCELL); i <= (pic.x + pic.w + 4) / WAYCELL; i++)
        for (const p of wayAt[clamp(j, 0, WC - 1) * WC + clamp(i, 0, WC - 1)] ?? [])
          if (p.x > pic.x - p.r && p.x < pic.x + pic.w + p.r && p.y > pic.y - p.r && p.y < pic.y + pic.h + p.r)
            return false;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (WET.has(kindAt(x, y))) return false;
    return (
      !siteNear(r, 1) &&
      !features.some((f) => overlaps(r, f, 1)) &&
      !stands.some((o) => overlaps(r, o, 1)) &&
      (inSquare || !towns.some((t) => overlaps(r, t.square, 0)))
    );
  }
  /** Whether a site's outline comes within `m` tiles of a rectangle (`sites.png`). */
  function siteNear(r: Rect, m: number): boolean {
    for (let y = Math.max(0, r.y - m); y < Math.min(N, r.y + r.h + m); y++)
      for (let x = Math.max(0, r.x - m); x < Math.min(N, r.x + r.w + m); x++)
        if ((owner[y * N + x] ?? 0) > 0) return true;
    return false;
  }
  function stand(kind: StandKind, x: number, y: number, look = 0, inSquare = false): boolean {
    const { w, h, reach: up } = STAND[kind];
    const r = { x: Math.round(x), y: Math.round(y), w, h };
    if (!fits(r, up, inSquare)) return false;
    stands.push({ kind, ...r, look });
    return true;
  }
  const HOUSE = STAND.house;
  /** The most tiles of path from a house's door to a street. */
  const PATH = 9;
  const looks = (x: number, y: number): number => Math.floor(hash(x + AX, y + AY, 61) * 3);
  /** A house, or a shed where no house fits. */
  const home = (x: number, y: number): boolean => stand("house", x, y, looks(x, y)) || stand("shed", x + 0.5, y + 1, 0);
  towns.forEach((t, id) => {
    const q = t.square;
    const [cx, cy] = [q.x + q.w / 2, q.y + q.h / 2];
    if (t.kind === "capital") {
      // Its foot three tiles above the node, clear of the square's ways; its crown's tip at the square's north edge.
      stand("redwood", cx - STAND.redwood.w / 2, cy, 0, true);
      stand("hall", cx - 2, q.y - 1 - STAND.hall.h);
      stand("crates", cx + 3, q.y - 2);
      stand("board", cx - 5, q.y - 2);
    } else {
      stand("well", cx - 1, cy - 1, 0, true);
      stand("board", cx + 2, cy - 1, 0, true);
    }
    // A square in use: a market row along the inside of its north side from the west, two to four stalls' worth (a shed
    // and crates stand in for stalls), clear of the capital's redwood.
    const marketTo = t.kind === "capital" ? cx - STAND.redwood.w / 2 - 1 : q.x + q.w - 1;
    for (let [k, x] = [0, q.x + 1]; k < 4 && x + 2 <= marketTo; x += 3)
      if (stand(k % 3 === 0 ? "shed" : "crates", x, q.y + 1, k, true)) k++;
    const corners = [
      [q.x - 2, q.y - 2],
      [q.x + q.w + 1, q.y - 2],
      [q.x - 2, q.y + q.h + 1],
      [q.x + q.w + 1, q.y + q.h + 1],
    ] as const;
    for (const [x, y] of corners) stand("lamp", x, y);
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
    // West and east, south-facing houses down the side with a tile of garden between, roof clear of the next one's wall.
    for (let y = q.y + HOUSE.reach; y + HOUSE.h <= q.y + q.h; y += HOUSE.h + HOUSE.reach + 1) {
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
    // Crates by the lamps at the square's corners, where the houses left room.
    for (const [x, y] of corners) [-3, 2].some((dx) => stand("crates", x + dx, y, 1));
  });

  // Each way is painted on the centre line the graph publishes (`edges`): in every column it crosses, the `WIDTH` tiles
  // whose middles lie nearest its line (in every row, where it runs nearer north and south), so a way is one width all
  // along, centred within half a tile. A stretch ends square, at a gate or a square's side; where ways meet, a round
  // fills the corner, but not at a square's mouth, which stays clean paving. A square's way paints nothing.
  const PAINT_STEP = 0.1;
  /** |cos| − |sin| of a heading within which (about 3° of the diagonal) a way is painted by columns and rows both. */
  const DIAGONAL_BAND = Math.SQRT2 * Math.sin((3 * Math.PI) / 180);
  // A road tile says what it was laid over (`ROAD_UNDER`), so the page draws that ground beside a way's own edges.
  const pave = (x: number, y: number): void => {
    if (kindAt(x, y) !== G("road")) put(x, y, G("road"), roadOver(ground[y * N + x] ?? 0));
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
          [r.c, r.best, r.first] = [
            c,
            off,
            Math.floor((r.flat ? p.y : p.x) + ((c + 0.5 - at) * u) / t - wide / 2 + 0.5),
          ];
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

  // Each house's path of lane ground from its door to the nearest street or the square: straight out of its south side,
  // or out of its side nearer one, a few tiles at most.
  for (const o of stands) {
    if (o.kind !== "house" && o.kind !== "shed") continue;
    const doors: [XY, XY][] = [
      [
        [o.x + Math.floor(o.w / 2), o.y + o.h],
        [0, 1],
      ],
      [
        [o.x - 1, o.y + o.h - 1],
        [-1, 0],
      ],
      [
        [o.x + o.w, o.y + o.h - 1],
        [1, 0],
      ],
    ];
    // A path ends at a street or a square, paved or a town's green.
    const paved = (x: number, y: number): boolean => [G("road"), G("stone"), G("green")].includes(kindAt(x, y));
    for (const [[x, y], [dx, dy]] of doors) {
      let k = 0;
      while (
        k < PATH &&
        !paved(x + dx * k, y + dy * k) &&
        !stands.some((b) => overlaps(b, { x: x + dx * k, y: y + dy * k, w: 1, h: 1 }, 0))
      )
        k++;
      if (k >= PATH || !paved(x + dx * k, y + dy * k)) continue;
      for (let i = 0; i < k; i++) put(x + dx * i, y + dy * i, G("road"));
      break;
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
  const used = new Set([...spots.map((t) => t.name), ...(grown?.names ?? [])]);
  /** Every word of every kind, for a site whose own kind's names the world has used up. */
  const ANY: readonly [string, string] = [
    Object.values(WORDS)
      .map((w) => w[0])
      .join(" "),
    Object.values(WORDS)
      .map((w) => w[1])
      .join(" "),
  ];
  /** The side a gate is on, by the way out of the site through it. */
  const FACES: Readonly<Record<string, Site["faces"]>> = { "0,-1": "n", "0,1": "s", "-1,0": "w", "1,0": "e" };
  // What was painted after the outlines (a house's path to its street) is the town's, not a site's.
  for (let t = 0; t < N * N; t++)
    if ((owner[t] ?? 0) > 0 && kindAt(t % N, Math.floor(t / N)) === G("road")) owner[t] = 0;
  narrowOff();
  onePiece();
  outline = boxes();
  holding = STAMPS.map(([w, h]) => laid.filter((_, i) => holdsBox(i, w, h)).length);
  const sites: Site[] = laid.map((l, id) => {
    const box = outline[id] ?? { x0: l.x, y0: l.y, x1: l.x + l.w - 1, y1: l.y + l.h - 1 };
    const s = {
      town: l.town,
      kind: l.kind,
      x: box.x0,
      y: box.y0,
      w: box.x1 - box.x0 + 1,
      h: box.y1 - box.y0 + 1,
      gate: l.gate,
      yard: { x: l.x, y: l.y, w: l.w, h: l.h },
      faces: FACES[`${-(inward[id]?.[0] ?? 0)},${-(inward[id]?.[1] ?? 0)}`] ?? "n",
      node: l.node,
    };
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
    let name = "";
    for (let k = 0; name === "" || used.has(name) || name.split(" ")[0] === name.split(" ")[1]; k++) {
      // Its own kind's words; any words, once the world has used most of those; then with its town's name.
      const [before, after] = (k < 64 ? WORDS[character] : ANY).map((words) => words.split(" "));
      name = `${before?.[Math.floor(hash(id + SITE0, k, 41) * before.length)]} ${after?.[Math.floor(hash(id + SITE0, k, 43) * after.length)]}`;
      if (k >= 4096) name = `${name} by ${spots[l.town]?.name ?? ""}`;
    }
    used.add(name);
    return Object.assign({ id, name }, s);
  });

  // A site keeps the land it was cut from (its woods, its streams' banks, its brows): its plots grow over that ground.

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
  // Timed as a player is told: a ride from its first town's square to each gate.
  const made: World = { ...file, size: N, nodes: file.nodes.map(([x, y]) => ({ x, y })) };
  const lost = file.sites.filter((s) => reach(made, file.towns[0]?.node ?? 0).seconds[s.node] === Infinity);
  if (lost.length > 0)
    throw new Error(
      `seed ${SEED}: no way to ${lost.map((s) => `${s.name} (${towns[s.town]?.name}, ${s.kind})`).join(", ")}`,
    );
  const times = file.sites.map((s) => seconds(made, go(made, file.towns[0]?.node ?? 0, s.node, 0)));
  const slowest = Math.max(...times);
  const late = file.sites.filter((_, i) => (times[i] ?? Infinity) > 60);
  if (late.length > 0)
    warn(
      `seed ${SEED}: ${late.length} gates more than 60 seconds' ride out, in ${[...new Set(late.map((s) => towns[s.town]?.name))].join(", ")}`,
    );
  // Water is flat: under the sea, its bay and shallows the height is the sea's level, under a river its surface's, so
  // the hills' light falls on no bed. How deep the water is, the ground byte says.
  // A grown region's river stands no higher than the land on its banks.
  const wet = new Uint8Array(Q * Q);
  for (let j = 0; j < Q; j++)
    for (let i = 0; i < Q; i++) {
      const [x, y] = [i * HEIGHT_STEP + 2, j * HEIGHT_STEP + 2];
      riverNear(x, y);
      const w = water[near.k];
      if (atSea(x, y)) [height[j * Q + i], wet[j * Q + i]] = [SEA_LEVEL, 1];
      // A grown region's river's shallows lie at its level too, so they meet its banks with it.
      else if (w !== undefined && near.d < w.half + (grown === undefined ? 1 : 2))
        [height[j * Q + i], wet[j * Q + i]] = [w.level, 2];
    }
  if (grown !== undefined)
    for (let j = 1; j < Q - 1; j++)
      for (let i = 1; i < Q - 1; i++) {
        const t = j * Q + i;
        if (wet[t] !== 2) continue;
        for (const n of [t - 1, t + 1, t - Q, t + Q])
          if (wet[n] === 0) height[t] = Math.min(height[t] ?? 0, height[n] ?? 0);
      }
  const homes = sites.filter((s) => s.kind === "home").length;
  const report = `seed ${SEED}${grown === undefined ? "" : `, region ${grown.region} at ${grown.cell.join(",")}`}: ${towns.map((t) => `${t.name} (${t.kind}) ${sites.filter((s) => s.town === t.id && s.kind === "home").length}`).join(", ")}; ${homes} home sites, ${sites.length - homes} outposts, ${features.length} features, ${file.nodes.length} nodes, ${edges.length} edges; farthest gate ${slowest.toFixed(1)} s; sites holding ${STAMPS.map(([w, h], k) => `${w - 8}x${h - 8} ${holding[k]}`).join(", ")}`;
  return {
    text: grown === undefined ? fileText(file) : fileText(regionFile(grown, file)),
    ground,
    sites: owner,
    height: Uint8Array.from(height, (h) => Math.round(clamp(h) * 255)),
    report,
    warnings,
  };

  /**
   * A grown region's file: everything in world tiles and the world's numbering (its lists follow those of the regions
   * made before), the roads laid in to it over their land last, and the rivers it sends on.
   */
  function regionFile(g: RegionPlan, f: WorldFile): RegionFile {
    const [n0, t0, s0] = [g.from.nodes, g.from.towns, g.from.sites];
    // Its nodes numbered on from the world's, but for a made region's port its road begins at, which keeps its number.
    const foreign = new Map(
      entries.flatMap((e) => (e.link.stretches.length === 0 ? [[to(e.node), e.link.node] as const] : [])),
    );
    const ids: number[] = [];
    let next = n0;
    f.nodes.forEach((_, k) => {
      ids[k] = foreign.get(k) ?? next++;
    });
    const id = (k: number): number => ids[k] ?? -1;
    // The nodes where a road laid in over an older region's land goes from one stretch to the next, after its own.
    let joined = next;
    const joins = entries.flatMap((e, link) =>
      e.link.stretches.slice(0, -1).map((pieces, after) => {
        const end = along({ a: 0, b: 0, kind: "road", pieces }, edgeLength({ a: 0, b: 0, kind: "road", pieces }));
        const last = pieces.at(-1);
        const at: XY = last !== undefined && "line" in last ? [last.line[2], last.line[3]] : [end.x, end.y];
        return { link, after, at, id: joined++ };
      }),
    );
    const xy = (p: { readonly x: number; readonly y: number }): { x: number; y: number } => ({
      x: p.x + AX,
      y: p.y + AY,
    });
    const box = <T extends Rect>(r: T): T => ({ ...r, x: r.x + AX, y: r.y + AY });
    return {
      region: g.region,
      cell: g.cell,
      at: [AX, AY],
      size: N,
      from: g.from,
      nodes: [
        ...f.nodes.flatMap(([x, y], k): XY[] => (foreign.has(k) ? [] : [[x + AX, y + AY]])),
        ...joins.map((j) => j.at),
      ],
      edges: [
        ...f.edges.map((e) => ({ ...e, a: id(e.a), b: id(e.b), pieces: e.pieces.map((p) => movedPiece(p, AX, AY)) })),
        ...entries.flatMap((e, k) =>
          e.link.stretches.map((pieces, i) => ({
            a: i === 0 ? e.link.node : (joins.find((j) => j.link === k && j.after === i - 1)?.id ?? -1),
            b:
              i === e.link.stretches.length - 1
                ? id(to(e.node))
                : (joins.find((j) => j.link === k && j.after === i)?.id ?? -1),
            kind: "road" as const,
            pieces,
          })),
        ),
      ],
      towns: f.towns.map((t) => ({ ...t, id: t.id + t0, node: id(t.node), square: box(t.square) })),
      sites: f.sites.map((s) => ({
        ...box(s),
        id: s.id + s0,
        town: s.town + t0,
        gate: xy(s.gate),
        yard: box(s.yard),
        node: id(s.node),
      })),
      features: f.features.map(box),
      stands: f.stands.map(box),
      outflows,
      ports: ports.map((q) => ({ node: id(to(q.node)), x: q.at[0] + AX, y: q.at[1] + AY })),
    };
  }
}

/** A file's text: one node, edge, town, site, feature or stand a line, so a change reads as the things it changed. */
export function fileText(file: WorldFile | RegionFile): string {
  const lines = Object.entries(file).map(
    ([k, v]) =>
      `"${k}": ${Array.isArray(v) && k !== "cell" && k !== "at" ? `[\n${v.map((i) => JSON.stringify(i)).join(",\n")}\n]` : JSON.stringify(v)}`,
  );
  return `{\n${lines.join(",\n")}\n}\n`;
}
