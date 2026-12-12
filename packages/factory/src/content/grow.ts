/**
 * What a piece that grows a thing from itself does (`GROW`, tier 7's grower): a run takes 1 of each of
 * `takes` and gives `gives`, after `ticks` of work at grade 1; every `extraEvery`th run gives 2. So a
 * grower gives 2 star crystals for every 1 it takes, with 1 crystal feed: 1 of every 2 must go back
 * into it, and the other is the yard's. Until 12-12 it gave 2 only every second run.
 */
import type { KindName } from "../kinds/list.ts";
import type { ItemName } from "./items.ts";

export interface GrowInfo {
  readonly by: KindName;
  /** What one run takes, 1 of each: what it grows among them. */
  readonly takes: readonly ItemName[];
  readonly ticks: number;
  readonly gives: ItemName;
  /** Every so many runs, one gives 2. */
  readonly extraEvery: number;
  /** How many of each of `takes` it holds at most. */
  readonly holds: number;
}

export const GROW: GrowInfo = {
  by: "grower",
  takes: ["crystal", "feed"],
  ticks: 60,
  gives: "crystal",
  extraEvery: 1,
  holds: 4,
};
