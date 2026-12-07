/**
 * A site's name, as its plots are named (`names.ts`): made from what the site is and where it lies,
 * short, never numbered, unique in its town, and the same for good. What it is is read from the
 * town's far map (`map-town`, a part of the frozen plan: a texel every 16 tiles), which Leaf and the
 * page both hold: water by it, or wood, rock, marsh or sand over much of it, else open ground; a
 * larger site further out (the plan's second kind) is named as a holding, with places of its own, so
 * no larger site is ever named as a home site is. Where it lies is its way from the town's square.
 * Which words a site tries first is its own (its id, salted with `SITE_NAMES_VERSION`, so a new version
 * is new names), and the sites of a group take their names in turn, the nearest the square first, a
 * name taken already, or any of the guild land's, giving way to the next: "Heron Bank", "Birch Copse",
 * "Windy Rise", "West Grange". A group is a town's home sites, or the larger sites round it: each is
 * named whole, the same every time, whatever else is shown.
 */
import { hashU } from "@sequoia-leaf/core/plane.ts";
import { LAND } from "@sequoia-leaf/factory";
import { mapGrounds, type MapShape, type Parcel, STARTER, TEXEL } from "@sequoia-leaf/land";

import { SEED } from "./ground.ts";

/** The version every name is made under: a new one renames every site of every town. */
export const SITE_NAMES_VERSION = 1;

/** What a site is, as its name says. */
type Character = "water" | "wood" | "rock" | "marsh" | "sand" | "open" | "larger";

const TREES = ["Oak", "Ash", "Birch", "Elm", "Hazel", "Alder", "Rowan", "Elder", "Beech", "Holly", "Yew", "Lime"];
const QUALITIES = [
  "Long",
  "Broad",
  "Little",
  "High",
  "Low",
  "Green",
  "Fair",
  "Old",
  "Windy",
  "Sunny",
  "Still",
  "Bright",
];
const BEASTS = [
  "Fox",
  "Hare",
  "Lark",
  "Wren",
  "Owl",
  "Raven",
  "Badger",
  "Kestrel",
  "Linnet",
  "Thrush",
  "Robin",
  "Finch",
];

/** The words a character's names are made of: places, and words that go before them. */
const WORDS: Readonly<Record<Character, { readonly places: readonly string[]; readonly before: readonly string[] }>> = {
  water: {
    places: ["Bank", "Ford", "Reach", "Bend", "Pool", "Mere", "Water", "Brook"],
    before: ["Heron", "Otter", "Mill", "Reed", "Willow", "Alder", "Kingfisher", "Still", "Swan", "Ferry"],
  },
  wood: {
    places: ["Wood", "Copse", "Grove", "Holt", "Spinney", "Shaw", "Hurst", "Thicket"],
    before: [...TREES, "Dark", "Deep", "Old", "Green"],
  },
  rock: {
    places: ["Crag", "Scar", "Tor", "Edge", "Stones", "Knoll", "Rocks"],
    before: ["Grey", "Stony", "Flint", "Raven", "Hawk", "Windy", "High", "Rough"],
  },
  marsh: {
    places: ["Fen", "Marsh", "Moss", "Carr", "Reeds", "Mire"],
    before: ["Reedy", "Low", "Wet", "Heron", "Snipe", "Willow", "Rush", "Curlew"],
  },
  sand: {
    places: ["Sands", "Dunes", "Links", "Shore"],
    before: ["Pale", "Sandy", "Yellow", "Golden", "Bright", "Wide"],
  },
  open: {
    places: ["Field", "Lea", "Meadow", "Green", "Close", "Croft", "Acre", "Rise", "Down", "Hill", "End", "Lane"],
    before: [...QUALITIES, ...TREES, ...BEASTS],
  },
  // A larger site's places are its own, so no larger site is named as a home site is.
  larger: {
    places: [
      "Grange",
      "Farm",
      "Steading",
      "Holding",
      "Fields",
      "Downs",
      "Moor",
      "Heath",
      "Hall",
      "Park",
      "Wold",
      "Fell",
      "Vale",
      "Chase",
    ],
    before: [...QUALITIES, ...TREES, ...BEASTS],
  },
};

/** The town's far map as the names read it: its texels and how it lies. */
export interface NamesMap {
  readonly texels: Uint8Array;
  readonly shape: MapShape;
}

/** The far map's parts, by the ground each is drawn as. */
const GROUNDS = mapGrounds(STARTER.land.parts);
const groundOf = (texel: number): number => GROUNDS[texel & TEXEL.parts] ?? SEED.grass;

/** How much of a site's box is each ground on the map, and how many texels of water lie within 3 of it. */
function lookOf(map: NamesMap, p: Parcel): { share: (grounds: readonly number[]) => number; water: number } {
  const { side, tiles, x0, y0 } = map.shape;
  const at = (v: number, o: number): number => Math.floor((v - o) / tiles);
  const [i0, j0, i1, j1] = [at(p.x, x0), at(p.y, y0), at(p.x + p.w - 1, x0), at(p.y + p.h - 1, y0)];
  const counts = new Map<number, number>();
  let water = 0;
  for (let j = Math.max(0, j0 - 3); j <= Math.min(side - 1, j1 + 3); j++)
    for (let i = Math.max(0, i0 - 3); i <= Math.min(side - 1, i1 + 3); i++) {
      const g = groundOf(map.texels[j * side + i] ?? 0);
      if (g === SEED.water || g === SEED.shallows) water++;
      if (i >= i0 && i <= i1 && j >= j0 && j <= j1) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
  const all = Math.max(
    1,
    [...counts.values()].reduce((a, b) => a + b, 0),
  );
  return { share: (grounds) => grounds.reduce((s, g) => s + (counts.get(g) ?? 0), 0) / all, water };
}

/** What a site is, from the map: a larger site; water by it; else what most marks its ground. */
function characterOf(map: NamesMap, p: Parcel): Character {
  if (p.kind !== "home") return "larger";
  const look = lookOf(map, p);
  if (look.water >= 4) return "water";
  if (look.share([SEED.trees]) >= 0.45) return "wood";
  if (look.share([SEED.rock, SEED.face, SEED.stone]) >= 0.25) return "rock";
  if (look.share([SEED.marsh]) >= 0.25) return "marsh";
  if (look.share([SEED.sand]) >= 0.25) return "sand";
  return "open";
}

/** Which way a site lies from the square, as a word that may go before a place. */
function wayOf(p: Parcel, square: { readonly x: number; readonly y: number }): string {
  const [dx, dy] = [p.cut.x - square.x, p.cut.y - square.y];
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "East" : "West") : dy >= 0 ? "South" : "North";
}

/** The list turned to start where the site's own number says. */
const turned = (list: readonly string[], by: number): string[] =>
  list.map((_, k) => list[(k + by) % list.length] ?? "");

/** The names a site may have, the one it should have first. */
function namesFor(character: Character, way: string, site: number): string[] {
  const words = WORDS[character];
  const salt = (k: number): number => hashU(site, k, SITE_NAMES_VERSION);
  const places = turned(words.places, salt(1) % words.places.length);
  const before = turned([...words.before, way], salt(2) % (words.before.length + 1));
  const two = before.flatMap((b, i) => places.map((_, j) => `${b} ${places[(i + j) % places.length] ?? ""}`));
  const three = turned(QUALITIES, salt(3) % QUALITIES.length).flatMap((q) =>
    before.filter((b) => b !== q).flatMap((b) => places.map((place) => `${q} ${b} ${place}`)),
  );
  return [...two, ...three];
}

/** Names already the guild land's, which no site may have. */
const GUILD_NAMES = new Set(LAND.plots.map((p) => p.name.toLowerCase()));

/**
 * The names of a group of a town's sites by id (all its home sites, or all the larger sites round it),
 * each unique among them: the nearest the square named first. The same group, map and square give the
 * same names, on Leaf and on every page.
 */
export function siteNames(
  sites: readonly Parcel[],
  square: { readonly x: number; readonly y: number },
  map: NamesMap,
): Map<number, string> {
  const steps = siteNamesSteps(sites, square, map);
  for (;;) {
    const step = steps.next();
    if (step.done === true) return step.value;
  }
}

/**
 * The same names as `siteNames`, one site a step, the nearest the square first, each written into
 * `into` as it is made: for a page that makes them a few a frame (`map/country.ts`), and draws those
 * made so far. Gives back `into`, whole, at the end.
 */
export function* siteNamesSteps(
  sites: readonly Parcel[],
  square: { readonly x: number; readonly y: number },
  map: NamesMap,
  into: Map<number, string> = new Map(),
): Generator<void, Map<number, string>> {
  const far = (p: Parcel): number => Math.hypot(p.cut.x - square.x, p.cut.y - square.y);
  const taken = new Set(GUILD_NAMES);
  for (const p of sites.toSorted((a, b) => far(a) - far(b) || a.n - b.n)) {
    const name = namesFor(characterOf(map, p), wayOf(p, square), p.n).find((n) => !taken.has(n.toLowerCase()));
    if (name === undefined) throw new Error(`No name is left for site ${p.n}.`);
    taken.add(name.toLowerCase());
    into.set(p.n, name);
    yield;
  }
  return into;
}
