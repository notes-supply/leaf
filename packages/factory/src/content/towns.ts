import { CART_HOLDS } from "../kinds/rings.ts";

/** One full cart of any mix. Every order includes something made by a mill on the starting plot. */
export const TOWN_ORDERS = {
  goods: CART_HOLDS,
  /** A ceiling on the old guild-sized asks. Keep the order, every choice, every receipt and its Coin pot. */
  postedGoods: 5 * CART_HOLDS,
  coinsPerGood: 2,
  /** A solo order earns this fraction of a tier's research. Early yards save it for the Study. */
  researchPercent: 1,
  studyTier: 3,
  staples: ["plank", "brick", "ingot"],
  other: ["tool", "gear", "frame", "hamper", "shell", "glass", "pot", "timber"],
  likes: {
    capital: ["frame", "lantern", "brass", "gear"],
    harbour: ["glass", "pot", "oil", "pipe"],
    crossing: ["gear", "frame", "tool", "wire"],
    hills: ["tool", "gear", "engine", "pole"],
    "wood-edge": ["hamper", "timber", "varnish", "frame"],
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
