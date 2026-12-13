/**
 * The towns' orders, as data (`towns.ts` draws them): how large an order is for the guild's active yards, its mix,
 * what it pays, the most one member may give of it, and the goods each kind of town asks for first. One place, so
 * the numbers are read and changed together.
 */
export const TOWN_ORDERS = {
  /** The most of each good of an order one member may give: a quarter, so it takes four members to fill one (every member of a smaller guild). */
  capShare: 0.25,
  /** The mix's parts, largest first: three goods, 3 : 2 : 1. */
  parts: [3, 2, 1],
  /** Minutes of what a yard of its tier makes (`madePerMinute`) each active yard puts into an order's size, split among its goods by their parts. */
  minutesPerYard: 20,
  /** The least worth an order has (each good's `worth` times how many), however few yards are active. */
  leastWorth: 300,
  /** The most of one good an order asks for. */
  mostEach: 1_000_000,
  /** Days since its owner last played that a yard still counts as active. */
  activeDays: 7,
  /** Coins paid among the members who gave, when an order fills, for each unit of its worth. */
  payPerWorth: 2,
  /** Hours an order is open before a member may give past their share: then anyone may give whatever is still wanted. */
  shareHours: 6,
  /** The goods an order may ask for: worth at least this, and no more than this (no capstones, no raw stuff). */
  leastGoodWorth: 0.3,
  mostGoodWorth: 16,
  /** Its amounts are whole tens. */
  step: 10,
  /** The goods each kind of town asks for first, where the guild can make them: one of these leads its mix. */
  likes: {
    capital: ["frame", "lantern", "brass", "gear"],
    harbour: ["glass", "pot", "oil", "pipe"],
    crossing: ["brick", "ingot", "tool", "wire"],
    hills: ["ingot", "tool", "gear", "engine"],
    "wood-edge": ["plank", "hamper", "timber", "varnish"],
    open: ["pot", "hamper", "shell", "feed"],
  } as Readonly<Record<string, readonly string[]>>,
} as const;

/**
 * What each kind of town builds for ever (`towns.ts`), as data: the goods it buys past its order's gifts at `pays` times
 * what the depot pays for them. Roads in the capital and the crossings, signals in the wood edges and the open towns,
 * hulls in the harbours, bridges in the hills. No quota and no end: a town takes every one it is sent.
 */
export const TOWN_BUILDS = {
  /** What a good a town builds with sells for there, in times what the depot pays for it. */
  pays: 2,
  builds: {
    capital: ["tarmac", "sleeper", "varnish"],
    crossing: ["tarmac", "sleeper", "varnish"],
    "wood-edge": ["lattice", "dish"],
    open: ["lattice", "dish"],
    harbour: ["hull", "steelhull"],
    hills: ["girder", "turbine"],
  } as Readonly<Record<string, readonly string[]>>,
} as const;
