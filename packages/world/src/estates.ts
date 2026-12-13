// Estates: home sites added to a country already laid, each with a yard box that holds the largest yard a member can
// have made before the world (the whole guild land, `ESTATE_YARD`). The world is live, so this only ever adds: every site,
// node and edge keeps its id and every byte it had; new ones take ids after the last. In sites.png no tile of a site
// changes, and the ground and heights change only on the estates and their lanes. Each estate is laid as the generator
// lays a farmstead: its yard box on open, level, dry ground, a gate on the side facing its town, a lane from a crossroads
// of the ways already there the cheapest way over the land, and its outline grown from its box over the land round it,
// following woods' edges and brows, smoothed as every site's is.
// `tools/estates.ts` adds them to a folder of the country's files; `make.ts` adds them to the first region it makes.
import { chain, farOff, fit, Heap, paintWays, simplify, siteName, unit, wrap } from "./lay.ts";
import type { XY } from "./regions.ts";
import { go, seconds } from "./ride.ts";
import {
  along,
  type Edge,
  edgeLength,
  ESTATE_YARD,
  GROUNDS,
  HEIGHT_STEP,
  type Rect,
  type Site,
  STAND,
  WIDTH,
  type World,
  type WorldFile,
} from "./world.ts";

/** A country's files as bytes: world.json's contents, a ground byte and a site byte a tile, a height byte a texel. */
export interface Country {
  readonly file: WorldFile;
  readonly ground: Uint8Array;
  readonly height: Uint8Array;
  readonly sites: Uint8Array;
}

export interface EstateOptions {
  /** Salts every choice made by chance. */
  readonly seed: number;
  /** Estates near each town, at least (the capital twice as many). */
  readonly perTown?: number;
  /** Estates the country has once added to, at least, the rest where the land is most open. */
  readonly total?: number;
  /** The yard box each holds. */
  readonly yard?: { readonly w: number; readonly h: number };
  /** An estate's land, for its yard box's area (`LAND_PER_BOX` unless said): a great estate's is 5 (13-12, the lead). */
  readonly land?: number;
  /**
   * Where the open places by a crossroads have no room, every place in the country, the most open first, before it gives
   * up (a grown region's great estates). Unsaid, it gives up there, as the first region's estates were laid.
   */
  readonly anywhere?: boolean;
  /** Tiles every estate keeps from the country's edge, at least (24 unless said; a grown region's sites keep 56). */
  readonly border?: number;
  /** The most a yard box's ground may rise across it, in height steps (`LEVEL` unless said): levelled, it steps no more. */
  readonly level?: number;
  /** Names the world has given already, besides the country's own: none is given again. */
  readonly names?: ReadonlySet<string>;
}

const G = (g: (typeof GROUNDS)[number]): number => GROUNDS.indexOf(g);
/** Ground a site's outline never takes: wet, a cliff, a way, or a town's green. */
const NEVER = new Set([G("water"), G("shallows"), G("marsh"), G("face"), G("road"), G("green")]);
/** Ground a yard box never stands on, besides: bare rock. */
const NOT_UNDER_YARD = new Set([...NEVER, G("rock")]);
/** Ground a lane never crosses, but a river's water on a bridge. */
const LANE_BAD = new Set([G("water"), G("shallows"), G("marsh"), G("face"), G("rock")]);
/** Tiles a way keeps clear about its middle line as the generator laid them: a lane's 2.5. */
const ROOM = { road: 4, lane: 3, spur: 2, square: 0 } as const;
/** As the generator's lanes: from a gate to its box, from a gate out to where its lane may turn, the least arc, and how far a lane comes in square to the way it joins. */
const GATE_BACK = 3;
const GATE_RUN = 20;
const LANE_RADIUS = 22;
const JOIN_RUN = 36;
/** The straight a way has either side of a join, and the least stretch to the next join (`make.ts`'s STRAIGHT, 2 × STRAIGHT). */
const STRAIGHT = 6;
const STRAIGHT_ROOM = 12;
/** A town's square and its ring street, which nothing comes within. */
const RING = 11;
/** Tiles every side of an estate's yard box its own land, at least. */
const MARGIN = 14;
/** Tiles between an estate and another site, at least: more than the 2 a site's straight run looks out over. */
const GAP = 3;
/** The least distance between two towns' sites (the world's own test), with what a quarter-scale distance can be out. */
const TOWNS_APART = 108;
/** How far an estate's box's middle may stand from its town's square: near it, within its reach. */
const NEAR = 1100;
const NEAR_CAPITAL = 1300;
/** Its gate this much inside the minute's ride from the capital's square. */
const RIDE = 59;
/** Tiles past a great estate's levelled yard box over which its ground eases back to the land's own heights. */
const EASE = 24;
/** How far the land's noise moves the distance a great estate's ground eases by, at most, in tiles (`addEstates`). */
const WARP = 20;
/** An estate's land, for its yard box's area. */
const LAND_PER_BOX = 2.4;
/** The least land an estate has, for its box's area; and the most of its bounds its land fills (a box fills all). */
const ROOMY = 1.7;
const FILL = 0.72;
/** The longest an estate's outline runs dead straight, whatever it runs along: a ruler's line reads as a box's side. */
const STRAIGHTEST = 40;
/** The most an estate's box may rise across before it is levelled (height bytes). */
const LEVEL = 40;

/** Seeded chance: a hash of a point, and smooth noise over it. */
function chanceOf(seed: number) {
  const hash = (x: number, y: number, s: number): number => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s + seed * 7919, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x: number, y: number, s: number): number => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [(x - ix) ** 2 * (3 - 2 * (x - ix)), (y - iy) ** 2 * (3 - 2 * (y - iy))];
    const a = hash(ix, iy, s) + (hash(ix + 1, iy, s) - hash(ix, iy, s)) * u;
    const b = hash(ix, iy + 1, s) + (hash(ix + 1, iy + 1, s) - hash(ix, iy + 1, s)) * u;
    return a + (b - a) * v;
  };
  return { hash, noise };
}

/** Each cell's Euclidean distance (in cells) to the nearest cell set in `mask`, a `side` square (Felzenszwalb's two passes). */
function distanceTo(mask: Uint8Array, side: number): Float32Array {
  const INF = 1e12;
  const f = new Float64Array(side * side);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] === 1 ? 0 : INF;
  const [line, out, v, z] = [
    new Float64Array(side),
    new Float64Array(side),
    new Int32Array(side),
    new Float64Array(side + 1),
  ];
  const pass = (at: (k: number, i: number) => number): void => {
    for (let k = 0; k < side; k++) {
      for (let i = 0; i < side; i++) line[i] = f[at(k, i)] ?? INF;
      let j = 0;
      [v[0], z[0], z[1]] = [0, -Infinity, Infinity];
      for (let q = 1; q < side; q++) {
        let s = 0;
        for (;;) {
          const p = v[j] ?? 0;
          s = ((line[q] ?? 0) + q * q - ((line[p] ?? 0) + p * p)) / (2 * q - 2 * p);
          if (s > (z[j] ?? 0) || j === 0) break;
          j--;
        }
        if (s <= (z[j] ?? 0)) {
          [v[0], z[0], z[1]] = [q, -Infinity, Infinity];
          j = 0;
          continue;
        }
        j++;
        [v[j], z[j], z[j + 1]] = [q, s, Infinity];
      }
      j = 0;
      for (let q = 0; q < side; q++) {
        while ((z[j + 1] ?? Infinity) < q) j++;
        const p = v[j] ?? 0;
        out[q] = (q - p) ** 2 + (line[p] ?? 0);
      }
      for (let i = 0; i < side; i++) f[at(k, i)] = out[i] ?? INF;
    }
  };
  pass((k, i) => i * side + k);
  pass((k, i) => k * side + i);
  return Float32Array.from(f, (d) => Math.sqrt(d));
}

/** Summed counts of a byte a tile, one row and column more than the map: what any rectangle holds, at once. */
function summed(N: number, of: (t: number) => number): Int32Array {
  const sum = new Int32Array((N + 1) * (N + 1));
  for (let y = 0; y < N; y++) {
    let row = 0;
    for (let x = 0; x < N; x++) {
      row += of(y * N + x);
      sum[(y + 1) * (N + 1) + x + 1] = row + (sum[y * (N + 1) + x + 1] ?? 0);
    }
  }
  return sum;
}
const countIn = (N: number, sum: Int32Array, x0: number, y0: number, x1: number, y1: number): number => {
  const at = (x: number, y: number): number => sum[y * (N + 1) + x] ?? 0;
  return at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0);
};

/** Tiles from a rectangle, edge to edge. */
const fromRect = (r: Rect, x: number, y: number): number =>
  Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.h)));
/** The side a gate is on, by the way out of the site through it. */
const FACES: Readonly<Record<string, Site["faces"]>> = { "0,-1": "n", "0,1": "s", "-1,0": "w", "1,0": "e" };

/** The heading out of node `n` along edge `e`. */
const outOf = (e: Edge, n: number): number => {
  const l = edgeLength(e);
  return e.a === n ? along(e, 0.25).heading : along(e, l - 0.25).heading + Math.PI;
};
/** Whether an edge runs straight for `d` tiles from node `n`. */
const straightFrom = (e: Edge, n: number, d: number): boolean => {
  const l = edgeLength(e);
  if (l < d) return false;
  const h = outOf(e, n);
  for (let s = 0.25; s <= d; s += 1) {
    const p = along(e, e.a === n ? s : l - s);
    if (Math.abs(wrap((e.a === n ? p.heading : p.heading + Math.PI) - h)) > 1e-4) return false;
  }
  return true;
};
/** The longest run of a set of tiles' outline along a row or a column, in tiles. */
function longestRun(N: number, tiles: ReadonlySet<number>): number {
  let most = 0;
  const runs = new Map<string, number>();
  // North to south, west to east: the tile before each along a side is counted first.
  for (const t of [...tiles].toSorted((a, b) => a - b))
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      if (tiles.has(t + dy * N + dx)) continue;
      // A side of the outline: its run carries on from the tile before it along the side.
      const back = dy === 0 ? t - N : t - 1;
      const key = (u: number): string => `${u},${dx},${dy}`;
      const len = (runs.get(key(back)) ?? 0) + 1;
      runs.set(key(t), len);
      most = Math.max(most, len);
    }
  return most;
}

/** A place a lane may join the ways: a node where a way runs straight through, and the heading a lane leaves it by. */
interface Join {
  readonly node: number;
  readonly through: number;
  readonly leaves: number;
}

/**
 * Estates added to a country: `perTown` near each town (the capital twice as many), then where the land is most open,
 * until it has `total` sites whose yard box holds `yard`; none where it already has that many. The ground, heights and
 * sites arrays are written in place; the file given is left as it was, and the one returned has the estates appended.
 */
export function addEstates(
  c: Country,
  options: EstateOptions,
): { readonly file: WorldFile; readonly added: Site[]; readonly warnings: readonly string[] } {
  const { seed, perTown = 1, total = 14, yard = ESTATE_YARD, land = LAND_PER_BOX, anywhere = false } = options;
  const { level: flat = LEVEL, names: before = new Set<string>() } = options;
  const { ground, height, sites: owner } = c;
  // Tiles a side: the first region's `SIZE`, a grown region's `REGION`, as its ground is.
  const N = Math.round(Math.sqrt(ground.length));
  const Q = N / HEIGHT_STEP;
  const holds = (s: Site): boolean => s.kind === "home" && s.yard.w >= yard.w && s.yard.h >= yard.h;
  const had = c.file.sites.filter(holds);
  if (had.length >= total) return { file: c.file, added: [], warnings: [] };
  const { hash, noise } = chanceOf(seed);
  const nodes: XY[] = [...c.file.nodes];
  const edges: Edge[] = [...c.file.edges];
  const sites: Site[] = [...c.file.sites];
  const { towns, features, stands } = c.file;
  const capital = towns.find((t) => t.kind === "capital") ?? towns[0];
  if (capital === undefined) throw new Error("a country with no towns");
  const kindAt = (x: number, y: number): number => (ground[y * N + x] ?? 0) & 15;
  /** Water a lane may bridge: a river's (depth 8 in its detail), never the sea's. */
  const river = (t: number): boolean =>
    ((ground[t] ?? 0) & 15) === G("water") || ((ground[t] ?? 0) & 15) === G("shallows")
      ? (ground[t] ?? 0) >> 4 === 8
      : false;
  const squareZone = (t: (typeof towns)[number]): Rect => ({
    x: t.square.x - RING - 3,
    y: t.square.y - RING - 3,
    w: t.square.w + 2 * RING + 6,
    h: t.square.h + 2 * RING + 6,
  });
  const standRect = (s: (typeof stands)[number]): Rect => ({
    x: s.x,
    y: s.y - STAND[s.kind].reach,
    w: s.w,
    h: s.h + STAND[s.kind].reach,
  });

  // ---- What no estate takes: ways and their verges, other sites and a gap round them, towns' hearts, features and what
  // stands, each kept off by a distance that wanders, so no edge an estate meets is a ruler's.
  const wayMask = new Uint8Array(N * N);
  const markWay = (e: Edge): void => {
    const r = e.kind === "spur" ? WIDTH.spur / 2 + 0.5 : Math.max(WIDTH[e.kind], WIDTH.lane) / 2 + 1.5;
    for (let d = 0, l = edgeLength(e); d <= l; d += 0.5) {
      const p = along(e, d);
      for (let ty = Math.floor(p.y - r); ty <= p.y + r; ty++)
        for (let tx = Math.floor(p.x - r); tx <= p.x + r; tx++)
          if (tx >= 0 && ty >= 0 && tx < N && ty < N && Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) < r)
            wayMask[ty * N + tx] = 1;
    }
  };
  for (const e of edges) markWay(e);
  const kept = new Uint8Array(N * N);
  const keepOff = (r: Rect, base: number, wander: number, salt: number): void => {
    const m = base + wander;
    for (let y = Math.max(0, Math.floor(r.y - m)); y < Math.min(N, r.y + r.h + m); y++)
      for (let x = Math.max(0, Math.floor(r.x - m)); x < Math.min(N, r.x + r.w + m); x++)
        if (fromRect(r, x + 0.5, y + 0.5) < base + wander * noise(x / 17, y / 17, salt)) kept[y * N + x] = 1;
  };
  towns.forEach((t) => keepOff(squareZone(t), 50, 30, 11));
  features.forEach((f) => keepOff(f, 5, 6, 12));
  stands.forEach((s) => keepOff(standRect(s), 4, 4, 13));
  const BORDER = options.border ?? 24;
  /** Whether an estate may take a tile at all (the town's own land aside). */
  const near = new Uint8Array(N * N);
  const markNearSites = (x0: number, y0: number, x1: number, y1: number): void => {
    for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
        if ((owner[y * N + x] ?? 0) === 0) continue;
        for (let dy = -GAP; dy <= GAP; dy++)
          for (let dx = -GAP; dx <= GAP; dx++) {
            const [u, v] = [x + dx, y + dy];
            if (u >= 0 && v >= 0 && u < N && v < N) near[v * N + u] = 1;
          }
      }
  };
  markNearSites(0, 0, N - 1, N - 1);
  /**
   * What no estate takes a part of, nor a lane crosses: a field, and a copse planted between the sites (a small wood
   * of the copse's own ground, as the land maker plants it). An estate goes round them.
   */
  const keepWhole = new Uint8Array(N * N);
  {
    const COPSE = G("trees") | (3 << 4);
    const seen = new Uint8Array(N * N);
    for (let t0 = 0; t0 < N * N; t0++) {
      if (((ground[t0] ?? 0) & 15) === G("field")) keepWhole[t0] = 1;
      if (ground[t0] !== COPSE || seen[t0] === 1) continue;
      const part = [t0];
      seen[t0] = 1;
      for (let q = 0; q < part.length && part.length <= 6000; q++) {
        const t = part[q] ?? 0;
        for (const n of [t - 1, t + 1, t - N, t + N])
          if (n >= 0 && n < N * N && seen[n] === 0 && ground[n] === COPSE) {
            seen[n] = 1;
            part.push(n);
          }
      }
      if (part.length <= 6000) for (const t of part) keepWhole[t] = 1;
    }
  }
  const free = (t: number): boolean => {
    const [x, y] = [t % N, Math.floor(t / N)];
    return (
      x >= BORDER &&
      y >= BORDER &&
      x < N - BORDER &&
      y < N - BORDER &&
      owner[t] === 0 &&
      keepWhole[t] === 0 &&
      near[t] === 0 &&
      wayMask[t] === 0 &&
      kept[t] === 0 &&
      !NEVER.has((ground[t] ?? 0) & 15)
    );
  };

  // ---- Each town's sites, as a distance a quarter-tile texel away (in tiles): no two towns' sites within 100 tiles.
  const townOfSite = (o: number): number => sites[o - 1]?.town ?? -1;
  const farFrom = towns.map((t) => {
    const mask = new Uint8Array(Q * Q);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const o = owner[y * N + x] ?? 0;
        if (o > 0 && townOfSite(o) === t.id) mask[(y >> 2) * Q + (x >> 2)] = 1;
      }
    return { mask, dist: distanceTo(mask, Q) };
  });
  /** Whether a tile is far enough from every other town's sites for an estate of `town`. */
  const apart = (town: number, x: number, y: number): boolean =>
    farFrom.every((f, u) => u === town || (f.dist[(y >> 2) * Q + (x >> 2)] ?? 0) * HEIGHT_STEP >= TOWNS_APART);
  /** The town a place is in: the nearest square, the capital's distance counted less (as the generator counts it). */
  const townAt = (x: number, y: number): number => {
    let [best, by] = [0, Infinity];
    for (const t of towns) {
      const d =
        Math.hypot(t.square.x + t.square.w / 2 - x, t.square.y + t.square.h / 2 - y) / (t.kind === "capital" ? 1.5 : 1);
      if (d < by) [best, by] = [t.id, d];
    }
    return best;
  };

  // ---- Where a lane may join: a node a road or lane runs straight through, with room for one more way square to it.
  const edgesAt: number[][] = nodes.map(() => []);
  edges.forEach((e, i) => {
    edgesAt[e.a]?.push(i);
    edgesAt[e.b]?.push(i);
  });
  const gates = new Set(sites.map((s) => s.node));
  const townNodes = new Set(towns.map((t) => t.node));
  const joins: Join[] = [];
  nodes.forEach((_, n) => {
    const at = edgesAt[n] ?? [];
    if (gates.has(n) || townNodes.has(n) || at.length < 2 || at.length > 3) return;
    const ways = at.map((i) => edges[i]).filter((e): e is Edge => e !== undefined);
    if (ways.some((e) => e.kind !== "road" && e.kind !== "lane")) return;
    const heads = ways.map((e) => outOf(e, n));
    for (let i = 0; i < ways.length; i++)
      for (let j = i + 1; j < ways.length; j++) {
        const [a, b] = [ways[i], ways[j]];
        if (a === undefined || b === undefined || a.kind !== b.kind) continue;
        if (Math.abs(wrap((heads[i] ?? 0) - (heads[j] ?? 0) - Math.PI)) > 1e-3) continue;
        if (!straightFrom(a, n, STRAIGHT) || !straightFrom(b, n, STRAIGHT)) continue;
        if (edgeLength(a) < STRAIGHT_ROOM || edgeLength(b) < STRAIGHT_ROOM) continue;
        for (const side of [1, -1]) {
          const leaves = (heads[i] ?? 0) + (side * Math.PI) / 2;
          if (heads.every((h) => Math.abs(wrap(h - leaves)) >= (50 * Math.PI) / 180))
            joins.push({ node: n, through: heads[i] ?? 0, leaves });
        }
      }
  });

  // ---- Ways as points a tile apart, by 32-tile cell: what a lane keeps clear of.
  const WAYCELL = 32;
  const WC = N / WAYCELL;
  const wayGrid: { x: number; y: number; room: number }[][] = Array.from({ length: WC * WC }, () => []);
  const sampleWay = (e: Edge): void => {
    for (let s = 0, l = edgeLength(e); s <= l; s += 1) {
      const p = along(e, Math.min(s, l));
      wayGrid[
        Math.min(WC - 1, Math.max(0, Math.floor(p.y / WAYCELL))) * WC +
          Math.min(WC - 1, Math.max(0, Math.floor(p.x / WAYCELL)))
      ]?.push({ x: p.x, y: p.y, room: ROOM[e.kind] / 2 });
    }
  };
  edges.forEach(sampleWay);
  const wayNear = (x: number, y: number, r: number): boolean => {
    const [ci, cj] = [Math.floor(x / WAYCELL), Math.floor(y / WAYCELL)];
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        if (i < 0 || j < 0 || i >= WC || j >= WC) continue;
        for (const p of wayGrid[j * WC + i] ?? []) if (Math.hypot(p.x - x, p.y - y) < r + p.room) return true;
      }
    return false;
  };
  const shut = [...towns.map(squareZone), ...features, ...stands.map(standRect)];

  // ---- The lane's 8-tile cells: what they cost to cross (up a slope and through a wood dearer, a river dearest), and
  // which no lane crosses (a site, a way, a town's heart, wet or rocky ground).
  const BAD = N / 8;
  const texel = (x: number, y: number): number =>
    height[Math.max(0, Math.min(Q - 1, y >> 2)) * Q + Math.max(0, Math.min(Q - 1, x >> 2))] ?? 0;
  const cellCost = (): Float32Array => {
    const cost = new Float32Array(BAD * BAD);
    const [trees, wet, hard, close, crop] = [
      new Uint16Array(BAD * BAD),
      new Uint8Array(BAD * BAD),
      new Uint8Array(BAD * BAD),
      new Uint8Array(BAD * BAD),
      new Uint8Array(BAD * BAD),
    ];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [t, cl] = [y * N + x, (y >> 3) * BAD + (x >> 3)];
        const k = (ground[t] ?? 0) & 15;
        if (k === G("trees")) trees[cl] = (trees[cl] ?? 0) + 1;
        if (river(t)) wet[cl] = 1;
        else if (LANE_BAD.has(k) || (owner[t] ?? 0) > 0 || wayMask[t] === 1) hard[cl] = 1;
        if (near[t] === 1) close[cl] = 1;
        if (keepWhole[t] === 1) crop[cl] = 1;
      }
    for (const r of shut)
      for (let j = Math.max(0, (r.y - 2) >> 3); j <= Math.min(BAD - 1, (r.y + r.h + 2) >> 3); j++)
        for (let i = Math.max(0, (r.x - 2) >> 3); i <= Math.min(BAD - 1, (r.x + r.w + 2) >> 3); i++)
          hard[j * BAD + i] = 1;
    for (let cl = 0; cl < BAD * BAD; cl++) {
      const [x, y] = [(cl % BAD) * 8 + 4, Math.floor(cl / BAD) * 8 + 4];
      const slope =
        ((Math.abs(texel(x + 8, y) - texel(x - 8, y)) + Math.abs(texel(x, y + 8) - texel(x, y - 8))) / 255 / 16) * 100;
      cost[cl] =
        hard[cl] === 1
          ? Infinity
          : 1 +
            18 * slope +
            3 * ((trees[cl] ?? 0) / 64) +
            1.2 * noise(x / 48, y / 48, 51) +
            14 * (wet[cl] ?? 0) +
            30 * (close[cl] ?? 0);
    }
    return cost;
  };
  let laneCost = cellCost();

  // ---- Ride time from the capital's square, as a player is told.
  const worldNow = (): World => ({
    ...c.file,
    nodes: nodes.map(([x, y]) => ({ x, y })),
    edges,
    sites,
  });

  /** A lane from a join to a gate, out of a box: its pieces and join, clear of everything, its gate within the ride; or null. */
  function laneTo(box: Rect, gate: XY, out: XY): { pieces: Edge["pieces"]; join: Join } | null {
    const outAt: XY = [gate[0] + out[0] * GATE_RUN, gate[1] + out[1] * GATE_RUN];
    const start = (Math.floor(outAt[1]) >> 3) * BAD + (Math.floor(outAt[0]) >> 3);
    if (!Number.isFinite(laneCost[start] ?? Infinity)) return null;
    // Leads (where a lane from a join first turns), by cell.
    const leadAt = new Map<number, { join: Join; lead: XY }[]>();
    for (const join of joins) {
      const n = nodes[join.node];
      if (n === undefined) continue;
      const lead: XY = [n[0] + Math.cos(join.leaves) * JOIN_RUN, n[1] + Math.sin(join.leaves) * JOIN_RUN];
      if (Math.hypot(lead[0] - outAt[0], lead[1] - outAt[1]) > 1200) continue;
      const cl = (Math.floor(lead[1]) >> 3) * BAD + (Math.floor(lead[0]) >> 3);
      if (!Number.isFinite(laneCost[cl] ?? Infinity)) continue;
      leadAt.set(cl, [...(leadAt.get(cl) ?? []), { join, lead }]);
    }
    if (leadAt.size === 0) return null;
    // The cheapest cells out from the gate's run, as far as 400 (Dijkstra), with its own box and its margin shut.
    const dist = new Float32Array(BAD * BAD).fill(Infinity);
    const prev = new Int32Array(BAD * BAD).fill(-1);
    const done = new Uint8Array(BAD * BAD);
    const ownBox = (c2: number): boolean => {
      const [x, y] = [(c2 % BAD) * 8, Math.floor(c2 / BAD) * 8];
      return x + 8 > box.x - 4 && y + 8 > box.y - 4 && x < box.x + box.w + 4 && y < box.y + box.h + 4;
    };
    const heap = new Heap(dist);
    dist[start] = 0;
    heap.push(start);
    const reached: number[] = [];
    for (let cl = heap.pop(); cl >= 0; cl = heap.pop()) {
      if (done[cl] === 1) continue;
      done[cl] = 1;
      if ((dist[cl] ?? 0) > 900) break;
      if (leadAt.has(cl)) reached.push(cl);
      const [i, j] = [cl % BAD, Math.floor(cl / BAD)];
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const [ni, nj] = [i + di, j + dj];
          if ((di === 0 && dj === 0) || ni < 0 || nj < 0 || ni >= BAD || nj >= BAD) continue;
          const n = nj * BAD + ni;
          const k = laneCost[n] ?? Infinity;
          if (!Number.isFinite(k) || ownBox(n)) continue;
          const step = (((laneCost[cl] ?? 1) + k) / 2) * Math.hypot(di, dj);
          if ((dist[cl] ?? 0) + step < (dist[n] ?? 0)) {
            [dist[n], prev[n]] = [(dist[cl] ?? 0) + step, cl];
            heap.push(n);
          }
        }
    }
    const centre = (c2: number): XY => [(c2 % BAD) * 8 + 4, Math.floor(c2 / BAD) * 8 + 4];
    // Clear of water but a river's, every site, its own box, every square, feature and thing standing, and every other way.
    const clearOf = (pieces: Edge["pieces"]): boolean => {
      const e: Edge = { a: 0, b: 0, kind: "lane", pieces };
      const len = edgeLength(e);
      for (let d = 0; d <= len; d += 1) {
        const p = along(e, d);
        const [tx, ty] = [Math.floor(p.x), Math.floor(p.y)];
        const t = ty * N + tx;
        if (tx < 0 || ty < 0 || tx >= N || ty >= N) return false;
        if (LANE_BAD.has((ground[t] ?? 0) & 15) && !river(t)) return false;
        if (d > 3 && d < len - 3 && ((owner[t] ?? 0) > 0 || near[t] === 1)) return false;
        if (d < len - 2 && fromRect(box, p.x, p.y) < 2.9) return false;
        if (d > 8 && shut.some((r) => fromRect(r, p.x, p.y) < 2)) return false;
        if (d > JOIN_RUN / 2 && d < len - 4 && wayNear(p.x, p.y, ROOM.lane / 2 + 3)) return false;
      }
      return true;
    };
    for (const cl of reached.toSorted((a, b) => (dist[a] ?? 0) - (dist[b] ?? 0)).slice(0, 24)) {
      const path = [cl];
      for (let p = prev[cl] ?? -1; p >= 0; p = prev[p] ?? -1) path.push(p);
      for (const { join, lead } of leadAt.get(cl) ?? []) {
        const meetAt = nodes[join.node] ?? ([0, 0] as const);
        const mid = path
          .slice(1, -1)
          .map(centre)
          .filter((p) => farOff(p, meetAt, 1.5 * JOIN_RUN) && farOff(p, lead, JOIN_RUN) && farOff(p, outAt, GATE_RUN));
        for (const eps of [6, 3, 1.5]) {
          const pts = simplify([lead, ...mid, outAt], eps);
          // A turn too sharp to take on an arc just past the lead is split in two, so the lead's square run is kept.
          const next = pts[1] ?? outAt;
          const [u, v] = [unit(meetAt, lead), unit(lead, next)];
          if (u[0] * v[0] + u[1] * v[1] < 0.2 && farOff(next, lead, 2 * JOIN_RUN)) {
            const half = unit([0, 0], [u[0] + v[0], u[1] + v[1]]);
            pts.splice(1, 0, [lead[0] + half[0] * JOIN_RUN, lead[1] + half[1] * JOIN_RUN]);
          }
          const pieces = chain(fit([meetAt, ...pts, gate], [LANE_RADIUS, 60]), meetAt, gate);
          const first = pieces[0];
          const leaves =
            first !== undefined && "line" in first
              ? Math.atan2(first.line[3] - first.line[1], first.line[2] - first.line[0])
              : NaN;
          if (Number.isNaN(leaves) || Math.abs(Math.cos(leaves - join.through)) > 0.26 || !clearOf(pieces)) continue;
          // Within the ride: timed over the ways with this lane on them.
          const w = worldNow();
          const gateNode = w.nodes.length;
          const timed: World = {
            ...w,
            nodes: [...w.nodes, { x: gate[0], y: gate[1] }],
            edges: [...w.edges, { a: join.node, b: gateNode, kind: "lane", pieces }],
          };
          if (seconds(timed, go(timed, capital?.node ?? 0, gateNode, 0)) > RIDE) continue;
          return { pieces, join };
        }
      }
    }
    return null;
  }

  // ---- An estate's outline, grown as the land maker grows every site's (`make.ts`): the land cut into enclosures by its
  // own lines (a brow, a wood's edge, a few long lines wandering across the flat, and every way); its box and way in,
  // then each enclosure about its box (one larger than it still needs only as far as its own uneven round reaches), then
  // the enclosures nearest its gate in turn, until it has its land; then smoothed (nothing narrower than 8 tiles), its
  // holes filled, and in one piece from its gate. Fields and copses are never taken: it goes round them.
  const fbm = (x: number, y: number, scale: number, s: number): number => {
    let [sum, amp, norm, f] = [0, 1, 0, 1 / scale];
    for (let o = 0; o < 2; o++, amp /= 2, f *= 2) [sum, norm] = [sum + amp * noise(x * f, y * f, s + o), norm + amp];
    return sum / norm;
  };
  const texelOf = (i: number, j: number): number => texel(i * HEIGHT_STEP, j * HEIGHT_STEP) / 255;
  /** Heights between texels, 0 to 1. */
  const heightAt = (x: number, y: number): number => {
    const [fx, fy] = [x / HEIGHT_STEP - 0.5, y / HEIGHT_STEP - 0.5];
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
    const [ax, ay] = [fx - ix, fy - iy];
    return (
      (texelOf(ix, iy) * (1 - ax) + texelOf(ix + 1, iy) * ax) * (1 - ay) +
      (texelOf(ix, iy + 1) * (1 - ax) + texelOf(ix + 1, iy + 1) * ax) * ay
    );
  };
  const wood = (t: number): boolean => ((ground[t] ?? 0) & 15) === G("trees");
  /** Each tile's line-bounded piece of land, as the land maker labels it. */
  const labelAt = (x: number, y: number): number => {
    const bend = 0.9 * noise(x / 22, y / 22, 76) + 0.5 * noise(x / 50, y / 50, 77) - 0.7;
    const brow = Math.floor(heightAt(x, y) * 30 + 0.8 * noise(x / 90, y / 90, 72) + bend);
    const across = Math.floor(fbm(x, y, 260, 73) * 15 + bend);
    const along3 = Math.floor(fbm(x, y, 240, 75) * 15 - bend);
    return (((brow * 32 + across) * 32 + along3) * 2 + (wood(y * N + x) ? 1 : 0)) >>> 0;
  };
  function outlineOf(town: number, box: Rect, inward: XY, gate: XY, lane: Set<number>): number[] | null {
    const want = Math.round(box.w * box.h * land);
    const may = (t: number): boolean =>
      free(t) && !lane.has(t) && keepWhole[t] === 0 && apart(town, t % N, Math.floor(t / N));
    // The enclosures within reach of its box.
    const R = 240;
    const [wx0, wy0] = [Math.max(0, box.x - R), Math.max(0, box.y - R)];
    const [wx1, wy1] = [Math.min(N, box.x + box.w + R), Math.min(N, box.y + box.h + R)];
    const ww = wx1 - wx0;
    const local = (t: number): number => (Math.floor(t / N) - wy0) * ww + (t % N) - wx0;
    const inWindow = (t: number): boolean => {
      const [x, y] = [t % N, Math.floor(t / N)];
      return x >= wx0 && y >= wy0 && x < wx1 && y < wy1;
    };
    const label = new Int32Array(ww * (wy1 - wy0)).fill(-1);
    for (let y = wy0; y < wy1; y++)
      for (let x = wx0; x < wx1; x++) if (may(y * N + x)) label[(y - wy0) * ww + x - wx0] = labelAt(x, y) & 0x7fffffff;
    const enc = new Int32Array(label.length).fill(-1);
    const pieces: { tiles: number[]; x: number; y: number }[] = [];
    for (let y = wy0; y < wy1; y++)
      for (let x = wx0; x < wx1; x++) {
        const l0 = (y - wy0) * ww + x - wx0;
        if ((label[l0] ?? -1) < 0 || (enc[l0] ?? 0) >= 0) continue;
        const k = pieces.length;
        const tiles = [y * N + x];
        enc[l0] = k;
        let [sx, sy] = [0, 0];
        for (let q = 0; q < tiles.length; q++) {
          const t = tiles[q] ?? 0;
          [sx, sy] = [sx + (t % N), sy + Math.floor(t / N)];
          for (const n of [t - 1, t + 1, t - N, t + N]) {
            if (!inWindow(n)) continue;
            const ln = local(n);
            if (enc[ln] === -1 && label[ln] === label[l0]) {
              enc[ln] = k;
              tiles.push(n);
            }
          }
        }
        pieces.push({ tiles, x: sx / tiles.length, y: sy / tiles.length });
      }
    const seeds: number[] = [];
    for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) seeds.push(y * N + x);
    const wayIn: number[] = [];
    for (let d = 0; d <= GATE_BACK + 1; d++)
      for (let k = -2; k <= 2; k++) {
        const [x, y] = [
          Math.floor(gate[0] + inward[0] * d - inward[1] * k),
          Math.floor(gate[1] + inward[1] * d + inward[0] * k),
        ];
        const t = y * N + x;
        if (may(t) && !seeds.includes(t)) wayIn.push(t);
      }
    const mine = new Set<number>([...seeds, ...wayIn]);
    const taken = new Set<number>();
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    const base = Math.hypot(box.w, box.h) / 2 + 6 + 0.35 * Math.sqrt(want / Math.PI);
    const salt = hash(box.x, box.y, 140) * 97;
    /** How far its land reaches from its box's middle at a heading: a smooth, uneven round, never inside the box's corners. */
    const reachAt = (a: number): number =>
      Math.max(
        Math.hypot(box.w, box.h) / 2 + 4,
        base * (0.8 + 0.5 * noise(Math.cos(a) * 1.6 + salt, Math.sin(a) * 1.6, 141)),
      );
    // Each enclosure about its box.
    const about = new Set<number>();
    for (let y = box.y - 1; y <= box.y + box.h; y++)
      for (let x = box.x - 1; x <= box.x + box.w; x++) {
        const t = y * N + x;
        if (inWindow(t) && (enc[local(t)] ?? -1) >= 0) about.add(enc[local(t)] ?? 0);
      }
    const next: { k: number; cost: number }[] = [];
    const cost = (k: number): number => {
      const e = pieces[k];
      return e === undefined ? Infinity : Math.hypot(e.x - gate[0], e.y - gate[1]) / Math.sqrt(want);
    };
    const onFrom = (k: number, so: number): void => {
      for (const t of pieces[k]?.tiles ?? [])
        if (mine.has(t))
          for (const n of [t - 1, t + 1, t - N, t + N]) {
            if (!inWindow(n)) continue;
            const m = enc[local(n)] ?? -1;
            if (m >= 0 && m !== k && !taken.has(m) && !about.has(m)) next.push({ k: m, cost: so + 0.01 + cost(m) });
          }
    };
    for (const k of about) {
      const e = pieces[k];
      if (e === undefined) continue;
      const all = e.tiles.length <= 1.2 * Math.max(0, want - mine.size);
      for (const t of e.tiles) {
        const [dx, dy] = [(t % N) - cx, Math.floor(t / N) - cy];
        if (all || Math.hypot(dx, dy) <= reachAt(Math.atan2(dy, dx))) mine.add(t);
      }
      taken.add(k);
    }
    for (const k of about) onFrom(k, 0);
    // Then the nearest its gate, none past what it still needs and half.
    while (next.length > 0 && mine.size < want) {
      let at = 0;
      next.forEach((cand, i) => {
        if (cand.cost < (next[at]?.cost ?? Infinity)) at = i;
      });
      const [{ k, cost: so } = { k: -1, cost: 0 }] = next.splice(at, 1);
      const e = pieces[k];
      if (e === undefined || taken.has(k)) continue;
      if (e.tiles.length > 1.5 * (want - mine.size) + 1500) continue;
      taken.add(k);
      for (const t of e.tiles) mine.add(t);
      onFrom(k, so);
    }
    // Holes in it: a tile it could take, under 400 of them shut in by it alone, are its.
    const [bx0, by0, bx1, by1] = [...mine].reduce(
      ([a, b, cc, d], t) => [
        Math.min(a, t % N),
        Math.min(b, Math.floor(t / N)),
        Math.max(cc, t % N),
        Math.max(d, Math.floor(t / N)),
      ],
      [N, N, 0, 0],
    );
    const seen = new Set<number>();
    for (let y = by0; y <= by1; y++)
      for (let x = bx0; x <= bx1; x++) {
        const t0 = y * N + x;
        if (mine.has(t0) || seen.has(t0) || !may(t0)) continue;
        const hole = [t0];
        seen.add(t0);
        let shutIn = true;
        for (let k = 0; k < hole.length && hole.length <= 400; k++) {
          const t = hole[k] ?? 0;
          for (const n of [t - 1, t + 1, t - N, t + N]) {
            if (mine.has(n) || seen.has(n)) continue;
            if (!may(n)) shutIn = false;
            else {
              seen.add(n);
              hole.push(n);
            }
          }
        }
        if (shutIn && hole.length <= 400) for (const t of hole) mine.add(t);
      }
    // Nothing narrower than about 8 tiles (an opening of radius 4), its box and way in kept.
    const keep = new Set([...seeds, ...wayIn]);
    const DISC: [number, number][] = [];
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + dy * dy <= 17) DISC.push([dx, dy]);
    const core = new Set<number>();
    for (const t of mine) if (DISC.every(([dx, dy]) => mine.has(t + dy * N + dx))) core.add(t);
    for (const t of mine)
      if (!keep.has(t) && !core.has(t) && !DISC.some(([dx, dy]) => core.has(t + dy * N + dx))) mine.delete(t);
    // In one piece side to side, from its box.
    const whole = new Set<number>();
    const stack = seeds.filter((t) => mine.has(t));
    for (const t of stack) whole.add(t);
    while (stack.length > 0) {
      const t = stack.pop() ?? 0;
      for (const n of [t - 1, t + 1, t - N, t + N])
        if (mine.has(n) && !whole.has(n)) {
          whole.add(n);
          stack.push(n);
        }
    }
    return [...whole];
  }

  /**
   * Whether an outline is drawn as the world's test asks of every site: no edge straight for more than 24 tiles but where
   * it follows a way, water, the shore, a field or a wood within 2 tiles (on `on`, the ground with the lane painted).
   */
  function smooth(tiles: Set<number>, on: Uint8Array): boolean {
    const follows = new Set([G("road"), G("water"), G("shallows"), G("sand"), G("field"), G("marsh"), G("trees")]);
    const xs = [...tiles].map((t) => t % N);
    const ys = [...tiles].map((t) => Math.floor(t / N));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      const [a0, a1, b0, b1] = dy === 0 ? [x0, x1, y0, y1 + 1] : [y0, y1, x0, x1 + 1];
      for (let a = a0; a <= a1; a++) {
        let [run, kept2] = [0, 0];
        for (let b = b0; b <= b1; b++) {
          const [x, y] = dy === 0 ? [a, b] : [b, a];
          const t = y * N + x;
          const edge = tiles.has(t) && !tiles.has(t + dy * N + dx);
          if (edge) run++;
          else {
            if (run > 24 && kept2 * 4 < run * 3) return false;
            [run, kept2] = [0, 0];
          }
          if (edge)
            for (let d = 1; d <= 2; d++)
              if (follows.has((on[(y + dy * d) * N + x + dx * d] ?? 0) & 15)) {
                kept2++;
                break;
              }
        }
      }
    }
    return true;
  }

  // ---- The places a yard box may stand: every 8 tiles, the box on ground it may stand on, its margin free, level enough.
  const boxSum = (): { yardOk: Int32Array; freeOk: Int32Array } => ({
    yardOk: summed(N, (t) => (free(t) && !NOT_UNDER_YARD.has((ground[t] ?? 0) & 15) ? 1 : 0)),
    freeOk: summed(N, (t) => (free(t) ? 1 : 0)),
  });
  let sums = boxSum();
  const spaced: Rect[] = [];
  const candidates = (): { box: Rect; town: number; open: number }[] => {
    const out: { box: Rect; town: number; open: number }[] = [];
    const [W, H] = [yard.w, yard.h];
    for (let y = BORDER + MARGIN; y + H + MARGIN < N - BORDER; y += 8)
      for (let x = BORDER + MARGIN; x + W + MARGIN < N - BORDER; x += 8) {
        if (countIn(N, sums.yardOk, x, y, x + W, y + H) !== W * H) continue;
        if (
          countIn(N, sums.freeOk, x - MARGIN, y - MARGIN, x + W + MARGIN, y + H + MARGIN) !==
          (W + 2 * MARGIN) * (H + 2 * MARGIN)
        )
          continue;
        const box = { x, y, w: W, h: H };
        if (spaced.some((r) => fromRect(r, x + W / 2, y + H / 2) < 260)) continue;
        const town = townAt(x + W / 2, y + H / 2);
        let ok = true;
        for (let k = 0; k <= 16 && ok; k++) {
          const f = k / 16;
          for (const [px, py] of [
            [x - MARGIN + f * (W + 2 * MARGIN), y - MARGIN],
            [x - MARGIN + f * (W + 2 * MARGIN), y + H + MARGIN],
            [x - MARGIN, y - MARGIN + f * (H + 2 * MARGIN)],
            [x + W + MARGIN, y - MARGIN + f * (H + 2 * MARGIN)],
          ] as const)
            if (!apart(town, Math.floor(px), Math.floor(py))) ok = false;
        }
        if (!ok) continue;
        let [lo, hi] = [255, 0];
        for (let j = y >> 2; j <= (y + H) >> 2; j++)
          for (let i = x >> 2; i <= (x + W) >> 2; i++)
            [lo, hi] = [Math.min(lo, height[j * Q + i] ?? 0), Math.max(hi, height[j * Q + i] ?? 0)];
        if (hi - lo > flat) continue;
        // How open the land round it is: free tiles within 80 of it.
        const open = countIn(
          N,
          sums.freeOk,
          Math.max(0, x - 80),
          Math.max(0, y - 80),
          Math.min(N, x + W + 80),
          Math.min(N, y + H + 80),
        );
        out.push({ box, town, open });
      }
    return out;
  };

  const added: Site[] = [];
  const warnings: string[] = [];
  const used = new Set([...before, ...towns.map((t) => t.name), ...sites.map((s) => s.name)]);
  /** Tries the places in order till one takes an estate whole; adds it. Whether one did. */
  function place(order: readonly { box: Rect; town: number }[]): boolean {
    const tried: Rect[] = [];
    for (const { box, town } of order) {
      if (tried.length >= 160) break;
      // Places far enough apart to differ: one that failed fails its neighbours the same way.
      if (tried.some((r) => Math.hypot(r.x - box.x, r.y - box.y) < 64)) continue;
      tried.push(box);
      const t = towns[town];
      if (t === undefined) continue;
      // Its gate on a side, the side facing its town's square first, somewhere along it.
      const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
      const [dx, dy] = [t.square.x + t.square.w / 2 - cx, t.square.y + t.square.h / 2 - cy];
      const slide = (hash(box.x, box.y, 71) - 0.5) * 0.6;
      const sides = (
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const
      ).toSorted((a, b) => (b[0] * dx) / box.w + (b[1] * dy) / box.h - ((a[0] * dx) / box.w + (a[1] * dy) / box.h));
      let found: { out: XY; gate: XY; lane: NonNullable<ReturnType<typeof laneTo>> } | null = null;
      for (const out of sides) {
        const gate: XY =
          out[0] !== 0
            ? [out[0] > 0 ? box.x + box.w + GATE_BACK : box.x - GATE_BACK, Math.round(cy + slide * (box.h - 12))]
            : [Math.round(cx + slide * (box.w - 12)), out[1] > 0 ? box.y + box.h + GATE_BACK : box.y - GATE_BACK];
        const lane = laneTo(box, gate, out);
        if (lane !== null) {
          found = { out, gate, lane };
          break;
        }
      }
      if (found === null) continue;
      const { out, gate, lane } = found;
      const edge: Edge = { a: lane.join.node, b: nodes.length, kind: "lane", pieces: lane.pieces };
      // The lane's verge, which the outline keeps off.
      const verge = new Set<number>();
      const r = WIDTH.lane / 2 + 1.5;
      for (let d = 0, l = edgeLength(edge); d <= l; d += 0.5) {
        const p = along(edge, d);
        for (let ty = Math.floor(p.y - r); ty <= p.y + r; ty++)
          for (let tx = Math.floor(p.x - r); tx <= p.x + r; tx++)
            if (Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) < r) verge.add(ty * N + tx);
      }
      const inward: XY = [-out[0], -out[1]];
      const tiles = outlineOf(town, box, inward, gate, verge);
      if (tiles === null) continue;
      const mine = new Set(tiles);
      // Land enough that the land shapes it, and no box: under `FILL` of its bounds, as every site the world opened with.
      const [mx0, my0, mx1, my1] = tiles.reduce(
        ([a, b, c2, d], u) => [
          Math.min(a, u % N),
          Math.min(b, Math.floor(u / N)),
          Math.max(c2, u % N),
          Math.max(d, Math.floor(u / N)),
        ],
        [N, N, 0, 0],
      );
      if (tiles.length < ROOMY * box.w * box.h || tiles.length > FILL * (mx1 - mx0 + 1) * (my1 - my0 + 1)) continue;
      // Judged on the ground with its lane painted.
      const painted = ground.slice();
      paintWays(painted, N, [...edges, edge], [...nodes, gate], [edges.length]);
      if (!smooth(mine, painted) || longestRun(N, mine) > STRAIGHTEST) continue;
      // Taken: the lane, the node at its gate, the site.
      const id = sites.length;
      nodes.push(gate);
      edges.push(edge);
      ground.set(painted);
      markWay(edge);
      sampleWay(edge);
      for (let k = joins.length - 1; k >= 0; k--) if (joins[k]?.node === lane.join.node) joins.splice(k, 1);
      let [x0, y0, x1, y1] = [N, N, -1, -1];
      for (const t2 of mine) {
        owner[t2] = id + 1;
        const [x, y] = [t2 % N, Math.floor(t2 / N)];
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
      const bounds = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
      const site: Site = {
        id,
        name: siteName(bounds, id, towns[town]?.name ?? "", { N, kindAt }, hash, used),
        town,
        kind: "home",
        ...bounds,
        gate: { x: gate[0], y: gate[1] },
        yard: { ...box },
        faces: FACES[`${out[0]},${out[1]}`] ?? "n",
        node: nodes.length - 1,
      };
      sites.push(site);
      added.push(site);
      // Level across it: the texels whose middles lie on it. A great estate's yard box and 4 tiles round it alone, eased
      // back into the land over `EASE` tiles past them, so its wide land keeps its slopes. The distance is the box's
      // through a warp of the land's own noise (`WARP` tiles at most), so the levelled pad is rounded and broken, never a
      // square seen from close in; the box itself is always level.
      const warped = (t: number): number => {
        const [x, y] = [t % N, Math.floor(t / N)];
        if (fromRect(box, x, y) === 0) return 0;
        const [wx, wy] = [(noise(x / 48, y / 48, 93) - 0.5) * 2 * WARP, (noise(x / 48, y / 48, 94) - 0.5) * 2 * WARP];
        return fromRect(box, x + wx, y + wy);
      };
      const off = (t: number): number => (anywhere ? warped(t) : 0);
      const level: number[] = [];
      for (let j = y0 >> 2; j <= y1 >> 2; j++)
        for (let i = x0 >> 2; i <= x1 >> 2; i++) {
          const t = (j * HEIGHT_STEP + 2) * N + i * HEIGHT_STEP + 2;
          if (mine.has(t) && off(t) <= 4) level.push(j * Q + i);
        }
      const mean = Math.round(level.reduce((n, k) => n + (height[k] ?? 0), 0) / Math.max(1, level.length));
      for (const k of level) height[k] = mean;
      if (anywhere)
        for (let j = y0 >> 2; j <= y1 >> 2; j++)
          for (let i = x0 >> 2; i <= x1 >> 2; i++) {
            const t = (j * HEIGHT_STEP + 2) * N + i * HEIGHT_STEP + 2;
            const d = off(t);
            if (!mine.has(t) || d <= 4 || d >= 4 + EASE) continue;
            const k = j * Q + i;
            // Smoothly, so no crease marks where the easing begins or ends.
            const u = (d - 4) / EASE;
            const f = u * u * (3 - 2 * u);
            height[k] = Math.round(mean + ((height[k] ?? mean) - mean) * f);
          }
      // What the next estate keeps off.
      markNearSites(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
      const f = farFrom[town];
      if (f !== undefined) {
        for (const t2 of mine) f.mask[(Math.floor(t2 / N) >> 2) * Q + ((t2 % N) >> 2)] = 1;
        f.dist = distanceTo(f.mask, Q);
      }
      spaced.push(box);
      sums = boxSum();
      laneCost = cellCost();
      return true;
    }
    return false;
  }

  // Near each town first, the capital first and twice; then the most open land, till the country has its estates.
  const nearOf = (town: (typeof towns)[number]): number => (town.kind === "capital" ? NEAR_CAPITAL : NEAR);
  for (const t of towns)
    for (let k = 0; k < (t.kind === "capital" ? 2 * perTown : perTown); k++) {
      const [sx, sy] = [t.square.x + t.square.w / 2, t.square.y + t.square.h / 2];
      const dist = (b: Rect): number => Math.hypot(b.x + b.w / 2 - sx, b.y + b.h / 2 - sy);
      const order = candidates()
        .filter((p) => p.town === t.id && dist(p.box) <= nearOf(t))
        .toSorted((a, b) => dist(a.box) - dist(b.box));
      if (!place(order)) warnings.push(`no estate near ${t.name}`);
    }
  while (had.length + added.length < total) {
    const leads = joins.flatMap((j) => {
      const n = nodes[j.node];
      return n === undefined ? [] : [n];
    });
    // Of the places by a crossroads, the more open half, the nearest the capital's square first (within the ride).
    const [kx, ky] = [capital.square.x + capital.square.w / 2, capital.square.y + capital.square.h / 2];
    const byJoin = candidates().filter(({ box }) => leads.some(([x, y]) => fromRect(box, x, y) < 700));
    const median = byJoin.map((p) => p.open).toSorted((a, b) => a - b)[Math.floor(byJoin.length / 2)] ?? 0;
    const far = (b: Rect): number => Math.hypot(b.x + b.w / 2 - kx, b.y + b.h / 2 - ky);
    const order = byJoin.filter((p) => p.open >= median).toSorted((a, b) => far(a.box) - far(b.box));
    const elsewhere = (): boolean => anywhere && place(candidates().toSorted((a, b) => b.open - a.open));
    if (!place(order) && !elsewhere()) {
      warnings.push(`room for ${added.length} estates, not ${total - had.length}`);
      break;
    }
  }
  return { file: { ...c.file, nodes, edges, sites }, added, warnings };
}
