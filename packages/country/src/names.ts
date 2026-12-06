/**
 * A natural plot's name, id and line of why (`docs/COUNTRY.md`, section 6), made from what the plot
 * is: what it is for first (`characterOf`: the thing that lies in it most, else its woods, its bank or
 * its open ground), then what it is like (long, broad or little; high or low) and where it lies from
 * the yard. Names read as the guild land's do ("Long Meadow", "Iron Knoll", "The Seeps") and are
 * never numbered: a name taken already, on this land or anywhere on the guild land, gives way to the
 * next. Which of a character's words a plot tries first is the site's own (`salt`), so two homes side
 * by side are not named alike. Its id is its name in small letters, as the wire reads it (`PLOT_ID`).
 */
import { whole } from "@sequoia-leaf/core";
import { hashU } from "@sequoia-leaf/core/plane.ts";
import { LAND, PLOT_ID, type PlotParts } from "@sequoia-leaf/factory";

import type { Laid } from "./deposits.ts";
import { type DepositName, DEPOSITS } from "./rule.ts";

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

/** How much a thing that lies in a plot counts for what the plot is for: star crystal and salvage, scarce, for more; deadfall for less. */
const weightOf = (f: Facts, d: DepositName): number =>
  f.laid.tiles[d] * (d === "crystal" ? 6 : d === "salvage" ? 2 : d === "deadfall" ? 0.5 : 1);

/** The things that lie in a plot, what it is for first. */
const thingsOf = (f: Facts): DepositName[] =>
  DEPOSITS.filter((d) => f.laid.tiles[d] > 0).toSorted((a, b) => weightOf(f, b) - weightOf(f, a));

/** The thing that lies in a plot most for what it counts (`weightOf`), else its woods, its bank or its open ground. */
function characterOf(f: Facts): Character {
  const first = thingsOf(f)[0] ?? "deadfall";
  const weight = (d: DepositName): number => weightOf(f, d);
  if (f.woods >= 0.4 && first !== "resin" && first !== "crystal" && first !== "salvage") return "wood";
  if (weight(first) >= 10) return first;
  return f.bank ? "bank" : "open";
}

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

  /** A plot's name, id and line of why. */
  name(f: Facts, salt: number): Pick<PlotParts, "id" | "name" | "why"> {
    const name = namesFor(f, salt).find((n) => !this.#taken.has(n.toLowerCase()) && !this.#taken.has(idOf(n)));
    if (name === undefined || !PLOT_ID.test(idOf(name))) throw new Error("No name is left for a plot.");
    this.#taken.add(name.toLowerCase()).add(idOf(name));
    return { id: idOf(name), name, why: whyOf(f) };
  }
}

/** A count of a thing: "1 redwood", "3 redwoods". */
const many = (n: number, one: string, more: string): string => `${whole(n)} ${n === 1 ? one : more}`;

/** A plot's line of why: what lies in it, its woods, its bank, its room. Short sentences, numbers as numbers. */
export function whyOf(f: Facts): string {
  const said: string[] = [];
  const things = thingsOf(f).filter((d) => !(d === "deadfall" && f.woods >= 0.4));
  const [first, ...rest] = things;
  if (f.woods >= 0.4)
    said.push(
      f.laid.redwoods > 0
        ? `Woods, with deadfall and ${many(f.laid.redwoods, "redwood", "redwoods")}.`
        : "Woods, with deadfall.",
    );
  if (first !== undefined) {
    const beds = f.laid.beds[first];
    const thing = SAID[first];
    const head = beds > 1 ? `${thing[0]?.toUpperCase()}${thing.slice(1)} in ${whole(beds)} beds` : `A bed of ${thing}`;
    said.push(`${head}${(first === "ore" || first === "stone") && f.high >= 0.6 ? ", on high ground" : ""}.`);
  }
  if (f.bank) said.push("A bank for waterwheels.");
  const lying = DEPOSITS.reduce((sum, d) => sum + f.laid.tiles[d], 0);
  if (f.woods < 0.4 && lying < f.tiles * 0.08) said.push("Open ground: room to build.");
  const some = rest.filter((d) => f.laid.tiles[d] >= 12).map((d) => SAID[d]);
  const little = rest.filter((d) => f.laid.tiles[d] < 12).map((d) => SAID[d]);
  if (some.length > 0) said.push(`Some ${listed(some)}.`);
  if (little.length > 0) said.push(`A little ${listed(little)}.`);
  return said.slice(0, 3).join(" ");
}

/** "a", "a and b", "a, b and c". */
function listed(words: readonly string[]): string {
  const last = words.at(-1) ?? "";
  return words.length <= 1 ? last : `${words.slice(0, -1).join(", ")} and ${last}`;
}
