/**
 * A region opened from a seed, and the mark of its plan: Outworks' `game.ts` without its factory.
 * A region's land and plan are made under a `Game`: what the land is made of (`LandData`), what a
 * home parcel needs (`Needs`), and the plan's mark of the two. `STARTER` is the one the land is made
 * under (`starter.ts`).
 */
import { Land, LAND_VERSION } from "./land.ts";
import type { Needs } from "./parcels.ts";
import { PLAN_BYTES_VERSION } from "./plan-bytes.ts";
import { LAYOUT_VERSION, needsOf, Plan, type PlanBase, workBase } from "./plan.ts";
import { BUILDABLE, type LandData, STARTER_LAND } from "./starter.ts";
import type { WatersSent } from "./waters.ts";

/** What a region's land and plan are made under. */
export interface Game {
  /** What the land is made of: the ground of each of its parts, what every home parcel holds at least, and where each resource lies. */
  readonly land: LandData;
  /** What a home parcel needs (`needsOf`). */
  readonly needs: Needs;
  /**
   * A number that is another when the region's plan may be (`planMarkOf`), and only then: a part of
   * the plan is kept on disk and fetched by a page under it.
   */
  readonly planMark: number;
}

/** What a plan is worked out from, as text that is the same whenever all of it is: every number, and every name with its value, in the order of the names. */
function told(what: unknown): string {
  if (what instanceof Uint8Array) return `[${what.join(",")}]`;
  if (Array.isArray(what)) return `[${what.map(told).join(",")}]`;
  if (typeof what !== "object" || what === null) return JSON.stringify(what);
  const fields = Object.entries(what).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${fields.map(([name, value]) => `${name}:${told(value)}`).join(",")}}`;
}

/**
 * The plan's mark is 53 bits, as many as a whole number holds exactly, so it stays a number in a
 * path, a name and a message: a low half of 32 bits (`LOW`, two to the 32nd), and above it 21 bits
 * of a second hash (`HIGH`, two to the 21st). Whole numbers written out, so that the mark is the
 * same on every engine (`test/exact.test.ts`).
 */
const LOW = 4294967296;
const HIGH = 2097152;

/** A text's hash of 32 bits, by a multiplier: each letter mixed in and multiplied (FNV-1a, where the multiplier is its own). */
function hashed(text: string, from: number, by: number): number {
  let h = from;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), by);
  return h >>> 0;
}

/**
 * The plan's mark: another when anything a region's plan is worked out from is, and only then.
 * That is the land's version and the layout's (the code that works the land and the plan out, each
 * raised with what it makes: `test/land.test.ts`), how a part is written as bytes
 * (`PLAN_BYTES_VERSION`), what the content says the land is made of (`land`: its parts' grounds,
 * its resources and where they lie, what a home holds at least), and what a home parcel needs
 * (`needsOf`: which grounds may be built on). `openRegion` gives the land and the plan nothing
 * else of a game, so nothing else is in it: no recipe, no machine, no mechanic.
 *
 * A part is kept on disk (`cache.ts`) and fetched by a page (`/plan/<mark>/<seed>/<part>`) under
 * this mark, so a browser and a world keep what they have through every release that leaves the
 * plan as it was.
 *
 * It is 53 bits: two hashes of 32 bits of the same text, by different multipliers from different
 * beginnings, the second's low 21 bits above the first. A browser keeps a part for a year as one
 * that never changes, so two plans this game ever has must not share a mark while anybody still
 * holds a part of the older. Among n plans the chance that any two do is about n squared over
 * 2 to the 54th: one in eighteen thousand million for a thousand plans, where 31 bits (which this
 * was, as the game's mark is) gave one in four thousand. It is no secret and guards against
 * nobody: what it is made of is the game's own content.
 */
export function planMarkOf(
  land: LandData,
  needs: Needs,
  landVersion = LAND_VERSION,
  layoutVersion = LAYOUT_VERSION,
  bytesVersion = PLAN_BYTES_VERSION,
): number {
  const text = told([landVersion, layoutVersion, bytesVersion, land, needs]);
  const low = hashed(text, 2166136261, 16777619);
  const high = hashed(text, 0x9747b28c, 0x9e3779b1) % HIGH;
  return high * LOW + low;
}

/** What a region is made under, from what its land is made of and which grounds may be built on (1 where one may, by number). */
export function gameOf(land: LandData, buildable: Uint8Array): Game {
  const needs = needsOf(land, buildable);
  return { land, needs, planMark: planMarkOf(land, needs) };
}

/** The land's own (`starter.ts`). */
export const STARTER: Game = gameOf(STARTER_LAND, BUILDABLE);

export interface Region {
  readonly seed: number;
  readonly land: Land;
  readonly layout: Plan;
}

/**
 * How a region is opened: on the base of its plan given (else worked out from the seed, which is
 * dear), on its waters as the world sent them (else worked out from the seed, which is dear too),
 * and whether it works out the rest of its plan (the world's) or is given it a part at a time (a
 * page's).
 */
export interface Opening {
  readonly base?: PlanBase | ((land: Land) => PlanBase);
  readonly waters?: WatersSent | null;
  readonly works?: boolean;
}

/** Under what a game's land is made of. */
export function openRegion(game: Game, seed: number, how: Opening = {}): Region {
  const land = new Land(seed, game.land, how.waters ?? null);
  const base = how.base === undefined ? workBase(land) : typeof how.base === "function" ? how.base(land) : how.base;
  const needs = how.works === false ? null : game.needs;
  return { seed, land, layout: new Plan(land, base, needs) };
}
