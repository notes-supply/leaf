/**
 * Endless research (tier 10): tracks, each fed by one kind of launch (`LAUNCH_KINDS`), each raising
 * one number the yard already has (`Open`). Raising a track a level spends launches of its kind, as
 * many as the level it rises to: level 1 costs 1, level 2 two more, level n n more, n(n + 1) / 2 in
 * all. Each level adds 5% of the number the yard's own goals give it, rounded down, never compounded.
 * Two tracks add a fixed amount instead. Each level of Cart stops adds one stop, since 5% of a handful
 * rounds to zero. Each level of Overclock slots adds four slots (`clocks.ts`), even if the yard has none.
 *
 * Two tracks have a top level. Time away lengthens the time the yard runs after its owner leaves, and
 * every hour of that is an hour of ticks Leaf runs the yard for (`apps/api`, tending): it stops where
 * the longest time away is half as long again as the longest goal gives (60 hours to 90). Crate size stops
 * where a crate of the most any goal gives (`CRATE_MOST`) still counts in 16 bits (`Holders.count`).
 * The others cost Leaf nothing that grows (a cart stop is a piece like any other; power is a number;
 * an overclock slot is a count a clock command is checked against), so they have none.
 */
import type { LaunchKind, TrackId } from "./rockets.ts";

/** The numbers a track raises, by their names in `Open`. */
export type Raised = "stops" | "depot" | "away" | "crate" | "slots";

export interface TrackInfo {
  readonly id: TrackId;
  /** What it is called on the page. */
  readonly name: string;
  /** The kind of launch it spends. */
  readonly fed: LaunchKind;
  /** The number it raises. */
  readonly raises: Raised;
  /** What a level adds: so many per cent of the yard's own number, rounded down; or so many of it (`each`). */
  readonly step: { readonly percent: number } | { readonly each: number };
  /** The highest level it may reach, or null for none. */
  readonly top: number | null;
}

/** The tracks, in the order of `TRACK_IDS`, the order a yard keeps and checks their levels in. */
export const TRACKS: readonly TrackInfo[] = [
  { id: "sidings", name: "Cart stops", fed: "road", raises: "stops", step: { each: 1 }, top: null },
  { id: "flywheel", name: "Depot power", fed: "wire", raises: "depot", step: { percent: 5 }, top: null },
  { id: "nights", name: "Time away", fed: "dish", raises: "away", step: { percent: 5 }, top: 10 },
  { id: "crates", name: "Crate size", fed: "any", raises: "crate", step: { percent: 5 }, top: 200 },
  { id: "mainspring", name: "Overclock slots", fed: "heavy", raises: "slots", step: { each: 4 }, top: null },
];
