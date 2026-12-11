/**
 * Every number that tunes Critters, in one table: rates, odds, prices, the level curve, walk lengths and
 * caps. Prices are in Coins; nothing here is Leaf, and nothing in this game is ever bought with Leaf.
 */
import type { Rarity } from "@sequoia-leaf/raid/content/catalog.ts";

const MINUTE = 60_000;

/** Commonest first, the pulls' own ladder: a weight or a percentage for each rung. */
type ByRarity = Readonly<Record<Rarity, number>>;

export const NUMBERS = {
  /** Critters in a party, at most. */
  party: 6,
  /** Critters a hollow holds, at most: a throw at a full hollow is refused. */
  hollow: 300,
  /** Sightings that wait at once, at most: a fight won past it pays its xp and leaves no sighting. */
  sightings: 12,
  /** Throws a sighting takes before it slips away. */
  throws: 3,

  walk: {
    /** The lengths a walk may be, in minutes. */
    minutes: [15, 60, 240, 480],
    /** A walk is cut into stretches this long; each holds one meeting, at a moment its dice pick. */
    stretch: 10 * MINUTE,
    /** Sap a walk may carry. */
    sap: 10,
    /** Coins a walk brings home for each fight won. */
    coinsPerWin: 10,
    /** Wild critters met at once. */
    foes: { least: 1, most: 3 },
    /** How often a critter of each rarity is the one met, by weight among those living there. */
    met: { Leafkin: 40, Sapling: 25, Sprite: 15, Dryad: 8, Druid: 5, Treant: 2, Yggdrasil: 1 } satisfies ByRarity,
    /** The chance a stretch also finds something, and what, by weight. */
    find: { chance: 0.12, what: { clay: 45, glass: 20, sap: 20, honey: 12, amber: 3 } },
  },

  catch: {
    /** Percent a clay jar catches, by rarity; Dryad and Druid share the mid rung, Treant and Yggdrasil the top. */
    base: { Leafkin: 70, Sapling: 45, Sprite: 25, Dryad: 12, Druid: 12, Treant: 5, Yggdrasil: 5 } satisfies ByRarity,
    /** What each jar multiplies the base by. */
    jar: { clay: 1, glass: 1.5, amber: 2.5 },
    /** Points honey adds to a throw. */
    honey: 15,
    /** Points added for each throw that species has slipped from this player before; cleared when one is caught. */
    slipped: 5,
    /** The chance a sighting is moonlit. */
    moonlit: 1 / 256,
  },

  /** Clay jars come back by themselves, one every `every`, up to `most`. */
  clay: { every: 20 * MINUTE, most: 24 },
  /** What is sold, in Coins each. Clay is never sold: it comes back by itself. */
  prices: { glass: 150, amber: 600, sap: 80, honey: 200 },
  /** The most of one thing bought at once, and the most of any one thing a bag holds. */
  buy: 99,
  bag: 999,
  /** A new player's bag. */
  start: { clay: 10, glass: 0, amber: 0, sap: 3, honey: 1 },
  /** The level a starter comes at: a little above the first place's, so a first walk is mostly won. */
  starterLevel: 3,

  levels: {
    most: 40,
    /** Xp to reach level L from level 1: `a` times (L - 1) to the power `b`. */
    curve: { a: 8, b: 2.4 },
    /** Xp a fight won pays the party, shared evenly, for each level of each critter beaten. */
    perFoeLevel: 6,
  },

  fight: {
    /** A critter's strength grows by this much of its level-1 self for each level (`strengthOf`). */
    growth: 0.09,
    /**
     * The wild side's might (the raid's percent on health, attack and power) is `even` times the party's size
     * over the wild count, to the power `spread`, then `deeper` more at the top level, growing with the wild
     * critters' level past 1 to the power `bend` (`wildMight`). Tuned on the game's species with
     * `tools/cost.ts`: a level-40 party wins about half at level 40 and nearly all at 30, a place at its own level
     * a little more than half.
     */
    even: 102,
    spread: 0.84,
    deeper: 0.07,
    bend: 3,
  },

  match: {
    /** Critters a party needs before Leaf keeps it for others to meet, and before it can fight a match. */
    least: 3,
    /**
     * A critter's strength is `unit` at level 1 and grows as its fight scale to the power `power` (52 at level 40); a
     * party's is the sum. Fitted with `tools/cost.ts` so parties of 3 to 6 of one strength win about half against
     * each other.
     */
    strength: { unit: 10, power: 1.1 },
    /**
     * A party meets parties of its own size within a band this wide of strength (`bandOf`): a size's floor and cap
     * fall inside bands, where one of mixed sizes would be anything but even.
     */
    band: 30,
    /**
     * Elo: a new player's rating, the most one match moves it (`k`), and the gap that makes a win ten times as
     * likely (`scale`). A win moves it up by `k` times the chance it was a loss, so more for an upset.
     */
    rating: { start: 1000, k: 32, scale: 400 },
    /** Rated matches a UTC day that pay xp; past it a match moves the rating only. A cap: nothing is lost by missing a day. */
    paidADay: 10,
    /** What a lost or drawn match pays of a won one's xp. */
    lostShare: 0.5,
    /** Matches the view keeps, newest last. */
    shown: 10,
  },

  /** The most graphemes a nickname holds. */
  name: 20,
} as const;
