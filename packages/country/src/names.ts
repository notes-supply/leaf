/**
 * A natural plot's name, id and line of why, made from what the plot
 * is: what it is for first (`characterOf`: its main thing, else its wood, its bank or its open
 * ground), then what it is like (long, broad or little; high or low) and where it lies from
 * the yard. Names read as the guild land's do ("Long Meadow", "Iron Knoll", "The Seeps") and are
 * never numbered: a name taken already, on this land or anywhere on the guild land, gives way to the
 * next. Which of a character's words a plot tries first is the site's own (`salt`), so two homes side
 * by side are not named alike. Its id is its name in small letters, as the wire reads it (`PLOT_ID`).
 */
import { whole } from "@sequoia-leaf/core";
import { hashU } from "@sequoia-leaf/core/plane.ts";
import { LAND, PLOT_ID, type PlotParts } from "@sequoia-leaf/factory";

import type { Laid } from "./deposits.ts";
import { type DepositName, Refusal } from "./rule.ts";

/** What a plot is for, as its name says. */
type Character = DepositName | "wood" | "bank" | "open";

/** The words a character's names are made of: places, and words that go before them. */
const WORDS: Readonly<Record<Character, { readonly places: readonly string[]; readonly before: readonly string[] }>> = {
  ore: { places: ["Seam", "Lode", "Knoll", "Rake", "Delf"], before: ["Iron", "Red"] },
  stone: { places: ["Quarry", "Crag", "Scar", "Tor", "Stones", "Edge"], before: ["Grey", "Flint"] },
  clay: { places: ["Clay Bank", "Clay Pits", "Marl", "Brick Field", "Clay Hollow"], before: ["Old", "Wet"] },
  sand: { places: ["Sands", "Sandbank", "Sand Hollow", "Sandy Lea", "Sand Pits"], before: ["Pale", "Yellow"] },
  resin: { places: ["Pinewood", "Pine Grove", "Gum Wood", "Amber Grove", "Resin Wood"], before: ["Old", "Dark"] },
  tar: { places: ["Seeps", "Tar Pits", "Mire", "Pitch Hollow", "Black Bottom"], before: ["Black", "Sour"] },
  salvage: { places: ["Diggings", "Workings", "Scrap Heaps", "Dump", "Spoil"], before: ["Old", "Lost"] },
  crystal: { places: ["Starfall", "Glints", "Star Field", "Shards", "Bright Hollow"], before: ["Star", "Bright"] },
  coal: { places: ["Coal Pits", "Coalfield", "Black Seam", "Pit Heap", "Coal Bank"], before: ["Black", "Smoky"] },
  deadfall: { places: ["Windfall", "Brash", "Deadwood", "Fallen Wood", "Lop Wood"], before: ["Old", "Dry"] },
  wood: { places: ["Wood", "Copse", "Holt", "Spinney", "Hanger", "Thicket"], before: ["Dark", "Deep"] },
  bank: { places: ["Bank", "Reach", "Water Meadow", "Bend", "Shore"], before: ["Reedy", "Still"] },
  open: { places: ["Meadow", "Field", "Lea", "Acre", "Flats", "Green", "Close", "Paddock"], before: ["Wide", "Fair"] },
};

/** How each thing is said in a line of why. */
const SAID: Readonly<Record<DepositName, string>> = {
  deadfall: "deadfall",
  stone: "stone",
  ore: "ore",
  clay: "clay",
  sand: "sand",
  resin: "resin",
  salvage: "salvage",
  tar: "tar",
  crystal: "star crystal",
  coal: "coal",
};

/** What a natural plot is, as it is named. */
export interface Facts {
  /** How many tiles it has, and how many a natural plot has about. */
  readonly tiles: number;
  readonly about: number;
  readonly laid: Laid;
  /** How much of it is wood, 0 to 1. */
  readonly woods: number;
  /** Whether it lies beside water. */
  readonly bank: boolean;
  /** How high it lies among the site's tiles, 0 to 1, on the whole. */
  readonly high: number;
  /** How many times longer it is than it is wide, 1 or more. */
  readonly long: number;
  /** Where its middle lies from the depot, in tiles: east and south. */
  readonly dx: number;
  readonly dy: number;
}

/** What a plot is for: its main thing; with none, its wood, its bank or its open ground. */
function characterOf(f: Facts): Character {
  if (f.laid.main !== null) return f.laid.main;
  if (f.woods >= WOODED) return "wood";
  return f.bank ? "bank" : "open";
}

/** How much of a plot is wood for it to be sold as a wood. */
const WOODED = 0.4;

/** The words that go before a place for what a plot is like and where it lies, the likest first. */
function likeOf(f: Facts): string[] {
  const like: string[] = [];
  if (f.long >= 2.6) like.push("Long");
  if (f.tiles >= f.about * 1.35) like.push("Broad");
  if (f.tiles <= f.about * 0.55) like.push("Little");
  if (f.high >= 0.75) like.push("High");
  if (f.high <= 0.22) like.push("Low");
  const across = Math.abs(f.dx) >= Math.abs(f.dy);
  like.push(across ? (f.dx >= 0 ? "East" : "West") : f.dy >= 0 ? "South" : "North");
  like.push("Far", "Near", "Middle", "Upper", "Nether");
  return like;
}

/** The names a plot may have, the one it should have first. */
function namesFor(f: Facts, salt: number): string[] {
  const words = WORDS[characterOf(f)];
  const turn = hashU(salt, words.places.length) % words.places.length;
  const places = words.places.map((_, k) => words.places[(k + turn) % words.places.length] ?? "");
  const like = likeOf(f);
  const [own, ...rest] = like;
  const theFirst = hashU(salt, 7) % 2 === 0;
  return [
    ...places.flatMap((place) =>
      theFirst ? [`The ${place}`, `${own} ${place}`] : [`${own} ${place}`, `The ${place}`],
    ),
    ...words.before.flatMap((word) => places.map((place) => `${word} ${place}`)),
    ...rest.flatMap((word) => places.map((place) => `${word} ${place}`)),
    ...like.flatMap((a) => like.flatMap((b) => (a === b ? [] : places.map((place) => `${a} ${b} ${place}`)))),
  ];
}

/** A name's id: in small letters, "the" left off, words joined by "-". */
export const idOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/^the /, "")
    .replace(/[^a-z0-9]+/g, "-");

/** The names and ids of the guild land's plots, which no natural plot may have. */
const GUILD_NAMES: readonly string[] = LAND.plots.flatMap((p) => [p.id, p.name.toLowerCase(), idOf(p.name)]);

/** Names natural plots, each in turn, none as another or any of the guild land's. */
export class Namer {
  readonly #taken = new Set(GUILD_NAMES);

  /** A namer that gives none of these plots' names or ids again. */
  constructor(taken: readonly { readonly id: string; readonly name: string }[] = []) {
    for (const p of taken) this.#taken.add(p.id).add(p.name.toLowerCase());
  }

  /** A plot's name, id and line of why. */
  name(f: Facts, salt: number): Pick<PlotParts, "id" | "name" | "why"> {
    const name = namesFor(f, salt).find((n) => !this.#taken.has(n.toLowerCase()) && !this.#taken.has(idOf(n)));
    if (name === undefined || !PLOT_ID.test(idOf(name)))
      throw new Refusal("This site's land has more plots than names.");
    this.#taken.add(name.toLowerCase()).add(idOf(name));
    return { id: idOf(name), name, why: whyOf(f, salt) };
  }
}

/** A count of a thing: "1 redwood", "3 redwoods". */
const many = (n: number, one: string, more: string): string => `${whole(n)} ${n === 1 ? one : more}`;

/** The reason to buy a plot for its main thing, a few ways each, by where it lies: high, low, by the water, or anywhere. */
const FOR: Readonly<
  Record<
    DepositName,
    {
      readonly high?: readonly string[];
      readonly low?: readonly string[];
      readonly bank?: readonly string[];
      readonly any: readonly string[];
    }
  >
> = {
  ore: {
    high: [
      "A rich seam of ore up on the high ground",
      "Ore in big beds along the rise",
      "Ore near the top of the rise",
    ],
    any: ["A rich seam of ore", "Ore in big beds", "Good ore, in big beds"],
  },
  stone: {
    high: [
      "Stone in heaps on the high ground",
      "Stone all down the slope",
      "Stone breaking through on the high ground",
    ],
    any: ["Stone in heaps", "Good stone in big beds", "Stone lying in heaps"],
  },
  clay: {
    bank: ["Clay in deep beds down by the water", "Clay along the water's edge"],
    low: ["Clay in deep beds in the low ground", "Thick clay in the low, damp ground", "Clay in the low ground"],
    any: ["Heavy clay in deep beds", "Thick clay in deep beds"],
  },
  sand: {
    bank: ["Sand in long drifts by the water", "Sand along the water's edge"],
    any: ["Sand in great drifts", "Fine sand in long drifts", "Drifts of fine sand"],
  },
  tar: {
    low: ["Tar seeps up through the low, wet ground", "Tar pools in the low ground"],
    any: ["Black tar seeping up in pools", "Tar seeps up in the wet ground", "Pools of tar in the wet ground"],
  },
  resin: {
    any: [
      "Old stumps weeping resin under the trees",
      "Resin weeping from old stumps in the wood",
      "Resin on old stumps among the trees",
    ],
  },
  deadfall: {
    any: [
      "Deadfall in deep drifts under the trees",
      "Fallen wood in deep drifts",
      "Drifts of fallen wood under the trees",
    ],
  },
  salvage: {
    any: ["Old diggings full of salvage", "Salvage in heaps from old diggings", "Old workings, full of salvage"],
  },
  coal: {
    any: ["Coal in black seams near the surface", "A coalfield, its seams just under the turf", "Black seams of coal"],
  },
  crystal: {
    any: [
      "Where the star came down: star crystal in the open",
      "Star crystal, scattered where the star came down",
      "Star crystal lying in the open grass",
    ],
  },
};

/** Tiles of a plot's main thing under which there is only a little of it, as on a first place of it: what such a plot is for. */
const LITTLE_MOST = 24;
const LITTLE: Readonly<Partial<Record<DepositName, string>>> = {
  salvage: "Old diggings with a little salvage in them: enough to start on",
  tar: "A seep of tar: enough to start on",
  crystal: "A little star crystal, which comes out slowly",
  coal: "A thin seam of coal: enough to start on",
};

/** The reason to buy a plot with nothing to dig: room, a bank, a wood. */
const ROOM: Readonly<Record<"open" | "bank", readonly string[]>> = {
  open: [
    "Open, level ground: room to lay out a long line",
    "Flat open ground with nothing in the way",
    "Room to build, and nothing in the way",
    "Good flat ground, with room for a big works",
    "Level ground and nothing on it",
  ],
  bank: [
    "A long bank on the stream, for waterwheels",
    "Room by the water, and a bank for waterwheels",
    "A bank on the stream: room for waterwheels",
  ],
};

/** One of some ways to say a thing, the site's own. */
const pick = (ways: readonly string[], salt: number): string => ways[hashU(salt, ways.length, 3) % ways.length] ?? "";

/**
 * A plot's line of why: the one reason to buy it, as the guild land's say it. Its main thing and where
 * it lies, and its lesser thing after it ("A rich seam of ore up on the high ground, and a little
 * stone."); with nothing to dig, its wood and redwoods, its bank, or its room.
 */
export function whyOf(f: Facts, salt = 0): string {
  const { main, lesser } = f.laid;
  if (main === null) return roomWhy(f, salt);
  if (f.laid.tiles[main] < LITTLE_MOST)
    return `${LITTLE[main] ?? `A little ${SAID[main]}, and room to build`}${lesser === null ? "" : `, and a little ${SAID[lesser]}`}.`;
  const ways = FOR[main];
  const place =
    (f.bank ? ways.bank : undefined) ??
    (f.high >= 0.6 ? ways.high : undefined) ??
    (f.high <= 0.4 ? ways.low : undefined);
  return `${pick(place ?? ways.any, salt)}${lesser === null ? "" : `, and a little ${SAID[lesser]}`}.`;
}

/** The reason to buy a plot with nothing much to dig: its wood, its bank or its room, and a little of its lesser thing. */
function roomWhy(f: Facts, salt: number): string {
  const { lesser, redwoods } = f.laid;
  const little = lesser === null ? "" : `a little ${SAID[lesser]}`;
  if (f.woods >= WOODED) {
    const under = lesser === null ? "deadfall underfoot" : `deadfall and ${little} underfoot`;
    return redwoods > 0
      ? `A wood of ${many(redwoods, "redwood", "redwoods")}, with ${under}.`
      : `Young wood with ${under}.`;
  }
  if (lesser !== null)
    return f.bank ? `A long bank on the stream for waterwheels, with ${little}.` : `Open, level ground with ${little}.`;
  return `${pick(ROOM[f.bank ? "bank" : "open"], salt)}.`;
}
