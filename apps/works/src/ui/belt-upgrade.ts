/**
 * Upgrade belts, beside Select's Upgrade on the line over the dock (`dock.ts`): Upgrade for the belts
 * alone. The belts are the kinds the rules say carry a thing across their tile (`CARRIES`): belts,
 * splitters, joiners, sorters and tunnels. It sends Leaf the same command as Upgrade,
 * `{ do: "upgrade", tiles, price }`, with only the tiles of the belts marked that can be raised (with
 * nothing marked, Upgrade all belts: of every belt in the yard), each to the highest grade the yard
 * may build of its kind, all or none, for the rules' price of those tiles. It is offered where
 * Upgrade is, behind the same research, and only while a belt there can be raised; short of Coins it
 * is drawn off and says how short when pressed, and otherwise it asks to be pressed again, as
 * Upgrade does. Raising to a grade below the highest is the rules' to add, not the page's.
 */
import { CARRIES, isGraded, tilesOf, upgradePrice, type Yard } from "@sequoia-leaf/factory";
import { amount, asking, asksAgain, pressedTwice, type Spend } from "@sequoia-leaf/kit/dom.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { digest } from "../plans.ts";
import { handSession, type Mark, pressKey, S, toolHooks } from "../state.ts";
import { raising, upgradeMark } from "../tools.ts";
import { coins } from "../yard.ts";
import { button } from "./parts.ts";

/** Whether a kind is one Upgrade belts raises: a carrier with grades. */
export const isBelt = (k: number): boolean => CARRIES[k] === 1 && isGraded(k);

/** Upgrade belts as the line over the dock prints it: for the whole yard or the area marked, its price, whether it asks to be pressed again, and how many Coins short the purse is. */
export interface BeltUpgrade {
  readonly all: boolean;
  readonly cost: number;
  readonly asking: boolean;
  readonly short: number;
}

/** Select's Upgrade with Upgrade belts beside it: nothing, where there is no Upgrade. */
export type Belted<U> = U & { readonly belts: BeltUpgrade | null };

/** The tiles of every belt in the area. The rules price only those that can be raised. */
function beltTiles(area: Mark | null): number[] {
  const belts = area?.pieces.filter((p) => isBelt(p.kind)) ?? [];
  return tilesOf(S.world, belts);
}

/** What raising every belt marked (with `all`, in the yard) to the highest grade the yard may build costs: 0 where none can be raised. */
export const beltsCost = (all: boolean): number => upgradePrice(S.world, beltTiles(raising(all)));

// Select refreshes on every tile the pointer crosses. Only a command, new research
// or a different selection changes the two prices. A press still asks the rules afresh.
const prices = new WeakMap<Yard | Mark, { yard: Yard; rev: number; cost: number; belts: number }>();
export function upgradePrices(mark: Mark | null): { cost: number; belts: number } {
  const yard = S.world;
  const key = mark ?? yard;
  const kept = prices.get(key);
  if (kept?.yard === yard && kept.rev === yard.rev) return kept;
  const area = raising(mark === null);
  const cost = area ? upgradePrice(yard, area.tiles) : 0;
  const belts = cost > 0 ? upgradePrice(yard, beltTiles(area)) : 0;
  const next = { yard, rev: yard.rev, cost, belts };
  prices.set(key, next);
  return next;
}

/** What Upgrade belts' press waiting for a second spends on: the belts of the whole yard, or of the area marked, at their price. */
const beltsKey = (all: boolean, cost: number): Spend =>
  pressKey(all ? "upgrade-all-belts" : `upgrade-belts:${digest(S.mark?.tiles ?? [])}`, cost);

/** Upgrade belts beside Select's Upgrade (`u`, for the whole yard or the area marked), where one of the belts can be raised. */
export function belted<U extends { readonly all: boolean }>(u: U, cost: number): Belted<U> {
  const belts =
    cost > 0 ? { all: u.all, cost, asking: asking(beltsKey(u.all, cost)), short: Math.max(0, cost - coins()) } : null;
  return { ...u, belts };
}

/** Upgrade belts pressed, weighed against the purse now: short, the rules say by how much; else it asks twice. */
export function pressBelts(all: boolean): void {
  const cost = beltsCost(all);
  if (cost > coins() || pressedTwice(handSession(), beltsKey(all, cost), () => toolHooks.changed()))
    upgradeMark(all, isBelt);
}

/** Upgrade belts' button, beside Upgrade's and drawn as it is: none where no belt can be raised. */
export function beltsButton(u: BeltUpgrade | null): HTMLElement[] {
  if (u === null) return [];
  const name = u.all ? "Upgrade all belts" : "Upgrade belts";
  const b = button(
    u.short > 0 ? "sm off" : u.asking ? "sm asking" : "sm",
    [asksAgain(beltsKey(u.all, u.cost), [name, amount("coin", u.cost)], "Press again")],
    () => pressBelts(u.all),
  );
  b.dataset.act = u.all ? "upgrade-all-belts" : "upgrade-belts";
  tip(
    b,
    name,
    `Raises the belts, splitters, joiners, sorters and tunnels ${u.all ? "in your yard" : "marked"} to the highest grade you can build. Nothing else changes.`,
  );
  return [b];
}
