/**
 * A plan of the whole yard (the research of that name, the tool `whole`, used with Select): a
 * blueprint of every piece in the yard, kept on the tiles each stood on, whatever their number and
 * however much of the land they cover. It adds no place to keep one in.
 *
 * Put back, it goes where it was taken and makes the yard its layout again, as one command, all of
 * it or none (`placeYard`). A piece that stands as the plan has it stays, with what it holds and is
 * doing, while staying carriers (belts, splitters, joiners, sorters and tunnels) are cleared of what
 * they carried. Every other piece is taken up, and every piece of the plan not standing is stood, each as
 * the rules price it: taking one up gives back what it cost (one of the pieces to hand goes back to
 * hand), and standing one costs its price (less one to hand while the yard has one). The whole is
 * refused, with nothing changed, for any piece that cannot stand (land the yard does not own, a kind
 * not unlocked) and for Coins short of the net price.
 */
import { whole as said } from "@sequoia-leaf/core";

import { at, clearCarrier, remove, type Spent, worthAt } from "./build.ts";
import { type Clock, clockAt, hasClock, placeClocks, sameClock } from "./clocks.ts";
import { filledFactory } from "./floors.ts";
import { detach, link, linksOf, restoreJoined } from "./joined.ts";
import {
  blueprintPieces,
  type Piece,
  pieceRefusal,
  piecesAt,
  priceOf,
  printOf,
  refusals,
  stand,
  tilesOf,
} from "./pieces.ts";
import { pieceOf } from "./sizes.ts";
import { JOINABLE, type Kind, locked, NONE, SPAN_MOST } from "./tables.ts";
import { changed, holderOf, type Print, type Yard } from "./yard.ts";

/** Every tile of a yard's land. */
export const everyTile = (y: Yard): number[] => Array.from({ length: y.kind.length }, (_, i) => i);

/** The parts a piece is told apart by: where and how it stands, and everything a blueprint keeps of it. */
const PARTS = [
  "kind",
  "x",
  "y",
  "dir",
  "span",
  "recipe",
  "open",
  "tint",
  "shut",
  "first",
  "ins",
  "grade",
  "design",
] as const;
/** Whether two pieces are the same as a blueprint keeps them (each part as `keptOf` has it, so a default is none). */
function same(a: Piece, b: Piece): boolean {
  if (!PARTS.every((part) => a[part] === b[part])) return false;
  // Older plans only describe the shell. A saved floor must match too, or the usual
  // protection against taking up a filled machine applies.
  if (!b.interior) return true;
  const floor = a.interior;
  if (!floor || floor.walls !== b.interior.walls || floor.pieces.length !== b.interior.pieces.length) return false;
  return b.interior.pieces.every((p, i) => {
    const q = floor.pieces[i];
    return q && same(q, p) && q.shares === p.shares && sameClock(q.clock ?? null, p.clock ?? null);
  });
}

/** What putting a plan of the whole yard back would do to the yard as it stands. */
export interface YardPlan {
  /** The pieces taken up: every piece that does not stand as the plan has it. */
  readonly up: readonly Piece[];
  readonly joins: readonly Piece[] | null;
  /** The tiles they stand on, both mouths of a tunnel. */
  readonly tiles: readonly number[];
  /** The plan's pieces that stand as it has them, by their own tiles, each with the clock it has them at (`clocks.ts`). */
  readonly stays: readonly (readonly [number, Clock | null])[];
  /** Every piece of the plan with a clock, in the plan's order, by its tile, with the clock the plan has it at. */
  readonly clocks: readonly (readonly [number, Clock | null])[];
  /** The plan's pieces that do not stand as it has them, to be stood; and why each cannot, or nothing. */
  readonly stood: readonly Piece[];
  readonly why: readonly (string | null)[];
  /** The Coins it takes: the price of what is stood less what comes back for what is taken up; below nothing, what it gives. */
  readonly price: number;
}

/**
 * What putting a plan of the whole yard back would do: what is taken up, what is stood, why any of it cannot be, and the
 * net price; its pieces as given, each box doing the player's design (`printPieces`), or as it keeps them.
 */
export function yardPlan(
  y: Yard,
  print: Print,
  plan: readonly Piece[] = blueprintPieces(print),
  spare = Uint8Array.from(y.spare),
  stopDelta = 0,
): YardPlan {
  const now = piecesAt(y, everyTile(y));
  const standing = new Map(now.map((p) => [at(y, p.x, p.y), p]));
  const stays = new Map<number, Clock | null>();
  const stood: Piece[] = [];
  let regroup = false;
  for (const p of plan) {
    const i = at(y, p.x, p.y);
    const there = standing.get(i);
    const keep = there && JOINABLE[p.kind] ? { ...there, shut: p.shut, first: p.first } : there;
    if (i >= 0 && keep && same(keep, p) && !stays.has(i)) {
      stays.set(i, p.clock ?? null);
      if (there && linksOf(there) !== linksOf(p)) regroup = true;
    } else stood.push(p);
  }
  const up = now.filter((p) => !stays.has(at(y, p.x, p.y)));
  const tiles = tilesOf(y, up);
  // As every piece would be priced in turn: what is taken up first, its pieces to hand back in hand.
  let price = 0;
  for (const p of up) {
    const i = at(y, p.x, p.y);
    price -= worthAt(y, i);
    if (y.free[i] === 1) spare[p.kind] = (spare[p.kind] ?? 0) + 1;
  }
  // Empty shells come off before the replacements go down. Match the cost at each placement.
  const shells = new Map<Kind, number>();
  for (const p of up) {
    if (y.factories.get(at(y, p.x, p.y))?.paid) shells.set(p.kind, (shells.get(p.kind) ?? 0) - 1);
  }
  price += priceOf(y, stood, true, spare, shells);
  const clocks = plan.flatMap((p) => (hasClock(p.kind) ? [[at(y, p.x, p.y), p.clock ?? null] as const] : []));
  return {
    up,
    joins: regroup || up.some(linksOf) || stood.some(linksOf) ? plan.filter(linksOf) : null,
    tiles,
    stays: [...stays],
    clocks,
    stood,
    why: refusals(y, stood, tiles, true, { added: stopDelta }),
    price,
  };
}

/** Whether any carrier standing in the yard holds an item. */
export function anyCarrying(y: Yard): boolean {
  for (let i = 0; i < y.item.length; i++) if (y.item[i] !== NONE) return true;
  const under = y.tunnels.under;
  const count = y.tunnels.size * SPAN_MOST;
  for (let i = 0; i < count; i++) if (under[i] !== NONE) return true;
  return false;
}

/** Why a plan of the whole yard cannot be put back with `coins` to spend, or nothing if it can. */
export function yardRefusal(y: Yard, plan: YardPlan, coins: number): string | null {
  const lock = locked(y.open, { use: "whole" });
  if (lock !== null) return lock;
  if (plan.up.some((p) => filledFactory(y, at(y, p.x, p.y)))) return "Empty the Modular Machine before taking it up";
  const why = plan.why.find((r) => r !== null);
  if (why !== undefined) return why;
  const retimed = plan.stays.some(([i, c]) => !sameClock(clockAt(y.holders, holderOf(y, pieceOf(y, i))), c));
  if (plan.joins && plan.joins.length && !y.open.joining) return locked(y.open, { joining: true });
  if (!plan.joins && plan.up.length === 0 && plan.stood.length === 0 && !retimed && !anyCarrying(y))
    return "The yard already stands as this plan has it";
  const short = plan.price - coins;
  return short > 0 ? `Not enough Coins: ${said(short)} short` : null;
}

/** Puts a plan of the whole yard back with `coins` to spend, all of it or none, and says what it cost: below nothing, what it gave back. */
export function placeYard(y: Yard, print: Print, coins: number, plan = yardPlan(y, print)): Spent {
  const why = yardRefusal(y, plan, coins);
  if (why !== null) return { ok: false, why };
  // Everything that can refuse has been asked: what is taken up leaves its tiles bare for what is stood.
  for (const p of plan.up) remove(y, p.x, p.y);
  for (let i = 0; i < y.kind.length; i++) clearCarrier(y, i);
  stand(y, plan.stood, Infinity, false, undefined, false);
  // Every piece is given the plan's clock in the plan's order, standing before or stood now (`placeClocks`).
  restorePlan(y, plan);
  return { ok: true, cost: plan.price };
}

/** Keeps every piece in the yard as a plan of the whole yard in a place. Says why it cannot be done, or nothing when it is. */
export function saveYard(y: Yard, slot: number): string | null {
  const pieces = piecesAt(y, everyTile(y));
  const why =
    locked(y.open, { use: "whole" }) ??
    locked(y.open, { blueprint: slot }) ??
    (pieces.length === 0 ? "There is nothing here to save" : null) ??
    pieces.map((p) => pieceRefusal(y.open, p)).find((r) => r !== null) ??
    null;
  // A plan of an outpost names it: its tiles are its land's (`outposts.ts`).
  if (why === null) y.blueprints[slot] = { ...printOf(pieces, true), ...(y.site === null ? {} : { site: y.site }) };
  return why;
}

export function restorePlan(y: Yard, plan: YardPlan): void {
  if (plan.joins) {
    for (const g of y.joined.values()) detach(y, g, true);
    for (const p of plan.joins) link(y, at(y, p.x, p.y), linksOf(p));
    restoreJoined(
      y,
      plan.joins.map((p) => at(y, p.x, p.y)),
    );
    changed(y);
  }
  placeClocks(y, plan.clocks);
}
