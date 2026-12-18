/**
 * Everything the yard gathers and makes. Six things come from the ground, six are worked once,
 * six are put together, and five are goods the guild asks for by name; two are folios, which the
 * Study turns into research. Tier 4's long works add five more, none of them made with a lantern:
 * pipes and fireworks, spyglasses and clocks, and the orrery made of them. Tier 5 adds salvage from
 * the old workings and what a breaker breaks it into: copper and slag among things the yard already
 * makes; wire and gravel from those, coils and bulbs, the Spark folio, telegraphs and strings of
 * lights. Slag is the first thing the town does not buy (`unsold`). Tier 6 adds tar, and the three
 * things a still parts it into, pitch, creosote and spirit, none of which the town buys either; and
 * tarmac, sleepers and varnish, each made of one of them. Tier 7 adds star crystal, which lies in the
 * ground of the outer ring and comes out of it slowly (`gather`), and is grown (`content/grow.ts`);
 * crystal feed, what growing it costs; and lattices, the Star folio and dishes, what it is for.
 * Tier 8 adds cells, and the three charged cells, which do not keep: a charger charges a cell to 3
 * bars, and on every beat each charged cell loses 1 (`content/charge.ts`); hull sections and rocket
 * fuel; and the three rockets, which a launch pad launches and nothing carries (`content/rockets.ts`).
 * Tier 9 adds coal, which lies in the ground of the fourth ring, and oxygen, which an air works makes
 * from power alone and the town takes for nothing (the air works' lesson asks for it); steel, made of them with ingots in a blast furnace, with
 * a slag beside each, and annealed copper; girders and cable of those, turbines, and the Steel folio.
 * Tier 10 adds the steel hull, a hull section with a girder bolted to it, which the rockets a pad may
 * be set to only once they are researched take in place of hull sections (`content/rockets.ts`).
 * Nothing here fells a living tree: wood is deadfall, picked up off the forest floor.
 *
 * Then the loads: one for each thing from the ground and each size a seam may be (`SEAMS`). A
 * gatherer on a seam finishes a load where it would have finished one thing: a load of 20, 30 or 40
 * of what lies there, one thing to everything that carries or holds it, which an unpacker opens
 * (`kinds/unpacker.ts`). It is worth what it holds; no goal and no order asks for one.
 *
 * A new thing goes at the end of the list: a thing riding a belt is kept by its place in it.
 */

import { gearName, gearTable, patterns, type Product, products } from "@sequoia-leaf/core/field.ts";

/** First tier where depot arrival payouts scale with item depth (`DEPOT_SHARES`); earlier tiers pay flat 1%. */
export const DEPOT_SCALE_TIER = 4;
/** The share of a thing's worth the depot pays on arrival from tier 4, by how many machines deep it is (`ItemInfo.step`, 0 to 5). */
export const DEPOT_SHARES = [0.01, 0.01, 0.04, 0.12, 0.25, 0.4] as const;

export const RAW = ["deadfall", "stone", "ore", "clay", "sand", "resin"] as const;
export type RawName = (typeof RAW)[number];

/** Every thing that lies in the ground, in the list's order: what a gatherer may gather, and what a load may hold. */
export const GROUND = [...RAW, "salvage", "tar", "crystal", "coal"] as const;
export type GroundName = (typeof GROUND)[number];
/** The sizes a seam may be (`Land.rich`): each thing a gatherer gathers on one is a load of that many. */
export const SEAM_SIZES = [20, 30, 40] as const;
export type SeamSize = (typeof SEAM_SIZES)[number];
export type LoadName = `${GroundName}${SeamSize}`;
/** The name of the load of `size` of a thing from the ground: "tar20". */
export const loadName = (thing: GroundName, size: SeamSize): LoadName => `${thing}${size}` as const;

export const ITEMS = [
  ...RAW,
  "plank",
  "brick",
  "ingot",
  "pot",
  "glass",
  "oil",
  "tool",
  "gear",
  "frame",
  "hamper",
  "shell",
  "lantern",
  "engine",
  "pole",
  "kit",
  "beacon",
  "crab",
  "timber",
  "brass",
  "pipe",
  "firework",
  "spyglass",
  "clock",
  "orrery",
  "salvage",
  "copper",
  "slag",
  "gravel",
  "wire",
  "coil",
  "bulb",
  "spark",
  "telegraph",
  "lights",
  "tar",
  "pitch",
  "creosote",
  "spirit",
  "tarmac",
  "sleeper",
  "varnish",
  "crystal",
  "feed",
  "lattice",
  "star",
  "dish",
  "cell",
  "charged1",
  "charged2",
  "charged3",
  "hull",
  "fuel",
  "testrocket",
  "rocket",
  "heavyrocket",
  "coal",
  "oxygen",
  "steel",
  "annealed",
  "girder",
  "cable",
  "turbine",
  "steelfolio",
  "steelhull",
  "deadfall20",
  "deadfall30",
  "deadfall40",
  "stone20",
  "stone30",
  "stone40",
  "ore20",
  "ore30",
  "ore40",
  "clay20",
  "clay30",
  "clay40",
  "sand20",
  "sand30",
  "sand40",
  "resin20",
  "resin30",
  "resin40",
  "salvage20",
  "salvage30",
  "salvage40",
  "tar20",
  "tar30",
  "tar40",
  "crystal20",
  "crystal30",
  "crystal40",
  "coal20",
  "coal30",
  "coal40",
  // The reactor's (`reactor.ts`), after every load so that no thing's number moves.
  "rod",
  "spent",
  ...products.map(gearName),
] as const;
export type ItemName = (typeof ITEMS)[number];

/** A count of things, by what they are. */
export type Wants = Partial<Record<ItemName, number>>;

export interface ItemInfo {
  readonly name: string;
  /** How a pile of them is spoken of: "12 planks", "40 lamp oil". */
  readonly many: string;
  /** How many machines deep it is: 0 from the ground, 4 for the two that take the whole yard. */
  readonly step: 0 | 1 | 2 | 3 | 4 | 5;
  /** What an order pays for one, in Coins. The depot pays a step-scaled share of it on arrival (`DEPOT_SHARES`). */
  readonly worth: number;
  /** A made-to-order good. Arrival dresses the owner or registers a buggy. */
  readonly equipment?: Product;
  /** A folio, which the Study takes in. */
  readonly folio?: true;
  /** The town does not buy it: the depot and cart stops do not take it, the board never asks for it, and it is worth nothing. */
  readonly unsold?: true;
  /**
   * The board never asks for it: the rockets, which only a launch pad makes and nothing carries; and
   * oxygen, which is worth nothing but which the depot takes, so a lesson may ask for it.
   */
  readonly noAsk?: true;
  /** The work in one, in ticks, where the tables cannot work it out: a thing a mix gives (`mixes.ts`), star crystal, the charged cells, the rockets. */
  readonly work?: number;
  /** Ticks a gatherer at grade 1 takes over one, for a thing from the ground: `TICKS.gather` if not said. */
  readonly gather?: number;
  /** For a load: the thing from the ground it holds and how many (`SEAMS`). An unpacker hands them out. */
  readonly holds?: { readonly thing: GroundName; readonly n: SeamSize };
}

const OWN: Record<Exclude<ItemName, LoadName>, ItemInfo> = {
  ...gearTable<ItemInfo>((equipment) => {
    const { name, tier } = patterns[equipment];
    const many = name.toLowerCase();
    return {
      equipment,
      name,
      many: many.endsWith("s") ? many : many.endsWith("y") ? many.slice(0, -1) + "ies" : many + "s",
      worth: 0,
      step: tier < 1 ? 2 : tier < 4 ? 3 : tier < 7 ? 4 : 5,
      noAsk: true,
    };
  }),
  deadfall: { name: "Deadfall", many: "deadfall", step: 0, worth: 0.1 },
  stone: { name: "Stone", many: "stone", step: 0, worth: 0.1 },
  ore: { name: "Ore", many: "ore", step: 0, worth: 0.1 },
  clay: { name: "Clay", many: "clay", step: 0, worth: 0.1 },
  sand: { name: "Sand", many: "sand", step: 0, worth: 0.1 },
  resin: { name: "Resin", many: "resin", step: 0, worth: 0.1 },
  plank: { name: "Plank", many: "planks", step: 1, worth: 0.3 },
  brick: { name: "Brick", many: "bricks", step: 1, worth: 0.3 },
  ingot: { name: "Ingot", many: "ingots", step: 1, worth: 0.3 },
  pot: { name: "Pot", many: "pots", step: 1, worth: 0.3 },
  glass: { name: "Glass", many: "glass", step: 1, worth: 0.3 },
  oil: { name: "Lamp oil", many: "lamp oil", step: 1, worth: 0.3 },
  tool: { name: "Tool", many: "tools", step: 2, worth: 1 },
  gear: { name: "Gear", many: "gears", step: 2, worth: 1 },
  frame: { name: "Frame", many: "frames", step: 2, worth: 1 },
  hamper: { name: "Hamper", many: "hampers", step: 2, worth: 1 },
  shell: { name: "Glazed shell", many: "glazed shells", step: 2, worth: 1 },
  lantern: { name: "Lantern", many: "lanterns", step: 2, worth: 1.6 },
  engine: { name: "Engine", many: "engines", step: 3, worth: 3 },
  pole: { name: "Banner pole", many: "banner poles", step: 3, worth: 3 },
  kit: { name: "Raid kit", many: "raid kits", step: 3, worth: 5 },
  beacon: { name: "Beacon", many: "beacons", step: 4, worth: 24 },
  crab: { name: "Clockwork crab", many: "clockwork crabs", step: 4, worth: 20 },
  timber: { name: "Timber folio", many: "Timber folios", step: 3, worth: 3, folio: true },
  brass: { name: "Brass folio", many: "Brass folios", step: 3, worth: 6, folio: true },
  pipe: { name: "Pipe", many: "pipes", step: 2, worth: 1 },
  firework: { name: "Firework", many: "fireworks", step: 2, worth: 1 },
  spyglass: { name: "Spyglass", many: "spyglasses", step: 3, worth: 3 },
  clock: { name: "Clock", many: "clocks", step: 3, worth: 4 },
  orrery: { name: "Orrery", many: "orreries", step: 4, worth: 30 },
  salvage: { name: "Salvage", many: "salvage", step: 0, worth: 0.1 },
  copper: { name: "Copper", many: "copper", step: 1, worth: 0.3, work: 21 },
  slag: { name: "Slag", many: "slag", step: 1, worth: 0, unsold: true, work: 21 },
  gravel: { name: "Gravel", many: "gravel", step: 2, worth: 0.6 },
  wire: { name: "Wire", many: "wire", step: 2, worth: 1 },
  coil: { name: "Coil", many: "coils", step: 3, worth: 4 },
  bulb: { name: "Bulb", many: "bulbs", step: 3, worth: 3 },
  spark: { name: "Spark folio", many: "Spark folios", step: 4, worth: 16, folio: true },
  telegraph: { name: "Telegraph", many: "telegraphs", step: 4, worth: 45 },
  lights: { name: "String of lights", many: "strings of lights", step: 4, worth: 41 },
  tar: { name: "Tar", many: "tar", step: 0, worth: 0.1 },
  pitch: { name: "Pitch", many: "pitch", step: 1, worth: 0, unsold: true, work: 20 },
  creosote: { name: "Creosote", many: "creosote", step: 1, worth: 0, unsold: true, work: 20 },
  spirit: { name: "Spirit", many: "spirit", step: 1, worth: 0, unsold: true, work: 20 },
  tarmac: { name: "Tarmac", many: "tarmac", step: 3, worth: 5 },
  sleeper: { name: "Sleeper", many: "sleepers", step: 2, worth: 7 },
  varnish: { name: "Varnish", many: "varnish", step: 2, worth: 5 },
  crystal: { name: "Star crystal", many: "star crystals", step: 0, worth: 6, work: 150, gather: 1500 },
  feed: { name: "Crystal feed", many: "crystal feed", step: 2, worth: 3 },
  lattice: { name: "Lattice", many: "lattices", step: 3, worth: 16 },
  star: { name: "Star folio", many: "Star folios", step: 4, worth: 36, folio: true },
  dish: { name: "Dish", many: "dishes", step: 5, worth: 160 },
  cell: { name: "Cell", many: "cells", step: 3, worth: 14 },
  charged1: {
    name: "Charged cell, 1 bar",
    many: "charged cells with 1 bar",
    step: 4,
    worth: 0,
    unsold: true,
    work: 293,
  },
  charged2: {
    name: "Charged cell, 2 bars",
    many: "charged cells with 2 bars",
    step: 4,
    worth: 0,
    unsold: true,
    work: 293,
  },
  charged3: {
    name: "Charged cell, 3 bars",
    many: "charged cells with 3 bars",
    step: 4,
    worth: 0,
    unsold: true,
    work: 293,
  },
  hull: { name: "Hull section", many: "hull sections", step: 3, worth: 16 },
  fuel: { name: "Rocket fuel", many: "rocket fuel", step: 2, worth: 8 },
  testrocket: { name: "Test rocket", many: "test rockets", step: 5, worth: 2400, noAsk: true, work: 59060 },
  rocket: { name: "Rocket", many: "rockets", step: 5, worth: 30000, noAsk: true, work: 739400 },
  // A rocket's work is its parts' and its charged cells' (`workOf`), and its worth that at the rocket's
  // rate, about 0.0406 Coins a tick: the heavy rocket's 2,000 steel hulls (tier 10) make it 2,568,500
  // ticks, up from 1,724,500 with hull sections, and its worth 104,000, up from 70,000.
  heavyrocket: { name: "Heavy rocket", many: "heavy rockets", step: 5, worth: 104000, noAsk: true, work: 2568500 },
  // Tier 9, the furnace (`tier9.ts`). Each good's worth is about 0.09 Coins for each tick of work in
  // it (`workOf`), past tier 8's 0.08 and tier 7's 0.07 on the whole, and the folio's less, as every
  // folio's is: so an order's pay for its work goes on rising as the tiers have.
  coal: { name: "Coal", many: "coal", step: 0, worth: 0.1 },
  // Oxygen is worth nothing, but the town takes it: not `unsold`, so the depot and cart stops take it
  // and "A lot of air" can be finished; the board never asks for it (`noAsk`).
  oxygen: { name: "Oxygen", many: "oxygen", step: 1, worth: 0, noAsk: true },
  steel: { name: "Steel", many: "steel", step: 2, worth: 12, gather: 150 },
  annealed: { name: "Annealed copper", many: "annealed copper", step: 2, worth: 8 },
  girder: { name: "Girder", many: "girders", step: 3, worth: 36 },
  cable: { name: "Cable", many: "cable", step: 3, worth: 26 },
  turbine: { name: "Turbine", many: "turbines", step: 4, worth: 80 },
  steelfolio: { name: "Steel folio", many: "Steel folios", step: 4, worth: 76, folio: true },
  // Tier 10, the long road (`tier10.ts`): about 0.1 Coins for each tick of work in it, past tier 9's 0.09.
  steelhull: { name: "Steel hull", many: "steel hulls", step: 4, worth: 60 },
  // The reactor (`reactor.ts`): a fuel rod, which it burns for heat, and the spent rod each leaves, which the town buys
  // back for a little and the board never asks for. A spent rod's work is the rod's (`workOf` cannot see a reactor's).
  rod: { name: "Fuel rod", many: "fuel rods", step: 3, worth: 74 },
  spent: { name: "Spent rod", many: "spent rods", step: 4, worth: 8, noAsk: true, work: 820 },
};

/**
 * A load of `n` of a thing from the ground: from the ground too, gathered at that thing's own pace,
 * worth all it holds, and never asked for.
 */
function load(thing: GroundName, n: SeamSize): ItemInfo {
  const of = OWN[thing];
  return {
    name: `Load of ${n} ${of.many}`,
    many: `loads of ${n} ${of.many}`,
    step: 0,
    worth: of.worth * n,
    noAsk: true,
    holds: { thing, n },
    ...(of.gather === undefined ? {} : { gather: of.gather }),
  };
}

export const ITEM: Record<ItemName, ItemInfo> = {
  ...OWN,
  deadfall20: load("deadfall", 20),
  deadfall30: load("deadfall", 30),
  deadfall40: load("deadfall", 40),
  stone20: load("stone", 20),
  stone30: load("stone", 30),
  stone40: load("stone", 40),
  ore20: load("ore", 20),
  ore30: load("ore", 30),
  ore40: load("ore", 40),
  clay20: load("clay", 20),
  clay30: load("clay", 30),
  clay40: load("clay", 40),
  sand20: load("sand", 20),
  sand30: load("sand", 30),
  sand40: load("sand", 40),
  resin20: load("resin", 20),
  resin30: load("resin", 30),
  resin40: load("resin", 40),
  salvage20: load("salvage", 20),
  salvage30: load("salvage", 30),
  salvage40: load("salvage", 40),
  tar20: load("tar", 20),
  tar30: load("tar", 30),
  tar40: load("tar", 40),
  crystal20: load("crystal", 20),
  crystal30: load("crystal", 30),
  crystal40: load("crystal", 40),
  coal20: load("coal", 20),
  coal30: load("coal", 30),
  coal40: load("coal", 40),
};

/** What the land builder lays seams by: the sizes a seam may be, and the load a gatherer finishes on each, by the thing that lies there. */
export const SEAMS: {
  readonly sizes: typeof SEAM_SIZES;
  readonly loads: Readonly<Record<GroundName, Readonly<Record<SeamSize, LoadName>>>>;
} = {
  sizes: SEAM_SIZES,
  loads: {
    deadfall: { 20: "deadfall20", 30: "deadfall30", 40: "deadfall40" },
    stone: { 20: "stone20", 30: "stone30", 40: "stone40" },
    ore: { 20: "ore20", 30: "ore30", 40: "ore40" },
    clay: { 20: "clay20", 30: "clay30", 40: "clay40" },
    sand: { 20: "sand20", 30: "sand30", 40: "sand40" },
    resin: { 20: "resin20", 30: "resin30", 40: "resin40" },
    salvage: { 20: "salvage20", 30: "salvage30", 40: "salvage40" },
    tar: { 20: "tar20", 30: "tar30", 40: "tar40" },
    crystal: { 20: "crystal20", 30: "crystal30", 40: "crystal40" },
    coal: { 20: "coal20", 30: "coal30", 40: "coal40" },
  },
};
