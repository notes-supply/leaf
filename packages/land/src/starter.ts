/**
 * What the land is made of, as plain data: its grounds by number, the ground of each of its parts,
 * the resources that lie in it and where, and what every home parcel holds at least. This is
 * Outworks' starter land at `eff89a0` (`packages/content/src/starter.ts`, as its `compile.ts` makes
 * it), word for word: the same data gives the same plan for the same seed. The plan's mark is made of
 * it (`planMarkOf`), and the land's pin hashes it (`test/land.pins.ts`), so its fields keep the order
 * Outworks' compiled data had.
 */

/** The parts of the land, each made of one ground. */
export type LandPart = "open" | "wood" | "water" | "shallows" | "shore" | "road" | "bank" | "rock" | "face";

/**
 * The kinds of place a resource may lie in, in the land's own words: beside a river, a lake or the
 * sea; on high ground; in woodland; in open country; at the sea's edge.
 */
export type LandPlace = "by-water" | "high-ground" | "woodland" | "open-country" | "sea-edge";

/**
 * A resource as the land places it: its ground's number; the kind of place it lies in; in patches
 * about `size` tiles across, covering `share` (0 to 1) of the places of its kind, none nearer a town
 * than `from` tiles; and a seed of its own, from its ground's id.
 */
export interface ResourceData {
  readonly ground: number;
  readonly in: LandPlace;
  readonly share: number;
  readonly from: number;
  readonly size: number;
  readonly seed: number;
}

/** What the land is made of: the ground of each of its parts, the resources and where they lie, and what every home parcel holds at least, by the grounds' numbers. */
export interface LandData {
  readonly parts: Readonly<Record<LandPart, number>>;
  /** In the order of their numbers: where two would lie on one tile, the first. */
  readonly resources: readonly ResourceData[];
  readonly least: readonly { readonly ground: number; readonly least: number; readonly blocks: number }[];
}

/** A ground of the land: its number, its id, its name, and whether anything may be built on it. */
export interface Ground {
  readonly number: number;
  readonly id: string;
  readonly name: string;
  readonly buildable: boolean;
}

/** The land's eleven grounds, by their numbers from 1. */
export const GROUNDS: readonly Ground[] = [
  { number: 1, id: "grass", name: "Grass", buildable: true },
  // Woodland. Building on it clears it to open ground.
  { number: 2, id: "trees", name: "Trees", buildable: true },
  // Clay lies in banks beside rivers, lakes and the sea.
  { number: 3, id: "clay", name: "Clay", buildable: true },
  // Stone shows through on high ground.
  { number: 4, id: "stone", name: "Stone", buildable: true },
  { number: 5, id: "water", name: "Water", buildable: false },
  // A road or a town's square: where people walk, and nothing is built.
  { number: 6, id: "road", name: "Road", buildable: false },
  { number: 7, id: "sand", name: "Sand", buildable: true },
  // A river's stretch shallow enough to wade: walked on, and nothing built.
  { number: 8, id: "shallow-water", name: "Shallow water", buildable: false },
  // Low wet ground by lakes and rivers: reeds and pools.
  { number: 9, id: "marsh", name: "Marsh", buildable: true },
  // The high ground where nothing grows: rock and scree.
  { number: 10, id: "bare-rock", name: "Bare rock", buildable: true },
  // A rock face: too steep to climb, and nothing is built across it.
  { number: 11, id: "rock-face", name: "Rock face", buildable: false },
];

/** Whether anything may be built on a ground, by its number: 1 where it may. */
export const BUILDABLE = Uint8Array.from([0, ...GROUNDS.map((ground) => (ground.buildable ? 1 : 0))]);

/** A ground's number by its id; throws for a ground the land does not have. */
export function groundNumber(id: string): number {
  const ground = GROUNDS.find((g) => g.id === id);
  if (ground === undefined) throw new Error(`The land has no ground "${id}".`);
  return ground.number;
}

/** FNV-1a, the same everywhere, so that a resource's place is its own and no other's. */
export function seedOf(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
  return (h >>> 0) % 1_000_003;
}

/**
 * The land: grass, woods, rivers and lakes with marsh on their banks, bare rock and rock faces high
 * up, beaches and roads. Clay lies by water and stone on high ground. Every home parcel holds 160
 * tiles of wood and 40 each of clay and stone, in blocks of two by two that share no tile: four of
 * wood, two each of clay and stone.
 */
export const STARTER_LAND: LandData = {
  parts: {
    open: groundNumber("grass"),
    wood: groundNumber("trees"),
    water: groundNumber("water"),
    shallows: groundNumber("shallow-water"),
    shore: groundNumber("sand"),
    road: groundNumber("road"),
    bank: groundNumber("marsh"),
    rock: groundNumber("bare-rock"),
    face: groundNumber("rock-face"),
  },
  resources: [
    { ground: groundNumber("clay"), in: "by-water", share: 0.1, from: 0, size: 14, seed: seedOf("clay") },
    { ground: groundNumber("stone"), in: "high-ground", share: 0.18, from: 0, size: 36, seed: seedOf("stone") },
  ],
  least: [
    { ground: groundNumber("trees"), least: 160, blocks: 4 },
    { ground: groundNumber("clay"), least: 40, blocks: 2 },
    { ground: groundNumber("stone"), least: 40, blocks: 2 },
  ],
};
