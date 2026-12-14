// The world grown a region at a time: the next square of the lattice beside the regions made, nearest Guild Town first,
// made by the land maker (`makeLand`) and joined to the regions beside it at its edges. Their heights along an edge
// are its own there; their rivers that leave over it carry on in it; and from each, a road is laid over that region's
// open land, from a crossing of its ways to the edge, where the new region's own road from its town meets it.
//
// The regions made before are never changed: the road laid over a made region's land is the new region's (the last of
// its edges), drawn from its centre line as every way is, over that land's ground as it is. It is laid only over open
// ground (grass, clay, sand, stone, what lies in the ground), clear of every site, feature, stand, square and way.
import { fit, Heap, simplify } from "./lay.ts";
import { cut, inlandOf, type Link, type Made, type MadeEdge, makeLand, noiseOf, type RegionPlan } from "./make.ts";
import {
  cellsOf,
  endOf,
  type Grown,
  joinRegions,
  readRegion,
  REGION,
  type RegionFile,
  type Side,
  SIDES,
  type XY,
} from "./regions.ts";
import {
  along,
  edgeLength,
  GROUNDS,
  HEIGHT_STEP,
  MIN_RADIUS,
  type Piece,
  pieceLength,
  type TownKind,
} from "./world.ts";

/** A region made: its file, and its pictures a byte a tile (ground and sites) or a texel (heights). */
export interface RegionData {
  readonly file: RegionFile;
  readonly ground: Uint8Array;
  readonly sites: Uint8Array;
  readonly height: Uint8Array;
}

const key = ([i, j]: XY): string => `${i},${j}`;
const STEP: Readonly<Record<Side, XY>> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };

/** The share of a square of the lattice that is land, by the coast's line on a grid of 64 tiles. */
function landShare(inland: (x: number, y: number) => number, [i, j]: XY): number {
  let land = 0;
  for (let y = 32; y < REGION; y += 64)
    for (let x = 32; x < REGION; x += 64) if (inland(i * REGION + x, j * REGION + y) >= 0) land++;
  return land / (REGION / 64) ** 2;
}

/**
 * The squares the world may grow into next, in the order it tries them: beside a made region (sharing an edge), a
 * quarter land or more (the sea beyond the coast is never made), nearest Guild Town's square first, then north first,
 * then west first.
 */
export function placesNext(seed: number, world: Grown): XY[] {
  const held = new Set(world.regions.flatMap(cellsOf).map(key));
  const inland = inlandOf(seed);
  const capital = world.towns[0]?.square;
  if (capital === undefined) throw new Error("a world with no Guild Town");
  const [cx, cy] = [capital.x + capital.w / 2, capital.y + capital.h / 2];
  const seen = new Map<string, XY>();
  for (const [i, j] of world.regions.flatMap(cellsOf))
    for (const side of SIDES) {
      const c: XY = [i + STEP[side][0], j + STEP[side][1]];
      if (!held.has(key(c)) && !seen.has(key(c)) && landShare(inland, c) >= 0.25) seen.set(key(c), c);
    }
  const far = ([i, j]: XY): number => Math.hypot((i + 0.5) * REGION - cx, (j + 0.5) * REGION - cy);
  return [...seen.values()].toSorted((a, b) => far(a) - far(b) || a[1] - b[1] || a[0] - b[0]);
}

/** A region grown: its data, what the land maker said of it, and the squares passed over before it (and why). */
export interface GrownRegion extends RegionData {
  readonly made: Made;
  readonly passed: readonly string[];
}

/**
 * The next region of the world whose regions so far are `made` (the first first): made on the first square in
 * `placesNext` order that a road can be laid to from a region beside it and that has room for a town. The same regions
 * and the same need for outposts always grow the same next one.
 */
export function growNext(
  seed: number,
  made: readonly RegionData[],
  pace?: () => void,
  gates: readonly TownKind[] = [],
): GrownRegion {
  const world = joinRegions(made.map((m) => m.file));
  const passed: string[] = [];
  for (const cell of placesNext(seed, world)) {
    const grown = planFor(seed, cell, made, world);
    if (typeof grown === "string") {
      passed.push(`${key(cell)}: ${grown}`);
      continue;
    }
    let got: Made;
    try {
      const outpostTowns = sendOutposts(world, cell, gates);
      got = makeLand({ seed, grown: { ...grown, outpostTowns }, ...(pace === undefined ? {} : { pace }) });
    } catch (e) {
      passed.push(`${key(cell)}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    return { file: readRegion(got.text), ground: got.ground, sites: got.sites, height: got.height, made: got, passed };
  }
  throw new Error(`nowhere to grow: ${passed.join("; ")}`);
}

/**
 * The nearest town of each kind running short sends outposts to the new region. Even the capital can send them,
 * without a second capital or a harbour with no sea. Share 16 gates round the short kinds, at least 2 apiece even
 * when all 6 run out together. The local town keeps the 4 it would have made for itself.
 */
function sendOutposts(world: Grown, [i, j]: XY, gates: readonly TownKind[]): number[] {
  if (!gates.length) return [];
  const towns = gates.map((kind) => {
    let best = Infinity;
    let town: number | undefined;
    for (const { id, kind: here, square } of world.towns) {
      if (here !== kind) continue;
      const d = Math.hypot(square.x + square.w / 2 - (i + 0.5) * REGION, square.y + square.h / 2 - (j + 0.5) * REGION);
      if (d < best) [town, best] = [id, d];
    }
    if (town === undefined) throw new Error(`no ${kind} town to send outposts`);
    return town;
  });
  return Array.from({ length: 16 }, (_, k) => towns[k % towns.length] ?? 0);
}

/**
 * What the regions made beside a square fix at its edges: for each side with one made across it, that region's
 * heights along it (its row or column of texels beside it, 0 to 1); and which sides have none.
 */
export function edgesBeside(
  cell: XY,
  made: readonly RegionData[],
): { readonly sides: Partial<Record<Side, Float32Array>>; readonly open: Record<Side, boolean> } {
  const [ax, ay] = [cell[0] * REGION, cell[1] * REGION];
  const q = REGION / HEIGHT_STEP;
  const sides: Partial<Record<Side, Float32Array>> = {};
  const open = { n: true, s: true, w: true, e: true };
  for (const side of SIDES) {
    const r = holding(made, [cell[0] + STEP[side][0], cell[1] + STEP[side][1]]);
    if (r === undefined) continue;
    open[side] = false;
    const rq = r.file.size / HEIGHT_STEP;
    const [ox, oy] = [(ax - r.file.at[0]) / HEIGHT_STEP, (ay - r.file.at[1]) / HEIGHT_STEP];
    sides[side] = Float32Array.from({ length: q }, (_, k) => {
      const [i, j] =
        side === "n" ? [ox + k, rq - 1] : side === "s" ? [ox + k, 0] : side === "w" ? [rq - 1, oy + k] : [0, oy + k];
      return (r.height[j * rq + i] ?? 0) / 255;
    });
  }
  return { sides, open };
}

/** A made region as its edges read it: where it lies, and its heights a texel every `HEIGHT_STEP` tiles. */
export interface MadeSquare {
  readonly file: Pick<RegionFile, "cell" | "size" | "at">;
  readonly height: ArrayLike<number>;
}

/**
 * The made world's edges facing land not yet made (`wildLand`): each side of each made square with no region across
 * it, and the made region's heights along it.
 */
export function madeEdges(made: readonly MadeSquare[]): MadeEdge[] {
  const held = new Set(made.flatMap((m) => cellsOf(m.file).map(key)));
  const q = REGION / HEIGHT_STEP;
  return made.flatMap((r) =>
    cellsOf(r.file).flatMap((c) =>
      SIDES.flatMap((side): MadeEdge[] => {
        if (held.has(key([c[0] + STEP[side][0], c[1] + STEP[side][1]]))) return [];
        const [x0, y0] = [c[0] * REGION, c[1] * REGION];
        const rq = r.file.size / HEIGHT_STEP;
        const [ox, oy] = [(x0 - r.file.at[0]) / HEIGHT_STEP, (y0 - r.file.at[1]) / HEIGHT_STEP];
        const heights = Float32Array.from({ length: q }, (_, k) => {
          const [i, j] =
            side === "n"
              ? [ox + k, oy]
              : side === "s"
                ? [ox + k, oy + q - 1]
                : side === "w"
                  ? [ox, oy + k]
                  : [ox + q - 1, oy + k];
          return (r.height[j * rq + i] ?? 0) / 255;
        });
        const from: XY = side === "s" ? [x0, y0 + REGION] : side === "e" ? [x0 + REGION, y0] : [x0, y0];
        const to: XY = side === "n" || side === "s" ? [from[0] + REGION, from[1]] : [from[0], from[1] + REGION];
        return [{ from, to, heights, out: side === "n" || side === "w" ? -1 : 1 }];
      }),
    ),
  );
}

/** A made region's port as a road in: its node, and the heading its road comes through it on, out of that region. */
function portLink(r: RegionData, port: { readonly node: number }): Omit<Link, "at"> {
  const e = r.file.edges.find((w) => w.a === port.node || w.b === port.node);
  if (e === undefined) return { node: port.node, stretches: [] };
  const end = e.b === port.node ? along(e, edgeLength(e)).heading : along(e, 0).heading + Math.PI;
  return { node: port.node, stretches: [], heading: Math.atan2(Math.sin(end), Math.cos(end)) };
}

/** The region holding a square of the lattice, if one is made. */
const holding = (made: readonly RegionData[], c: XY): RegionData | undefined =>
  made.find((m) => cellsOf(m.file).some((k) => k[0] === c[0] && k[1] === c[1]));

/**
 * What a square is made with, from the regions made beside it; or why it cannot be made yet. Its road in from a grown
 * region begins at that region's port on their edge; from the first region (which has none), it is laid over its land.
 */
function planFor(seed: number, cell: XY, made: readonly RegionData[], world: Grown): RegionPlan | string {
  const inland = inlandOf(seed);
  const [ax, ay] = [cell[0] * REGION, cell[1] * REGION];
  const { sides, open } = edgesBeside(cell, made);
  const links: Link[] = [];
  const why: string[] = [];
  for (const side of SIDES) {
    const r = holding(made, [cell[0] + STEP[side][0], cell[1] + STEP[side][1]]);
    if (r === undefined) continue;
    const span = (p: { readonly x: number; readonly y: number }): boolean =>
      side === "n" || side === "s"
        ? p.y === (side === "n" ? ay : ay + REGION) && p.x > ax && p.x < ax + REGION
        : p.x === (side === "w" ? ax : ax + REGION) && p.y > ay && p.y < ay + REGION;
    const port = r.file.ports.find(span);
    const link =
      port === undefined
        ? linkOver(seed, r, world, side, cell)
        : { ...portLink(r, port), at: [port.x, port.y] as const };
    if (typeof link === "string") why.push(`${side}: ${link}`);
    else links.push(link);
  }
  if (links.length === 0) return `no road in (${why.join(", ")})`;
  const last = made.at(-1);
  if (last === undefined) throw new Error("no regions made");
  // Rivers the regions beside it send over its edges.
  const onEdge = (x: number, y: number): boolean =>
    ((y === ay || y === ay + REGION) && x >= ax && x <= ax + REGION) ||
    ((x === ax || x === ax + REGION) && y >= ay && y <= ay + REGION);
  return {
    region: made.length,
    cell,
    sides,
    open,
    links,
    ports: SIDES.filter(
      (side) => open[side] && landShare(inland, [cell[0] + STEP[side][0], cell[1] + STEP[side][1]]) >= 0.25,
    ),
    inflows: made.flatMap((m) => m.file.outflows.filter((f) => onEdge(f.x, f.y))),
    from: endOf(last.file),
    towns: world.towns.map((t): XY => [t.square.x + t.square.w / 2, t.square.y + t.square.h / 2]),
    names: new Set([...world.towns.map((t) => t.name), ...world.sites.map((s) => s.name)]),
  };
}

// ---- A road over a made region's land to its edge with a new square.
/** Tiles of a cell of the grid a road over another region's land is found on. */
const CELL = 8;
/** How far into that region (tiles), and how far past the new square's edge along it, a road is looked for. */
const DEPTH = 1400;
const ASIDE = 256;
/** How far from the new square's corners it comes to the edge; how far it runs square on to the edge, and out of its crossing. */
const CORNER = 240;
const LEAD = 80;
const OUT = 100;
/**
 * The least room it keeps from a site's land or yard, a feature, stand or square (less near its crossing, where lanes
 * run to gates); from ground no road is laid on; and from any way but at its crossing.
 */
const ROOM = 10;
const ROOM_AT_CROSSING = 3;
const ROUGH_ROOM = 5;
const WAY_ROOM = 8;
const NEAR_CROSSING = 48;
/** The least angle between it and a way it leaves a crossing beside. */
const APART = (50 * Math.PI) / 180;
/** The tightest and widest arc it is laid with: the tightest a trap takes at a road's pace, and wide enough to keep near its line. */
const RADII: XY = [MIN_RADIUS, 80];
const OPEN = new Set(
  GROUNDS.flatMap((g, k) =>
    g === "grass" || g === "clay" || g === "sand" || g === "stone" || g === "lying" || g === "field" || g === "road"
      ? [k]
      : [],
  ),
);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const far = (p: XY, q: XY, d: number): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) > d;
/** About how far apart the nodes along a road laid over another region's land are, where a later one may join it. */
const STRETCH = 200;

/**
 * A road's pieces cut into stretches about `STRETCH` long, each cut in the middle of a straight run at least 24 tiles
 * long, so a node there has the road running straight through it and room either side for a way to join it square on.
 */
function stretchesOf(pieces: readonly Piece[]): Piece[][] {
  const cuts: number[] = [];
  let [at, since] = [0, 0];
  for (const p of pieces) {
    const len = pieceLength(p);
    if ("line" in p && len >= 24 && since + len / 2 >= STRETCH) {
      cuts.push(at + len / 2);
      since = len / 2;
    } else since += len;
    at += len;
  }
  const ends = [0, ...cuts, at];
  const stretches = ends.slice(1).map((s1, k) => cut(pieces, ends[k] ?? 0, s1));
  // Its very end where it was laid to, exactly (on a whole tile of the edge), not where cutting puts it to a hair.
  const [whole, lastStretch] = [pieces.at(-1), stretches.at(-1)];
  const tail = lastStretch?.at(-1);
  if (whole !== undefined && "line" in whole && lastStretch !== undefined && tail !== undefined && "line" in tail)
    lastStretch[lastStretch.length - 1] = { line: [tail.line[0], tail.line[1], whole.line[2], whole.line[3]] };
  return stretches;
}

/**
 * A road over made region `r`'s land, from a crossing of its ways to its edge with the new square (`side` of the
 * square): the cheapest way over its open land to a crossing with room for another way (no site's gate, no town's node,
 * at most three ways there, leaving between two of them at 50° or more from each), the last `LEAD` tiles square on to
 * the edge, ending on a whole tile of it. Or why none was found.
 */
export function linkOver(seed: number, r: RegionData, world: Grown, side: Side, cell: XY): Link | string {
  const [ax, ay] = [cell[0] * REGION, cell[1] * REGION];
  const [rx0, ry0, rs] = [r.file.at[0], r.file.at[1], r.file.size];
  // The window looked in, in world tiles: in from the edge, and along it past the square either side.
  const along2 = side === "n" || side === "s";
  const edge = side === "n" ? ay : side === "s" ? ay + REGION : side === "w" ? ax : ax + REGION;
  const deep: XY = side === "n" || side === "w" ? [edge - DEPTH, edge] : [edge, edge + DEPTH];
  const wide: XY = along2 ? [ax - ASIDE, ax + REGION + ASIDE] : [ay - ASIDE, ay + REGION + ASIDE];
  const [x0, x1] = along2 ? wide : deep;
  const [y0, y1] = along2 ? deep : wide;
  const wx0 = Math.max(rx0, x0);
  const wy0 = Math.max(ry0, y0);
  const ww = Math.min(rx0 + rs, x1) - wx0;
  const wh = Math.min(ry0 + rs, y1) - wy0;
  if (ww <= 0 || wh <= 0) return "no land beside it";
  // Tiles of what was built (`built`: sites' land and yards, features, stands, squares), of ground no road is laid on
  // (`rough`: woods, water, marsh, rock, a town's green), and of ways (`way`), in the window.
  const built = new Uint8Array(ww * wh);
  const rough = new Uint8Array(ww * wh);
  const way = new Uint8Array(ww * wh);
  for (let y = 0; y < wh; y++)
    for (let x = 0; x < ww; x++) {
      const t = (wy0 + y - ry0) * rs + wx0 + x - rx0;
      if ((r.sites[t] ?? 0) > 0) built[y * ww + x] = 1;
      if (!OPEN.has((r.ground[t] ?? 0) & 15)) rough[y * ww + x] = 1;
    }
  const mark = (into: Uint8Array, rx: number, ry: number, rw: number, rh: number): void => {
    for (let y = Math.max(0, ry - wy0); y < Math.min(wh, ry + rh - wy0); y++)
      for (let x = Math.max(0, rx - wx0); x < Math.min(ww, rx + rw - wx0); x++) into[y * ww + x] = 1;
  };
  for (const s of world.sites) mark(built, s.yard.x, s.yard.y, s.yard.w, s.yard.h);
  for (const f of [...world.features, ...world.stands]) mark(built, f.x, f.y, f.w, f.h);
  for (const t of world.towns) mark(built, t.square.x - 14, t.square.y - 14, t.square.w + 28, t.square.h + 28);
  for (const e of world.edges) {
    const len = edgeLength(e);
    for (let s = 0; s <= len; s += 1) {
      const p = along(e, s);
      mark(way, Math.floor(p.x) - 1, Math.floor(p.y) - 1, 3, 3);
    }
  }
  // Summed counts, so whether any such tile lies in a box is four reads.
  const sums = (m: Uint8Array): Int32Array => {
    const out = new Int32Array((ww + 1) * (wh + 1));
    for (let y = 0; y < wh; y++) {
      let row = 0;
      for (let x = 0; x < ww; x++) {
        row += m[y * ww + x] ?? 0;
        out[(y + 1) * (ww + 1) + x + 1] = row + (out[y * (ww + 1) + x + 1] ?? 0);
      }
    }
    return out;
  };
  const [builtSum, roughSum, waySum] = [sums(built), sums(rough), sums(way)];
  /** Whether any marked tile lies within `m` of the window's tile box from (x, y), `w` by `h`. */
  const any = (sum: Int32Array, x: number, y: number, w: number, h: number, m: number): boolean => {
    const [a, b] = [Math.max(0, x - m), Math.max(0, y - m)];
    const [c, d] = [Math.min(ww, x + w + m), Math.min(wh, y + h + m)];
    if (c <= a || d <= b) return false;
    const at = (i: number, j: number): number => sum[j * (ww + 1) + i] ?? 0;
    return at(c, d) - at(a, d) - at(c, b) + at(a, b) > 0;
  };
  // The crossings a road may leave from: their tiles in the window, and the heading between the two ways with most room.
  const nodesIn = new Map<number, number>();
  world.edges.forEach((e) => {
    for (const n of [e.a, e.b]) nodesIn.set(n, (nodesIn.get(n) ?? 0) + 1);
  });
  const gates = new Set(world.sites.map((s) => s.node));
  const townNodes = new Set(world.towns.map((t) => t.node));
  const squareNodes = new Set(world.edges.flatMap((e) => (e.kind === "square" ? [e.a, e.b] : [])));
  const headings = new Map<number, number[]>();
  world.edges.forEach((e) => {
    const len = edgeLength(e);
    headings.set(e.a, [...(headings.get(e.a) ?? []), along(e, 0).heading]);
    headings.set(e.b, [...(headings.get(e.b) ?? []), wrap(along(e, len).heading + Math.PI)]);
  });
  /** Each crossing a road may leave from, and its widest gap between ways: from heading `lo`, `gap` radians round. */
  const crossings: { node: number; x: number; y: number; lo: number; gap: number }[] = [];
  world.nodes.forEach((p, n) => {
    const [x, y] = [Math.floor(p.x) - wx0, Math.floor(p.y) - wy0];
    if (x < 0 || y < 0 || x >= ww || y >= wh) return;
    if (gates.has(n) || townNodes.has(n) || squareNodes.has(n) || (nodesIn.get(n) ?? 0) > 3) return;
    const hs = (headings.get(n) ?? []).toSorted((a, b) => a - b);
    let [gap, lo] = [0, 0];
    hs.forEach((h, k) => {
      const next = hs[(k + 1) % hs.length] ?? h;
      const d = hs.length === 1 ? 2 * Math.PI : wrap(next - h) <= 0 ? wrap(next - h) + 2 * Math.PI : wrap(next - h);
      if (d > gap) [gap, lo] = [d, h];
    });
    // One that stands on built land itself (a town's ring) is none: a road from it would cross that land.
    if (gap >= 2 * APART && built[y * ww + x] === 0) crossings.push({ node: n, x: p.x, y: p.y, lo, gap });
  });
  // The cells, those a road reaches each crossing by, and those of the edge it may reach it by.
  const [cw, ch] = [Math.floor(ww / CELL), Math.floor(wh / CELL)];
  /** The cells from which a road reaches a crossing: near it, on the side its ways leave room on (`APART` from each). */
  const goalCell = new Int32Array(cw * ch).fill(-1);
  crossings.forEach((k, at) => {
    const [ci, cj] = [Math.floor((k.x - wx0) / CELL), Math.floor((k.y - wy0) / CELL)];
    const span = Math.ceil(NEAR_CROSSING / CELL);
    for (let j = Math.max(0, cj - span); j <= Math.min(ch - 1, cj + span); j++)
      for (let i = Math.max(0, ci - span); i <= Math.min(cw - 1, ci + span); i++) {
        const [dx, dy] = [wx0 + i * CELL + CELL / 2 - k.x, wy0 + j * CELL + CELL / 2 - k.y];
        const d = Math.hypot(dx, dy);
        if (d >= NEAR_CROSSING) continue;
        const turn = wrap(Math.atan2(dy, dx) - k.lo + Math.PI) + Math.PI;
        if (d >= 16 && turn >= APART + 0.05 && turn <= k.gap - APART - 0.05) goalCell[j * cw + i] = at;
      }
  });
  const shut = new Uint8Array(cw * ch);
  for (let c = 0; c < cw * ch; c++) {
    const [x, y] = [(c % cw) * CELL, Math.floor(c / cw) * CELL];
    const atCrossing = (goalCell[c] ?? -1) >= 0;
    if (any(builtSum, x, y, CELL, CELL, atCrossing ? ROOM_AT_CROSSING : ROOM)) shut[c] = 1;
    else if (any(roughSum, x, y, CELL, CELL, ROUGH_ROOM)) shut[c] = 1;
    else if (any(waySum, x, y, CELL, CELL, WAY_ROOM) && !atCrossing) shut[c] = 1;
  }
  const edgeCells: number[] = [];
  for (let k = 0; k < (along2 ? cw : ch); k++) {
    const c = along2 ? (side === "n" ? (ch - 1) * cw + k : k) : side === "w" ? k * cw + cw - 1 : k * cw;
    const a = along2 ? wx0 + k * CELL + CELL / 2 : wy0 + k * CELL + CELL / 2;
    const [lo, hi] = along2 ? [ax, ax + REGION] : [ay, ay + REGION];
    if (a > lo + CORNER && a < hi - CORNER && shut[c] === 0) edgeCells.push(c);
  }
  if (edgeCells.length === 0) return "its edge is built up";
  const inward: XY = side === "n" ? [0, 1] : side === "s" ? [0, -1] : side === "w" ? [1, 0] : [-1, 0];
  const rq = rs / HEIGHT_STEP;
  const heightAt = (x: number, y: number): number =>
    (r.height[
      Math.min(rq - 1, Math.max(0, Math.floor((y - ry0) / HEIGHT_STEP))) * rq +
        Math.min(rq - 1, Math.max(0, Math.floor((x - rx0) / HEIGHT_STEP)))
    ] ?? 0) / 255;
  // Dearer up a slope, so it runs along the land as a road would have been walked.
  // Dearer near the edge, so it heads in from it rather than along it.
  const cost = Float32Array.from({ length: cw * ch }, (_, c) => {
    const [x, y] = [wx0 + (c % cw) * CELL + CELL / 2, wy0 + Math.floor(c / cw) * CELL + CELL / 2];
    const slope =
      1 +
      40 * Math.abs(heightAt(x + 8, y) - heightAt(x - 8, y)) +
      40 * Math.abs(heightAt(x, y + 8) - heightAt(x, y - 8));
    return Math.abs((along2 ? y : x) - edge) < 80 ? 4 * slope : slope;
  });
  // Its runs bend as a grown region's roads do (`makeLand`'s `bends`), by less: it keeps clear of what is built.
  const { noise } = noiseOf(seed);
  const bent = (points: readonly XY[]): XY[] =>
    points.flatMap((b, k) => {
      const a = points[k - 1];
      const len = a === undefined ? 0 : Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (a === undefined || len <= 90) return [b];
      const n = Math.ceil(len / 80);
      const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      return [
        ...Array.from({ length: n - 1 }, (_, m): XY => {
          const [x, y] = [a[0] + (b[0] - a[0]) * ((m + 1) / n), a[1] + (b[1] - a[1]) * ((m + 1) / n)];
          const v = 2 * noise(x / 170, y / 170, 641) - 1;
          const aside = Math.sign(v || 1) * (6 + 8 * Math.abs(v));
          return [x - uy * aside, y + ux * aside];
        }),
        b,
      ];
    });
  const refused = new Set<number>();
  for (let tries = 0; tries < 12; tries++) {
    // Out from the whole edge at once to the nearest crossing not refused.
    const dist = new Float32Array(cw * ch).fill(Infinity);
    const from = new Int32Array(cw * ch).fill(-1);
    const done = new Uint8Array(cw * ch);
    const heap = new Heap(dist);
    for (const c of edgeCells) {
      dist[c] = 0;
      heap.push(c);
    }
    let goal = -1;
    for (let c = heap.pop(); c >= 0; c = heap.pop()) {
      if (done[c] === 1) continue;
      done[c] = 1;
      const k = goalCell[c] ?? -1;
      if (k >= 0 && !refused.has(crossings[k]?.node ?? -1)) {
        goal = c;
        break;
      }
      const [i, j] = [c % cw, Math.floor(c / cw)];
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const [ni, nj] = [i + di, j + dj];
          if ((di === 0 && dj === 0) || ni < 0 || nj < 0 || ni >= cw || nj >= ch) continue;
          const n = nj * cw + ni;
          if (shut[n] === 1) continue;
          const d = (dist[c] ?? 0) + (((cost[c] ?? 1) + (cost[n] ?? 1)) / 2) * Math.hypot(di, dj);
          if (d < (dist[n] ?? Infinity)) {
            [dist[n], from[n]] = [d, c];
            heap.push(n);
          }
        }
    }
    const to = crossings[goalCell[goal] ?? -1];
    if (goal < 0 || to === undefined) return "no crossing reached";
    const cells: XY[] = [];
    let last = goal;
    for (let c = goal; c >= 0; c = from[c] ?? -1) {
      cells.push([wx0 + (c % cw) * CELL + CELL / 2, wy0 + Math.floor(c / cw) * CELL + CELL / 2]);
      last = c;
    }
    // Onto the edge at the whole tile its last cell lies by, square on.
    const a = along2 ? wx0 + (last % cw) * CELL + CELL / 2 : wy0 + Math.floor(last / cw) * CELL + CELL / 2;
    const end: XY = along2 ? [Math.round(a), edge] : [edge, Math.round(a)];
    const lead: XY = [end[0] - inward[0] * LEAD, end[1] - inward[1] * LEAD];
    const start: XY = [to.x, to.y];
    const mid = cells.filter((p) => far(p, start, OUT + 60) && far(p, end, 1.5 * LEAD));
    // Out of its crossing straight toward the cell it was reached by, on the side its ways leave room on.
    const by = cells[0] ?? lead;
    const out = Math.atan2(by[1] - to.y, by[0] - to.x);
    const leave: XY = [to.x + Math.cos(out) * OUT, to.y + Math.sin(out) * OUT];
    // As straight as it may be and stay clear: the cells' line kept to within 8 tiles, else nearer it.
    for (const eps of [8, 4, 2]) {
      const pieces = fit([start, ...bent(simplify([leave, ...mid, lead], eps)), end], RADII);
      const why = clear(pieces, to.node);
      if (why === null) return { node: to.node, at: start, stretches: stretchesOf(pieces) };
    }
    refused.add(to.node);
  }
  return "no clear road";

  /** Why a road's pieces are not clear: over ground no road crosses, by a way but at its crossing, or askew; or null. */
  function clear(pieces: readonly Piece[], node: number): string | null {
    const e = { a: 0, b: 0, kind: "road" as const, pieces };
    const len = pieces.reduce((n, p) => n + pieceLength(p), 0);
    if (len > 2 * DEPTH) return "too long";
    const head = along(e, 0.5).heading;
    if ((headings.get(node) ?? []).some((h) => Math.abs(wrap(h - head)) < APART)) return "askew";
    const tail = along(e, len - 0.5).heading;
    if (Math.abs(wrap(tail - Math.atan2(inward[1], inward[0]))) > 1e-3) return "not square on to the edge";
    for (let d = 0; d <= len; d += 1) {
      const p = along(e, d);
      const [x, y] = [Math.floor(p.x) - wx0, Math.floor(p.y) - wy0];
      if (x < 0 || y < 0 || x >= ww || y >= wh) {
        if (d < len - 2) return "off its land";
        continue;
      }
      const atCrossing =
        Math.hypot(p.x - (world.nodes[node]?.x ?? 0), p.y - (world.nodes[node]?.y ?? 0)) < NEAR_CROSSING + CELL;
      if (any(builtSum, x, y, 1, 1, atCrossing ? 0 : ROOM / 2)) return "over built land";
      if (any(roughSum, x, y, 1, 1, 0)) return "over rough ground";
      if (d > NEAR_CROSSING && any(waySum, x, y, 1, 1, WAY_ROOM / 2)) return "by a way";
    }
    return null;
  }
}

/** Where a straight piece ends, to a tenth of a tile; and the way it heads. */
const endKey = (x: number, y: number): string => `${Math.round(x * 10)},${Math.round(y * 10)}`;
const lineHeading = (l: readonly number[]): number => Math.atan2((l[3] ?? 0) - (l[1] ?? 0), (l[2] ?? 0) - (l[0] ?? 0));

/**
 * How the roads of the regions grown (every edge of the world from `from` on, the roads they laid over the first
 * region's land among them) lie: the longest run of road straight on (its straight pieces in line, over every crossing),
 * and the longest along a region's edge (within 40 tiles of it), but within 100 tiles of where it crosses one.
 */
export function roadChecks(world: Grown, from: number): { readonly straight: number; readonly alongEdge: number } {
  const roads = world.edges.slice(from).filter((e) => e.kind === "road");
  // Straight runs: line pieces meeting end to end in one line, chained.
  const lines = roads.flatMap((e) => e.pieces.flatMap((p) => ("line" in p ? [p.line] : [])));
  const up = lines.map((_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] ?? i;
    return i;
  };
  const ends = new Map<string, number[]>();
  lines.forEach((l, i) => {
    for (const k of [endKey(l[0], l[1]), endKey(l[2], l[3])]) ends.set(k, [...(ends.get(k) ?? []), i]);
  });
  for (const at of ends.values())
    for (const i of at)
      for (const j of at) {
        const [a, b] = [lines[i], lines[j]];
        if (i >= j || a === undefined || b === undefined) continue;
        if (Math.abs(Math.sin(lineHeading(a) - lineHeading(b))) < 5e-3) up[root(i)] = root(j);
      }
  const runs = new Map<number, number>();
  lines.forEach((l, i) => runs.set(root(i), (runs.get(root(i)) ?? 0) + Math.hypot(l[2] - l[0], l[3] - l[1])));
  // Along an edge: tiles of road within 40 of its region's edge, in runs, but near where a road crosses one.
  const inside = (x: number, y: number): number => {
    const r = world.regions.find((q) => x >= q.at[0] && y >= q.at[1] && x < q.at[0] + q.size && y < q.at[1] + q.size);
    return r === undefined ? Infinity : Math.min(x - r.at[0], y - r.at[1], r.at[0] + r.size - x, r.at[1] + r.size - y);
  };
  let alongEdge = 0;
  for (const e of roads) {
    const len = edgeLength(e);
    const near = Array.from({ length: Math.floor(len / 2) + 1 }, (_, k) => {
      const p = along(e, k * 2);
      return inside(p.x, p.y);
    });
    // Where it crosses an edge: its distance from one falls to under 2 tiles.
    const crossings = near.flatMap((d, k) => (d < 2 ? [k * 2] : []));
    let run = 0;
    near.forEach((d, k) => {
      const crossing = crossings.some((c) => Math.abs(c - k * 2) <= 100);
      run = d < 40 && !crossing ? run + 2 : 0;
      alongEdge = Math.max(alongEdge, run);
    });
  }
  return { straight: Math.max(0, ...runs.values()), alongEdge };
}
