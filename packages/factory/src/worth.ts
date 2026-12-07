/**
 * What an outpost's land would bring a player, in their own numbers (`docs/COUNTRY.md` 10): for each
 * of its town's two things, what their yards dig of it a minute now (its tiles on the plots they own,
 * at the highest grade of gatherer they may build, `gathers`), what their tier's goals want of it a
 * minute (`wantedPerMinute`), and what the land would add (its tiles by the house, and on every plot,
 * at the same grade). The offer prints these lines as they are given: "Star crystal: your home digs
 * 26 a minute; tier 7 wants 184. This land: 3 by the house, up to 512 more." Where nothing wants a
 * thing before a later tier, it says so; before tier 5, whose lengths are not pitched, when it is
 * first wanted (`FIRST_WANTED`).
 */
import { num } from "@sequoia-leaf/core";

import { type Land, plotNamed, YARD_PLOT } from "./land.ts";
import { yardsOf } from "./outposts.ts";
import { FIRST_WANTED, gathers, wantedPerMinute } from "./planner.ts";
import { GATHERING, type Item, ITEM_INFO, itemNamed, NONE } from "./tables.ts";
import type { Yard } from "./yard.ts";

/** A thing as an outpost's offer weighs it: a minute of it dug now, wanted by the tier (none before tier 5), and the land's by the house and on every plot. */
export interface Worth {
  readonly item: Item;
  readonly dig: number;
  readonly want: number | null;
  readonly first: number | null;
  readonly house: number;
  readonly land: number;
}

/** Tiles of a thing on a yard's own plots. */
function ownedTiles(y: Yard, n: Item): number {
  const owned = new Set<number>(y.plots);
  let tiles = 0;
  for (let i = 0; i < y.land.deposit.length; i++)
    if (y.land.deposit[i] === n && owned.has(y.land.plot[i] ?? NONE)) tiles++;
  return tiles;
}

/** Tiles of a thing on a land's plot `p` (by the house), and on every plot. */
function landTiles(land: Land, n: Item, p: number): { house: number; land: number } {
  let [house, all] = [0, 0];
  for (let i = 0; i < land.deposit.length; i++) {
    if (land.deposit[i] !== n || land.plot[i] === NONE) continue;
    all++;
    if (land.plot[i] === p) house++;
  }
  return { house, land: all };
}

/** What a land would bring a player of a thing (`Worth`), at their tier and grade of gatherer. */
export function worthOf(home: Yard, land: Land, n: Item): Worth {
  const rate = gathers(n, home.open.kinds[GATHERING] ?? 0);
  const dug = yardsOf(home).reduce((sum, y) => sum + ownedTiles(y, n), 0);
  const tiles = landTiles(land, n, plotNamed(land, YARD_PLOT) ?? NONE);
  return {
    item: n,
    dig: dug * rate,
    want: wantedPerMinute(home.open.tier, n),
    first: FIRST_WANTED[n] ?? null,
    house: tiles.house * rate,
    land: tiles.land * rate,
  };
}

/** A number of a minute as the offer says it: whole, thousands set apart. */
const whole = (v: number): string => num(Math.round(v));

/** A thing's line when the page knows nothing of the player: when it is first wanted. */
export function firstWantedWords(n: Item): string {
  const name = ITEM_INFO[n]?.name ?? "";
  const first = FIRST_WANTED[n] ?? null;
  return first === null ? `${name}: nothing wants it.` : `${name}: first wanted at tier ${first}.`;
}

/** A thing's line in an outpost's offer, in the player's own numbers (`worthOf`). */
export function worthWords(home: Yard, w: Worth): string {
  const name = ITEM_INFO[w.item]?.name ?? "";
  const who = home.outposts.length > 0 ? "your yards dig" : "your home digs";
  const digs = `${name}: ${who} ${whole(w.dig)}${Math.round(w.dig) > 0 ? " a minute" : ""}`;
  const tier = home.open.tier;
  if (w.first === null) return `${digs}; nothing wants it.`;
  if (w.first > tier) return `${digs}; nothing wants it before tier ${w.first}.`;
  const adds = `This land: ${whole(w.house)} by the house, up to ${whole(w.land)} more.`;
  if (w.want === null) return `${digs}; first wanted at tier ${w.first}. ${adds}`;
  return `${digs}; tier ${tier} wants ${whole(w.want)}. ${adds}`;
}

/** An outpost's offer's lines for its town's two things (`things`, by name), one each, in the player's own numbers. */
export function outpostWords(home: Yard, land: Land, things: readonly string[]): string[] {
  return things.flatMap((name) => {
    const n = itemNamed(name);
    return n === null ? [] : [worthWords(home, worthOf(home, land, n))];
  });
}
