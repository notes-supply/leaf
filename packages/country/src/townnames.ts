/**
 * A town's name, as its sites' are named (`sitenames.ts`): made from what the town is and where it
 * lies, one word, unique in the country, and the same for good. What it is is its kind in the plan
 * (`Town.kind`), which already says its water and its ground: a harbour by the sea, a crossing where a
 * river runs by, the foot of the hills, a wood's edge, or open country. Where it lies is its way from
 * the capital, which may go before a place ("Westhaven"). The capital is Guild Town, always.
 *
 * Which words a town tries first is its own (its number, salted with `TOWN_NAMES_VERSION`, so a new
 * version is new names), and the towns take their names in turn, the nearest the capital first, a
 * name taken already giving way to the next: "Salthaven", "Oakford", "Birchwood", "Highfell",
 * "Barleyton".
 */
import { hashU } from "@sequoia-leaf/core/plane.ts";
import type { Town, TownKind } from "@sequoia-leaf/land";

/** The version every name is made under: a new one renames every town but the capital. */
export const TOWN_NAMES_VERSION = 1;

/** The capital's name, whatever the version. */
export const CAPITAL_NAME = "Guild Town";

/** The words a kind of town's names are made of: what goes before, and the place it ends in. */
const WORDS: Readonly<
  Record<Exclude<TownKind, "metropolis">, { readonly before: readonly string[]; readonly places: readonly string[] }>
> = {
  harbour: {
    before: ["Salt", "Gull", "Shell", "Tide", "Herring", "Kelp", "Sea", "Storm", "Pebble", "Sand"],
    places: ["haven", "mouth", "port", "wick", "cove"],
  },
  crossing: {
    before: ["Oak", "Stone", "Mill", "Swan", "Ash", "Willow", "Elder", "Reed", "Alder", "Otter"],
    places: ["ford", "bridge", "bourne", "brook", "ferry"],
  },
  "wood-edge": {
    before: ["Oak", "Ash", "Elm", "Birch", "Holly", "Hazel", "Rowan", "Beech", "Yew", "Fern", "Bramble"],
    places: ["hurst", "holt", "wood", "ley", "shaw"],
  },
  hills: {
    before: ["High", "Stone", "Grey", "Raven", "Hawk", "Thorn", "Wind", "Crow", "Black", "Kestrel"],
    places: ["fell", "tor", "ridge", "crag", "don"],
  },
  open: {
    before: ["Barley", "Corn", "Green", "Long", "Broad", "Fair", "Thistle", "Clover", "Wheat", "Ox"],
    places: ["ton", "by", "ham", "field", "worth", "stead"],
  },
};

/** Words that go before a name taken already in every other way. */
const AGAIN = ["Upper", "Nether", "Little", "Great"];

/** Which way a town lies from the capital, as a word that may go before a place. */
function wayOf(t: Town, capital: Town): string {
  const [dx, dy] = [t.x - capital.x, t.y - capital.y];
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "East" : "West") : dy >= 0 ? "South" : "North";
}

/** The list turned to start where the town's own number says. */
const turned = (list: readonly string[], by: number): string[] =>
  list.map((_, k) => list[(k + by) % list.length] ?? "");

/** The names a town may have, the one it should have first. */
function namesFor(t: Town, capital: Town): string[] {
  const words = WORDS[t.kind === "metropolis" ? "open" : t.kind];
  const salt = (k: number): number => hashU(t.id, k, TOWN_NAMES_VERSION);
  const places = turned(words.places, salt(1) % words.places.length);
  const before = turned([...words.before, wayOf(t, capital)], salt(2) % (words.before.length + 1));
  // A word and a place that meet on the same letters ("Winddon", "Ashshaw") read badly, and are left out.
  const one = before.flatMap((b, i) =>
    places.flatMap((_, j) => {
      const place = places[(i + j) % places.length] ?? "";
      const meet = b.toLowerCase().endsWith(place.slice(0, 1)) || b.toLowerCase().endsWith(place.slice(0, 2));
      return meet ? [] : [`${b}${place}`];
    }),
  );
  return [...one, ...AGAIN.flatMap((a) => one.map((n) => `${a} ${n}`))];
}

/**
 * The names of a country's towns by number, each unique among them: the capital (the metropolis) is
 * Guild Town, and the rest named nearest it first. The same towns give the same names, on Leaf and on
 * every page.
 */
export function townNames(towns: readonly Town[]): Map<number, string> {
  const capital = towns.find((t) => t.kind === "metropolis") ?? towns[0];
  const names = new Map<number, string>();
  if (capital === undefined) return names;
  const far = (t: Town): number => Math.hypot(t.x - capital.x, t.y - capital.y);
  const taken = new Set([CAPITAL_NAME.toLowerCase()]);
  names.set(capital.id, CAPITAL_NAME);
  for (const t of towns.filter((x) => x !== capital).toSorted((a, b) => far(a) - far(b) || a.id - b.id)) {
    const name = namesFor(t, capital).find((n) => !taken.has(n.toLowerCase()));
    if (name === undefined) throw new Error(`No name is left for town ${t.id}.`);
    taken.add(name.toLowerCase());
    names.set(t.id, name);
  }
  return names;
}
