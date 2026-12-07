/**
 * What an outpost's land would bring a player, in their own numbers (`docs/COUNTRY.md` 10): for each
 * of its town's two things, what their yards dig of it a minute now (its tiles on the plots they own,
 * at the highest grade of gatherer they may build, `gathers`), what their tier's goals want of it a
 * minute (`wantedPerMinute`), and what the land holds as they would dig it: the tiles by the house,
 * which come with the claim, and what those give a minute; and the tiles on the land's other plots,
 * which they would buy and clear, with what one gives where the home is short. Where the home already
 * digs more than the tier wants, that comes first and plainly. The offer prints these lines as they
 * are given: "Star crystal: your home digs 26 a minute; tier 7 wants 184. This land: 4 tiles by the
 * house (3.2 a minute) and 640 more to clear; a tile gives 0.8 a minute with a grade III gatherer." and
 * "Stone: your home digs 640 a minute; tier 7 wants 89. Your home already digs more stone than tier 7
 * wants. This land: 4 tiles by the house (320 a minute) and 2,294 more to clear." Where nothing wants a
 * thing before a later tier, it says so; before tier 5, whose lengths are not pitched, when it is
 * first wanted (`FIRST_WANTED`).
 */
import { aMinute, whole } from "@sequoia-leaf/core";

import { type Land, plotNamed, YARD_PLOT } from "./land.ts";
import { yardsOf } from "./outposts.ts";
import { FIRST_WANTED, gathers, wantedPerMinute } from "./planner.ts";
import { GATHERING, type Item, ITEM_INFO, itemNamed, NONE } from "./tables.ts";
import { numeral } from "./unlocks.ts";
import type { Yard } from "./yard.ts";

/**
 * A thing as an outpost's offer weighs it: a minute of it dug now, wanted by the tier (none before
 * tier 5), first wanted at; what one tile gives a minute at the player's grade of gatherer; and the
 * land's tiles of it by the house, and on its other plots, to clear.
 */
export interface Worth {
  readonly item: Item;
  readonly dig: number;
  readonly want: number | null;
  readonly first: number | null;
  readonly grade: number;
  readonly rate: number;
  readonly house: number;
  readonly clear: number;
}

/** Tiles of a thing on a yard's own plots. */
function ownedTiles(y: Yard, n: Item): number {
  const owned = new Set<number>(y.plots);
  let tiles = 0;
  for (let i = 0; i < y.land.deposit.length; i++)
    if (y.land.deposit[i] === n && owned.has(y.land.plot[i] ?? NONE)) tiles++;
  return tiles;
}

/** Tiles of a thing on a land's plot `p` (by the house), and on its other plots. */
function landTiles(land: Land, n: Item, p: number): { house: number; clear: number } {
  let [house, clear] = [0, 0];
  for (let i = 0; i < land.deposit.length; i++) {
    if (land.deposit[i] !== n || land.plot[i] === NONE) continue;
    if (land.plot[i] === p) house++;
    else clear++;
  }
  return { house, clear };
}

/** What a land would bring a player of a thing (`Worth`), at their tier and grade of gatherer. */
export function worthOf(home: Yard, land: Land, n: Item): Worth {
  const grade = home.open.kinds[GATHERING] ?? 0;
  const rate = gathers(n, grade);
  const dug = yardsOf(home).reduce((sum, y) => sum + ownedTiles(y, n), 0);
  return {
    item: n,
    dig: dug * rate,
    want: wantedPerMinute(home.open.tier, n),
    first: FIRST_WANTED[n] ?? null,
    grade,
    rate,
    ...landTiles(land, n, plotNamed(land, YARD_PLOT) ?? NONE),
  };
}

/** A thing's line when the page knows nothing of the player: when it is first wanted. */
export function firstWantedWords(n: Item): string {
  const name = ITEM_INFO[n]?.name ?? "";
  const first = FIRST_WANTED[n] ?? null;
  return first === null ? `${name}: nothing wants it.` : `${name}: first wanted at tier ${first}.`;
}

/** Tiles as the offer says them: "1 tile", "2,294 tiles". */
const tiles = (n: number): string => (n === 1 ? "1 tile" : `${whole(n)} tiles`);

/**
 * What a land holds of a thing, as the player would dig it: the tiles by the house and what they give
 * a minute, and the tiles left to clear; with what one of those gives (`perTile`) where the player is
 * short of it.
 */
function holdsWords(w: Worth, perTile: boolean): string {
  if (w.house + w.clear === 0) return "This land has none.";
  const house = w.house > 0 ? [`${tiles(w.house)} by the house (${aMinute(w.house * w.rate)})`] : [];
  const clear = w.clear > 0 ? [w.house > 0 ? `${whole(w.clear)} more to clear` : `${tiles(w.clear)} to clear`] : [];
  const one =
    perTile && w.clear > 0 && w.rate > 0
      ? `; a tile gives ${aMinute(w.rate)} with a grade ${numeral(w.grade)} gatherer`
      : "";
  return `This land: ${[...house, ...clear].join(" and ")}${one}.`;
}

/** A thing's line in an outpost's offer, in the player's own numbers (`worthOf`). */
export function worthWords(home: Yard, w: Worth): string {
  const name = ITEM_INFO[w.item]?.name ?? "";
  const yards = home.outposts.length > 0;
  const digs = `${name}: ${yards ? "your yards dig" : "your home digs"} ${w.dig > 0 ? aMinute(w.dig) : "0"}`;
  const tier = home.open.tier;
  if (w.first === null) return `${digs}; nothing wants it.`;
  if (w.first > tier) return `${digs}; nothing wants it before tier ${w.first}.`;
  if (w.want === null) return `${digs}; first wanted at tier ${w.first}. ${holdsWords(w, true)}`;
  // Enough already: said first, so that nobody pays for an outpost for a thing they have.
  const enough = Math.round(w.want) > 0 && w.dig >= w.want;
  const already = enough
    ? ` ${yards ? "Your yards already dig" : "Your home already digs"} more ${name.toLowerCase()} than tier ${tier} wants.`
    : "";
  return `${digs}; tier ${tier} wants ${whole(w.want)}.${already} ${holdsWords(w, !enough)}`;
}

/** An outpost's offer's lines for its town's two things (`things`, by name), one each, in the player's own numbers. */
export function outpostWords(home: Yard, land: Land, things: readonly string[]): string[] {
  return things.flatMap((name) => {
    const n = itemNamed(name);
    return n === null ? [] : [worthWords(home, worthOf(home, land, n))];
  });
}
