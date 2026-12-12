/**
 * What a launch pad launches (tier 8, `ROCKETS`): each rocket's hull sections, rocket fuel and load,
 * the charged cells it must hold all at once, the thing a launch of it counts as reaching the depot,
 * the kinds of launch it counts toward (`LAUNCH_KINDS`), and the thing a pad set to it keeps
 * (`sets`). A new pad is set to the first. The test rocket and the rocket come with the pad
 * (`withPad`); a pad may be set to each of the four after them once the research that names it is
 * known (tier 10, `Unlocks.rockets`), and they take steel hulls where those two take hull sections.
 *
 * The yard keeps, for each kind of launch, its launches ever and its launches spent, and a level of
 * each track of endless research (`TRACK_IDS`, what each gives in `content/tracks.ts`): fifteen numbers
 * (`launches.ts`).
 */
import type { ItemName, Wants } from "./items.ts";

/** The kinds of launch a yard counts: every rocket's but the test rocket's counts as `any`, and one with a load or heavy as its own too. */
export const LAUNCH_KINDS = ["any", "wire", "road", "dish", "heavy"] as const;
export type LaunchKind = (typeof LAUNCH_KINDS)[number];

/** The tracks of endless research, each a level the yard keeps, in the order kept and checked: what a level costs and gives is `content/tracks.ts`. */
export const TRACK_IDS = ["sidings", "flywheel", "nights", "crates", "mainspring"] as const;
export type TrackId = (typeof TRACK_IDS)[number];

/** A launch pad takes no charged cell while it holds this many plain cells: those that lost their last bar in it. */
export const CLOGGED = 1000;
/** A launch pad lets a plain cell out by its front once in so many ticks: 300 a minute at most. */
export const LETS_OUT_EVERY = 2;

export interface RocketInfo {
  readonly id: string;
  /** Its name on the pad's card. */
  readonly name: string;
  /** What it takes beside its charged cells, each held up to so many: hull sections, rocket fuel and any load. */
  readonly parts: Wants;
  /** The charged cells it must hold at once. */
  readonly cells: number;
  /** What a launch of it counts as reaching the depot. */
  readonly counts: ItemName;
  readonly kinds: readonly LaunchKind[];
  /**
   * What a pad set to it keeps (`Yard.set`), which names it on the wire: the thing it counts as, but
   * for the three rockets with a load, which count as a rocket, as the plain one does, and so are
   * each kept as the first thing of their load.
   */
  readonly sets: ItemName;
  /** Whether it comes with the pad; one that does not is chosen only once a research names it (`Unlocks.rockets`). */
  readonly withPad: boolean;
}

export const ROCKETS: readonly RocketInfo[] = [
  {
    id: "test",
    name: "Test rocket",
    parts: { hull: 60, fuel: 240 },
    cells: 100,
    counts: "testrocket",
    kinds: [],
    sets: "testrocket",
    withPad: true,
  },
  {
    id: "plain",
    name: "Rocket",
    parts: { hull: 900, fuel: 3600 },
    cells: 1000,
    counts: "rocket",
    kinds: ["any"],
    sets: "rocket",
    withPad: true,
  },
  {
    id: "wire",
    name: "Telegraph rocket",
    parts: { steelhull: 900, fuel: 3600, telegraph: 600, lights: 600 },
    cells: 1000,
    counts: "rocket",
    kinds: ["any", "wire"],
    sets: "telegraph",
    withPad: false,
  },
  {
    id: "road",
    name: "Road rocket",
    parts: { steelhull: 900, fuel: 3600, tarmac: 1500, sleeper: 1500, varnish: 1500 },
    cells: 1000,
    counts: "rocket",
    kinds: ["any", "road"],
    sets: "tarmac",
    withPad: false,
  },
  {
    id: "dish",
    name: "Dish rocket",
    parts: { steelhull: 900, fuel: 3600, dish: 300, lattice: 1500 },
    cells: 1000,
    counts: "rocket",
    kinds: ["any", "dish"],
    sets: "dish",
    withPad: false,
  },
  {
    id: "heavy",
    name: "Heavy rocket",
    parts: { steelhull: 2000, fuel: 8000 },
    cells: 2500,
    counts: "heavyrocket",
    kinds: ["any", "heavy"],
    sets: "heavyrocket",
    withPad: false,
  },
];
