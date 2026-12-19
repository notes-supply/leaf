// The country, as `tools/make.ts` made it once: data/world.json (the graph, towns and sites), ground.png, height.png and
// sites.png (a byte a tile: 0 on no site, else the site's place in `sites` plus 1; a site's box is its outline's).
// Units are tiles; x grows east, y grows south.

export const SIZE = 4096;
/** The tightest arc a trap takes at road pace. */
export const MIN_RADIUS = 13;
/**
 * Tiles of road painted across each kind of way (`tools/make.ts`), in every column it crosses (every row where it runs
 * nearer north and south). A square's way, from where a road meets the square to the town's node, paints nothing.
 */
export const WIDTH = { road: 4, lane: 2, spur: 2, square: 0 } as const;
export const ROAD_HALF = { road: WIDTH.road / 2, lane: WIDTH.lane / 2, spur: 0.75, square: 0 } as const;
/**
 * height.png (grey, 0 low to 255 high) has one texel for this many tiles a side. Water is flat: under the sea, its bay
 * and shallows it holds the sea's level (26), under a river its surface's; how deep the water is, the ground byte says.
 */
export const HEIGHT_STEP = 4;

export const GROUNDS = [
  "grass",
  "trees",
  "clay",
  "stone",
  "water",
  "road",
  "sand",
  "shallows",
  "marsh",
  "rock",
  "face",
  "field",
  "green",
  "lying",
] as const;
export type Ground = (typeof GROUNDS)[number];
export const TOWN_KINDS = ["capital", "crossing", "harbour", "wood-edge", "hills", "open"] as const;
export type TownKind = (typeof TOWN_KINDS)[number];
export type EdgeKind = keyof typeof WIDTH;
/** What lies between a town's closes, and a harbour's quay: drawn by the page, never built on. */
export const FEATURE_KINDS = ["green", "pond", "copse", "field", "quay"] as const;
export type FeatureKind = (typeof FEATURE_KINDS)[number];

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Point {
  readonly x: number;
  readonly y: number;
}
/** A straight run, or an arc about (cx, cy) from angle a0 to a1 (radians; a1 < a0 turns the other way). */
export type Piece =
  | { readonly line: readonly [number, number, number, number] }
  | { readonly arc: readonly [number, number, number, number, number] };
/** A stretch of road, lane or spur from node `a` to node `b`, its pieces in that order. */
export interface Edge {
  readonly a: number;
  readonly b: number;
  readonly kind: EdgeKind;
  readonly pieces: readonly Piece[];
}
export const CAPITAL_NAME = "Guild City";

export interface District {
  readonly lots: readonly number[];
  readonly paths: readonly number[];
  readonly beds: readonly number[];
}

export interface Town {
  readonly district?: District;
  readonly id: number;
  readonly name: string;
  readonly kind: TownKind;
  readonly square: Rect;
  /** The node at the square's middle, where the town's roads meet. */
  readonly node: number;
}
export interface Feature extends Rect {
  readonly kind: FeatureKind;
}
export interface Site extends Rect {
  readonly id: number;
  readonly name: string;
  readonly town: number;
  /** Outpost sites are marked and not offered yet. */
  readonly kind: "home" | "outpost";
  /** Where its lane meets its outline. */
  readonly gate: Point;
  /** The side of the site its gate is on, the way its lane comes in. */
  readonly faces: "n" | "s" | "w" | "e";
  /** Where its yard stands, by the gate: the box its stamp fits whole with 4 tiles clear, inside its outline. */
  readonly yard: Rect;
  /** The gate's node. */
  readonly node: number;
}
/**
 * The yard box an estate holds (`tools/estates.ts`): the guild land's every plot with 4 tiles clear all round, the most
 * any yard made before the world can need, for such a yard holds only guild plots (`stampSize`, `packages/country`, where
 * a test pins the two together). A home site whose yard box holds it holds every such yard.
 */
export const ESTATE_YARD = { w: 152, h: 116 } as const;
/**
 * A grown region's great estates (13-12, the lead): how many each region adds, and their land for their yard box's area
 * (an `ESTATE_YARD` box, 17,632 tiles, five times over), room for a yard several times today's largest; kept as far
 * from the region's edge as its other sites (`border`), on ground that rises across its yard box at most `level` height
 * steps, so levelling it makes no cliff steeper than a farmstead's.
 */
export const GREAT = { count: 2, land: 5, border: 56, level: 24 } as const;
/** What stands in a town, and the picture each kind has (`apps/works` checks its pictures fit). */
export const STAND_KINDS = [
  "hall",
  "house",
  "shed",
  "lamp",
  "crates",
  "well",
  "sign",
  "board",
  "redwood",
  "stall",
  "cart",
  "bench",
  "trough",
  "workplace",
  "pavilion",
  "stock",
  "grove",
] as const;
export type StandKind = (typeof STAND_KINDS)[number];
/** Each kind's foot on the ground, in tiles, and how many tiles its picture rises north of its foot. */
export const STAND: Readonly<Record<StandKind, { readonly w: number; readonly h: number; readonly reach: number }>> = {
  hall: { w: 4, h: 2, reach: 4 },
  house: { w: 3, h: 2, reach: 1 },
  shed: { w: 2, h: 1, reach: 1 },
  lamp: { w: 1, h: 1, reach: 1 },
  crates: { w: 2, h: 1, reach: 1 },
  well: { w: 2, h: 1, reach: 1 },
  sign: { w: 2, h: 1, reach: 1 },
  board: { w: 2, h: 1, reach: 1 },
  redwood: { w: 6, h: 2, reach: 10 },
  stall: { w: 2, h: 1, reach: 2 },
  cart: { w: 2, h: 1, reach: 1 },
  bench: { w: 2, h: 1, reach: 0 },
  trough: { w: 2, h: 1, reach: 0 },
  workplace: { w: 7, h: 2, reach: 5 },
  pavilion: { w: 4, h: 1, reach: 3 },
  stock: { w: 3, h: 2, reach: 1 },
  grove: { w: 5, h: 1, reach: 5 },
};
/** A thing standing in a town: its kind and foot (`STAND`), and which of its kind's pictures. */
export interface Stand extends Rect {
  readonly kind: StandKind;
  readonly look: number;
}
export interface World {
  readonly freight?: World;
  readonly size: number;
  readonly nodes: readonly Point[];
  readonly edges: readonly Edge[];
  readonly towns: readonly Town[];
  readonly sites: readonly Site[];
  readonly features: readonly Feature[];
  readonly stands: readonly Stand[];
}

/** The file as written (`tools/make.ts`): nodes as [x, y] pairs, the rest as the types above. */
export interface WorldFile {
  readonly size: number;
  readonly nodes: readonly (readonly [number, number])[];
  readonly edges: readonly Edge[];
  readonly towns: readonly Town[];
  readonly sites: readonly Site[];
  readonly features: readonly Feature[];
  readonly stands: readonly Stand[];
}

/** The world from world.json's text. */
export function readWorld(text: string): World {
  const file: WorldFile = JSON.parse(text);
  if (file.size !== SIZE) throw new Error(`a world ${file.size} tiles a side, not ${SIZE}`);
  return { ...file, nodes: file.nodes.map(([x, y]) => ({ x, y })) };
}

export function pieceLength(p: Piece): number {
  if ("line" in p) return Math.hypot(p.line[2] - p.line[0], p.line[3] - p.line[1]);
  return p.arc[2] * Math.abs(p.arc[4] - p.arc[3]);
}

export const edgeLength = (e: Edge): number => e.pieces.reduce((n, p) => n + pieceLength(p), 0);

/** Where a piece is `s` tiles along, and the way it heads there (radians). */
function onPiece(p: Piece, s: number): Point & { readonly heading: number } {
  if ("line" in p) {
    const [x0, y0, x1, y1] = p.line;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    return { x: x0 + ((x1 - x0) * s) / len, y: y0 + ((y1 - y0) * s) / len, heading: Math.atan2(y1 - y0, x1 - x0) };
  }
  const [cx, cy, r, a0, a1] = p.arc;
  const turn = Math.sign(a1 - a0);
  const a = a0 + (turn * s) / r;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), heading: a + (turn * Math.PI) / 2 };
}

/** Where an edge is `s` tiles from its node `a` (held to the edge), and the way it heads there. */
export function along(e: Edge, s: number): Point & { readonly heading: number } {
  let left = Math.max(0, s);
  for (const p of e.pieces) {
    const len = pieceLength(p);
    if (left <= len) return onPiece(p, left);
    left -= len;
  }
  const last = e.pieces.at(-1);
  if (last === undefined) throw new Error("an edge with no pieces");
  return onPiece(last, pieceLength(last));
}

/** Tiles a second in a trap on each kind of way (today's PACES.trap: 72 on roads, 28 on lanes; across a square, 20). */
export const PACE: Readonly<Record<EdgeKind, number>> = { road: 72, lane: 28, spur: 28, square: 20 };

/** The edges at each node, by index. */
function edgesAt(w: World): number[][] {
  const at: number[][] = w.nodes.map(() => []);
  w.edges.forEach((e, i) => {
    at[e.a]?.push(i);
    at[e.b]?.push(i);
  });
  return at;
}

/** Remove the soonest of the reached nodes, keeping the lower node number first on a tie. */
function soonest(seconds: Float64Array, pending: number[]): number {
  let [n, best, place] = [-1, Infinity, -1];
  for (let k = 0; k < pending.length; k++) {
    const node = pending[k] ?? -1;
    const t = seconds[node] ?? Infinity;
    if (t < best || (t === best && node < n)) [n, best, place] = [node, t, k];
  }
  const last = pending.pop();
  if (last !== undefined && place < pending.length) pending[place] = last;
  return n;
}

/** The least time in a trap from node `from` to every node (seconds, Infinity where none), and the edge each is reached by (-1 for none). */
export function reach(w: World, from: number): { readonly seconds: Float64Array; readonly via: Int32Array } {
  return search(w, from, edgesAt(w));
}

function search(
  w: World,
  from: number,
  at: number[][],
  times?: number[],
  done?: (node: number, via: Int32Array) => boolean,
) {
  const seconds = new Float64Array(w.nodes.length).fill(Infinity);
  const via = new Int32Array(w.nodes.length).fill(-1);
  const pending: number[] = [];
  seconds[from] = 0;
  for (let n = from; n >= 0; n = soonest(seconds, pending)) {
    if (done?.(n, via)) break;
    const here = seconds[n] ?? 0;
    for (const i of at[n] ?? []) {
      const e = w.edges[i];
      if (e === undefined) continue;
      const m = e.a === n ? e.b : e.a;
      const t = here + (times?.[i] ?? edgeLength(e) / PACE[e.kind]);
      if (t < (seconds[m] ?? 0)) {
        if (seconds[m] === Infinity) pending.push(m);
        [seconds[m], via[m]] = [t, i];
      }
    }
  }
  return { seconds, via };
}

export function signposts(w: World, towns: readonly Town[]) {
  const at = edgesAt(w);
  const times = w.edges.map((e) => edgeLength(e) / PACE[e.kind]);
  const paths = towns.map((town) => ({ ...search(w, town.node, at, times), town }));
  const gates = new Map(w.sites.map((s) => [s.node, s]));
  const signs = new Map<number, Map<number, Town | Site>>();
  for (const [id, roads] of at.entries()) {
    if (roads.length < 3 || gates.has(id)) continue;
    const names = new Map<number, Town | Site>();
    for (const t of paths.toSorted((a, b) => (a.seconds[id] ?? Infinity) - (b.seconds[id] ?? Infinity))) {
      const by = t.via[id] ?? -1;
      if (by >= 0 && !names.has(by)) names.set(by, t.town);
    }
    if (names.size < roads.length)
      search(w, id, at, times, (node, via) => {
        const home = gates.get(node);
        if (!home) return false;
        while (node !== id) {
          const by = via[node] ?? -1;
          const edge = w.edges[by];
          if (!edge) break;
          node = edge.a === node ? edge.b : edge.a;
          if (node === id && !names.has(by)) names.set(by, home);
        }
        return names.size === roads.length;
      });
    if (names.size >= 2) signs.set(id, names);
  }
  return signs;
}

/** The quickest way from node `from` to node `to`, as edge indices in order; null where there is none. */
export function route(w: World, from: number, to: number): number[] | null {
  return wayVia(w, reach(w, from).via, from, to);
}

/**
 * The map draws carts from many gates along the same roads. Measure each
 * edge once and keep one search per gate, with exactly `route`'s tie order.
 */
export function cartRoads(w: World): (from: number, to: number) => number[] | null {
  const at = edgesAt(w);
  const times = w.edges.map((e) => edgeLength(e) / PACE[e.kind]);
  const gates = new Map<number, Int32Array>();
  return (from, to) => {
    let via = gates.get(from);
    if (!via) {
      via = search(w, from, at, times).via;
      gates.set(from, via);
    }
    return wayVia(w, via, from, to);
  };
}

/** The way to node `to` back along the edges each node is reached by (`reach`'s `via`) from node `from`; null where none reaches it. */
function wayVia(w: World, via: Int32Array, from: number, to: number): number[] | null {
  const out: number[] = [];
  for (let n = to; n !== from;) {
    const e = w.edges[via[n] ?? -1];
    if (e === undefined) return null;
    out.push(via[n] ?? -1);
    n = e.a === n ? e.b : e.a;
  }
  return out.toReversed();
}

/**
 * How far a cart goes from node `from` (a site's gate) to each town's square, by the town's place: the road's length
 * along the quickest way (`route`), in tiles; null where no way joins them. One search for every town.
 */
export function townWays(w: World, from: number): (number | null)[] {
  const length = roadLengths(w, from);
  return w.towns.map((t) => length(t.node));
}

/** Road tiles to any number of destinations from one search, along the same quickest way as `route`. */
export function roadLengths(w: World, from: number): (to: number) => number | null {
  if (w.freight) return roadLengths(w.freight, from);
  const { via } = reach(w, from);
  const known = new Map<number, number>();
  return (to) => {
    const kept = known.get(to);
    if (kept !== undefined) return kept;
    const way = wayVia(w, via, from, to);
    if (way === null) return null;
    let length = 0;
    for (const e of way) {
      const edge = w.edges[e];
      if (edge !== undefined) length += edgeLength(edge);
    }
    known.set(to, length);
    return length;
  };
}

/** The site at a tile, if any. */
export const siteAt = (w: World, x: number, y: number): Site | undefined =>
  w.sites.find((s) => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);

/**
 * A byte of ground.png (one a tile, row by row from the north-west): its ground in the low four bits, four
 * bits of detail above. grass: cover (meadow, heath, high) and wetness 0 to 3 two bits up; trees: wood
 * (broad, pine, wet, old) and wetness; water and shallows: depth 0 to 7, and 8 in a river; road: what it was
 * laid over (`ROAD_UNDER`; a harbour's quay is timber, there being no timber ground, laid as a bridge over
 * shallows); field: 1 when its rows run north to south, and its crop (0 to 3) one bit up; lying: what lies there,
 * by its place in the Works' list of things that lie in the ground (`art/lying.ts`); the rest: 0.
 */
export const groundOf = (byte: number): { readonly ground: Ground; readonly detail: number } => ({
  ground: GROUNDS[byte & 15] ?? "grass",
  detail: byte >> 4,
});

/**
 * What a road tile was laid over, by its detail: the byte of that ground, so that a page drawing a way from its
 * centre line draws that ground beside it. 0, none: a road drawn as its tile (a house's path to its door); 1 and 2,
 * a bridge over a river and over shallows; then grass by its cover, trees by their wood, stone, sand, clay, a field
 * and marsh.
 */
export const ROAD_UNDER: readonly (number | null)[] = [
  null,
  4 | (8 << 4),
  7,
  ...[0, 1, 2, 3].map((cover) => cover << 4),
  ...[0, 1, 2, 3].map((wood) => 1 | (wood << 4)),
  3,
  6,
  2,
  11,
  8,
];

const underAt = (b: number): number => ROAD_UNDER.indexOf(b);
/** A road tile's detail for the ground byte it is laid over (`ROAD_UNDER`): the nearest the table has. */
export function roadOver(byte: number): number {
  const { ground, detail } = groundOf(byte);
  if (ground === "water") return 1;
  if (ground === "shallows") return 2;
  if (ground === "grass") return underAt((detail & 3) << 4);
  if (ground === "trees") return underAt(1 | ((detail & 3) << 4));
  if (ground === "rock" || ground === "face" || ground === "stone") return underAt(3);
  if (ground === "sand" || ground === "clay" || ground === "field" || ground === "marsh")
    return underAt(GROUNDS.indexOf(ground));
  return underAt(0);
}

/** Whether a road tile's detail says it is a bridge. */
export const bridged = (detail: number): boolean => detail === 1 || detail === 2;
