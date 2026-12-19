// The world as it grows: the first region (data/, 4,096 tiles a side) and each region grown after it (`grow.ts`), a
// square of `REGION` tiles on a lattice the first covers four squares of. Each region's file holds its own nodes,
// edges, towns, sites, features and stands, numbered on from those of the regions made before it (`from`), so the
// world's lists are the regions' one after another and nothing a region holds is ever numbered again.
import { type HighStreet, throughTowns } from "./high-street.ts";
import { bends } from "./lanes.ts";
import { type Edge, type Piece, SIZE, type World, type WorldFile } from "./world.ts";

/** The seed the first region was made from (`data/`, `make.test.ts`): every region grows from it, and the wild land past them. */
export const WORLD_SEED = 3;
/** Tiles a side of each region grown after the first, which is twice as wide (`SIZE`): a square of the lattice. */
export const REGION = 2048;
export type XY = readonly [number, number];
export type Side = "n" | "s" | "w" | "e";
export const SIDES: readonly Side[] = ["n", "s", "w", "e"];
/** Water crossing a region's edge: where (world tiles), its level (height, 0 to 1), its half width, and the way it flows. */
export interface Flow {
  readonly x: number;
  readonly y: number;
  readonly level: number;
  readonly half: number;
  readonly heading: number;
}
/** The first index of each of the world's lists a region adds to. */
export interface From {
  readonly nodes: number;
  readonly edges: number;
  readonly towns: number;
  readonly sites: number;
  readonly features: number;
  readonly stands: number;
}
/** A region's file: where it lies, where its lists begin in the world's, its lists, and the rivers it sends on. */
export interface RegionFile extends Omit<WorldFile, "size"> {
  readonly region: number;
  /** Its square of the lattice: its north-west tile is `cell` times `REGION`. */
  readonly cell: XY;
  /** Its north-west tile. */
  readonly at: XY;
  /** Tiles a side. */
  readonly size: number;
  readonly from: From;
  readonly outflows: readonly Flow[];
  /** The nodes on its edges where its roads end, for the regions made beyond them later to begin theirs at. */
  readonly ports: readonly { readonly node: number; readonly x: number; readonly y: number }[];
}
/** A region as the world knows it: its file's place, size and numbering, without its lists. */
export type Region = Pick<RegionFile, "region" | "cell" | "at" | "size" | "from">;
/** The world grown so far: every region's lists one after another, and the regions. */
export interface Grown extends World {
  readonly regions: readonly Region[];
  readonly highStreets?: readonly HighStreet[];
}

export function joinCountry(files: readonly RegionFile[]): Grown {
  const way = throughTowns(joinRegions(files));
  const edges = [...way.edges];
  for (const file of files)
    for (const { index, before, after } of bends(file)) {
      const i = file.from.edges + index;
      if (edges[i] === before) edges[i] = after;
    }
  return { ...way, edges };
}

const LISTS: readonly (keyof From)[] = ["nodes", "edges", "towns", "sites", "features", "stands"];
const NONE: From = { nodes: 0, edges: 0, towns: 0, sites: 0, features: 0, stands: 0 };

/** The first region (data/world.json's text) as a region: at the world's corner, its lists from nothing. */
export function firstRegion(text: string): RegionFile {
  const file: WorldFile = JSON.parse(text);
  if (file.size !== SIZE) throw new Error(`a first region ${file.size} tiles a side, not ${SIZE}`);
  const { size, ...lists } = file;
  return { region: 0, cell: [0, 0], at: [0, 0], size, from: NONE, ...lists, outflows: [], ports: [] };
}

/** A grown region's file from its text. */
export function readRegion(text: string): RegionFile {
  const file: RegionFile = JSON.parse(text);
  if (file.size !== REGION) throw new Error(`a grown region ${file.size} tiles a side, not ${REGION}`);
  return file;
}

/** What a region adds to each list. */
export const countOf = (r: Pick<RegionFile, "nodes" | "edges" | "towns" | "sites" | "features" | "stands">): From => ({
  nodes: r.nodes.length,
  edges: r.edges.length,
  towns: r.towns.length,
  sites: r.sites.length,
  features: r.features.length,
  stands: r.stands.length,
});

/** Where a region's lists end: the first index of the next region's. */
export const endOf = (r: RegionFile): From => {
  const n = countOf(r);
  return {
    nodes: r.from.nodes + n.nodes,
    edges: r.from.edges + n.edges,
    towns: r.from.towns + n.towns,
    sites: r.from.sites + n.sites,
    features: r.from.features + n.features,
    stands: r.from.stands + n.stands,
  };
};

/**
 * The world from its regions in the order they were made, the first first. Throws where a region is out of its place:
 * numbered other than next, its lists not beginning where the regions before end, or an edge reaching a node not yet
 * made. So a world read is always the same world, whichever of its regions a reader was given.
 */
export function joinRegions(files: readonly RegionFile[]): Grown {
  let end = NONE;
  const ends = files.map((f, k) => {
    if (f.region !== k) throw new Error(`region ${f.region} given as the ${k}th`);
    for (const list of LISTS)
      if (f.from[list] !== end[list])
        throw new Error(`region ${k}'s ${list} begin at ${f.from[list]}, not ${end[list]}`);
    end = endOf(f);
    for (const e of f.edges)
      if (e.a >= end.nodes || e.b >= end.nodes) throw new Error(`region ${k} has an edge to a node not yet made`);
    return end;
  });
  if (ends.length === 0) throw new Error("a world of no regions");
  return {
    size: SIZE,
    nodes: files.flatMap((f) => f.nodes.map(([x, y]) => ({ x, y }))),
    edges: files.flatMap((f) => f.edges),
    towns: files.flatMap((f) => f.towns),
    sites: files.flatMap((f) => f.sites),
    features: files.flatMap((f) => f.features),
    stands: files.flatMap((f) => f.stands),
    regions: files.map(({ region, cell, at, size, from }) => ({ region, cell, at, size, from })),
  };
}

/** The lattice's squares a region covers: the first four, each grown one its own. */
export function cellsOf(r: Pick<Region, "cell" | "size">): XY[] {
  const n = r.size / REGION;
  return Array.from({ length: n * n }, (_, k): XY => [r.cell[0] + (k % n), r.cell[1] + Math.floor(k / n)]);
}

/** The region holding a site, by its id (the world's sites are numbered region by region). */
export function regionOfSite(w: Grown, site: number): Region | undefined {
  let found: Region | undefined;
  for (const r of w.regions) if (r.from.sites <= site) found = r;
  return found;
}

/** A site's place in its region's sites (sites.png names it so, plus 1). */
export const placeOf = (w: Grown, site: number): number => site - (regionOfSite(w, site)?.from.sites ?? 0);

/** A piece moved by (dx, dy). */
export const movedPiece = (p: Piece, dx: number, dy: number): Piece =>
  "line" in p
    ? { line: [p.line[0] + dx, p.line[1] + dy, p.line[2] + dx, p.line[3] + dy] }
    : { arc: [p.arc[0] + dx, p.arc[1] + dy, p.arc[2], p.arc[3], p.arc[4]] };

/** An edge moved by (dx, dy), its nodes numbered on by `n0`. */
export const movedEdge = (e: Edge, dx: number, dy: number, n0: number): Edge => ({
  ...e,
  a: e.a + n0,
  b: e.b + n0,
  pieces: e.pieces.map((p) => movedPiece(p, dx, dy)),
});
