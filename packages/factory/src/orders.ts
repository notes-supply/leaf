import { hasLesson } from "@sequoia-leaf/core/field.ts";

/**
 * Goals and orders. The depot pays a hundredth of a thing's worth for everything it takes in
 * (`ARRIVAL`); goals and orders are where the rest is. Each thing taken in goes toward the node in
 * hand first, then toward the plot being cleared (`clearing.ts`), then toward the board's standing
 * orders from the top; the folios a Study takes in go
 * toward the research being studied. A goal is finished the moment it has all it wants: what it
 * unlocks is unlocked, a node pays and brings the next into hand (the first in line after it that
 * may be taken, else the next by itself), and research known lets the next in the line begin. A standing order, once filled, waits on the board until it is handed over (`claim`).
 *
 * A standing order is drawn from the yard's seed, which only Leaf holds, so the page's copy cannot
 * hang one. Each counts only from `ORDER_WAITS` ticks after it is hung (`starts`): until then the
 * depot gives it nothing and the check leaves it out, and Leaf's answer to a command tells the page
 * of it in time to put it on its own board.
 *
 * The board draws its orders as of the yard's tier, or of the tier before it when its owner sets it
 * back (`setBoardBack`): then it asks only for things that tier could make, as big and paid as that
 * tier's were, for a factory built for the tier before.
 *
 * What the board may ask for is read from what lies in the plots the yard owns on its own land
 * (`makeable`), wherever that land is. The tier of a thing (`itemTier`) is content, worked out from the
 * guild land (`LAND`) with every plot owned: that is the one thing here read from the guild land.
 */
import { ASKS } from "./content/asks.ts";
import { DEPOT_SCALE_TIER } from "./content/items.ts";
import { NODES, QUEUE } from "./content/nodes.ts";
import { LINE } from "./content/research.ts";
import { CLERK_WAS } from "./content/tier8.ts";
import { TIERS } from "./content/tiers.ts";
import { LAND, type Land } from "./land.ts";
import { yardsOf } from "./outposts.ts";
import {
  ALL_GOALS,
  ALL_ITEMS,
  ARRIVAL,
  ASK,
  DEPOT_SHARE,
  givenWorth,
  type Goal,
  goalNamed,
  GOALS,
  goalsBelow,
  isGrown,
  isNode,
  isResearch,
  type Item,
  item,
  ITEM_COUNT,
  ITEM_INFO,
  itemName,
  loadHolds,
  locked,
  makersOf,
  MILLI,
  nextHand,
  NONE,
  type Open,
  openOf,
  partsOf,
  paysAt,
  type Plot,
  ready,
  type Recipe,
  RESEARCH_WORTH,
  STUDIES,
  workOf,
} from "./tables.ts";
import { matched, supply } from "./town-help.ts";
import { type Counts, counts, earn, hold, reopen, type Standing, type Yard } from "./yard.ts";

/** The share of an order's work a thing four machines deep or more takes, and a thing no machine makes. */
const ORDER_WORK = { deepest: 0.4, ground: 0.3 } as const;
/**
 * Ticks of work in a standing order by tier: linear through tier 4, then scaling up with late-game
 * yards. Tier 9 is a yard past its first launch, the furnace (`content/tier9.ts`); tier 10 a yard past
 * the foundry, the long road (`content/tier10.ts`), the last. A tier past the end is the last
 * (`byTier`), so a tier no table has yet never draws a smaller order.
 */
export const ORDER_BUDGET = [6000, 9000, 12000, 15000, 18000, 27000, 40000, 60000, 90000, 125000, 160000] as const;
/** Payout multiplier on standing orders by tier: 1x through tier 3, rising from tier 4 for late-game land and upgrades. */
export const ORDER_PAY = [1, 1, 1, 1, 6, 12, 20, 32, 48, 64, 78] as const;
/** A tier's number in a table by tier, as the board reads its tables: past the table's end, its last, so a tier no table has yet never draws a smaller order. */
export const byTier = (table: readonly number[], tier: number): number =>
  table[Math.max(0, Math.min(tier, table.length - 1))] ?? 0;
/** From this board tier an order asks for things two machines deep or more, and weighs the deepest the most (`orderPool`). */
const DEEP_FROM = 4;
const asksDeep = (tier: number): boolean => tier >= DEEP_FROM;
/** Ticks between free swaps: ten minutes of the yard's time. */
export const SWAP_EVERY = 6000;
/** How many tiers back a yard's board may be set (`setBoardBack`): to the tier before its own. */
export const BOARD_BACK_MOST = 1;
/** Ticks an order hangs on the board before it counts: five seconds, longer than Leaf takes to answer. */
export const ORDER_WAITS = 50;
/** For how many ticks after an order is hung the answer to a batch carries it: a minute. */
export const ORDER_TOLD = 600;
/** Whether an order counts at a tick: the depot gives to it, and the check mixes it in. */
export const counting = (order: Standing, tick: number): boolean => tick >= order.starts;
const WORTH = ITEM_INFO.map((i) => i?.worth ?? 0);
const ARRIVAL_EARLY = paysAt(() => DEPOT_SHARE);

/** What the depot pays on arrival for one of `thing` at `tier`, in thousandths of a Coin (flat 1% in tiers 0..3, step-scaled from tier 4). */
export const arrivalOf = (thing: number, tier: number): number =>
  (tier >= DEPOT_SCALE_TIER ? ARRIVAL[thing] : ARRIVAL_EARLY[thing]) ?? 0;

/** Whether everything an order or a goal wants has come in. */
export function isFilled(want: Counts, filled: Counts): boolean {
  for (let k = 0; k < ITEM_COUNT; k++) if ((filled[k] ?? 0) < (want[k] ?? 0)) return false;
  return true;
}

/**
 * The depot takes in `n` of a thing: it goes into its books, pays its price, and goes toward whatever
 * wants it. A load it takes as all it holds (`ItemInfo.holds`), which pays what the load is worth.
 */
export function deliver(y: Yard, thing: number, n: number): void {
  const load = loadHolds(thing);
  if (load !== null) return deliver(y, load.thing, n * load.n);
  if (n <= 0) return;
  y.depot[thing] = (y.depot[thing] ?? 0) + n;
  const coins = arrivalOf(thing, y.open.tier) * n;
  earn(y, coins);
  y.sold += coins;
  let left = n;
  for (let tries = 0; left > 0 && tries < 64; tries++) {
    const used = offer(y, thing, left);
    if (used === 0) break;
    left -= used;
  }
  // Spare goods only, after the yard's own work. The order number prevents a new collection on rollover.
  if (left > 0 && y.townPickup) {
    const { town, n: orderNumber } = y.townPickup;
    if (y.towns.orders[town]?.n === orderNumber) left -= supply(y, town, thing, left);
  }
  // Depot designs use the same research queue as Studies. Never redirect a
  // planned delivery or let a high-value spare skip the requested material.
  while (left > 0 && y.line.length) {
    const next = y.line[0];
    const info = next === undefined ? undefined : GOALS[next];
    if (next === undefined || !info?.equipment || info.tier >= 3 || !info.want[thing]) break;
    const used = giveResearch(y, next, thing, left);
    if (!used) break;
    left -= used;
  }
}

/** Puts up to `n` of a thing toward the first that wants it, the node in hand, the plot being cleared and then the board, and says how many it took. */
function offer(y: Yard, thing: number, n: number): number {
  const g = y.hand;
  const used = g === -1 ? 0 : giveGoal(y, g, thing, n);
  if (used > 0) return used;
  const cleared = giveClearing(y, thing, n);
  if (cleared > 0) return cleared;
  for (let o = 0; o < y.board.length; o++) {
    const order = y.board[o];
    const wants = order ? (order.want[thing] ?? 0) - (order.filled[thing] ?? 0) : 0;
    if (!order || wants <= 0 || !counting(order, y.tick)) continue;
    const took = Math.min(n, wants);
    order.filled[thing] = (order.filled[thing] ?? 0) + took;
    if (isFilled(order.want, order.filled)) filledOrder(y, order);
    return took;
  }
  return 0;
}

/** Gives a goal up to `n` of a thing it still wants, and finishes it if that is all it wanted; says how many it took. */
export function giveGoal(y: Yard, g: Goal, thing: number, n: number): number {
  const want = GOALS[g]?.want;
  const got = y.got[g];
  const need = want && got ? (want[thing] ?? 0) - (got[thing] ?? 0) : 0;
  if (!want || !got || need <= 0 || n <= 0) return 0;
  // A Study can switch back to folios after other goods have paid part of the ask.
  const each = RESEARCH_WORTH[thing] ?? 0;
  const left = isResearch(g) && each > 0 && y.townHelp.earned ? (ASK[g] ?? 0) - givenWorth(got) : 0;
  const extra = left > 0 ? matched(y, thing, n, Math.min(need, Math.floor(left / each))) : 0;
  const took = Math.min(n, (left > 0 ? Math.min(need, Math.ceil(left / each)) : need) - extra);
  got[thing] = (got[thing] ?? 0) + took + extra;
  // Research is known once given its ask in worth (`ASK`), what goods any Study gave it counted with its folios: of
  // folios alone, exactly when every folio it wants is given.
  if (isResearch(g) ? givenWorth(got) >= (ASK[g] ?? 0) : isFilled(want, got)) finish(y, g);
  return took;
}

/**
 * Gives a piece of research up to `n` of any thing worth something toward it (`RESEARCH_WORTH`), as many as it still
 * wants at their worth (the last may give a little more than is left), and finishes it once its ask is given (`ASK`);
 * says how many it took. A Study whose switch takes goods gives so (`kinds/study.ts`); a folio-only Study, as before.
 */
export function giveResearch(y: Yard, g: Goal, thing: number, n: number): number {
  const got = y.got[g];
  const each = RESEARCH_WORTH[thing] ?? 0;
  const left = (ASK[g] ?? 0) - givenWorth(got);
  if (!got || each <= 0 || left <= 0 || n <= 0) return 0;
  const extra = matched(y, thing, n, Math.floor(left / each));
  const took = Math.min(n, Math.ceil(left / each) - extra);
  got[thing] = (got[thing] ?? 0) + took + extra;
  if ((took + extra) * each >= left) finish(y, g);
  return took;
}

/**
 * What a yard that knew the order clerk when it got cheaper (14-12, the lead) is paid back once, in whole Coins: the Star
 * folios it paid above the clerk's price now (`CLERK_WAS`), at what the depot pays for one at its tier. None for a yard
 * that does not know it. The server pays it, once a player (`world/land-refund.ts`).
 */
export function clerkRefund(y: Yard): number {
  const clerk = goalNamed("clerk");
  if (clerk === null || y.open.done[clerk] !== 1) return 0;
  const star = item("star");
  const back = CLERK_WAS.star - (GOALS[clerk]?.want[star] ?? 0);
  return Math.max(0, Math.floor((back * arrivalOf(star, y.open.tier)) / MILLI));
}

/**
 * Gives the plot being cleared up to `n` of a thing it still wants, and tells a screen once it has all
 * it wants; says how many it took. The depot gives its yard's after the node in hand; an outpost's
 * house gives its own, and nothing else (`kinds/house.ts`).
 */
export function giveClearing(y: Yard, thing: number, n: number): number {
  const c = y.clearing;
  const need = c ? (c.want[thing] ?? 0) - (c.filled[thing] ?? 0) : 0;
  if (!c || need <= 0) return 0;
  const extra = matched(y, thing, n, need);
  const took = Math.min(n, need - extra);
  c.filled[thing] = (c.filled[thing] ?? 0) + took + extra;
  if (isFilled(c.want, c.filled)) filledClearing(y, c.plot);
  return took;
}

/** The plot being cleared has all it wants: it waits to be handed over (`handClearing`), and a screen is told. */
function filledClearing(y: Yard, p: Plot): void {
  const plot = y.land.plots[p];
  y.news.push({ kind: "clearing", plot: plot?.id ?? "", title: plot?.name ?? "", pay: 0 });
}

/** A standing order is filled: it waits on the board to be handed over (`claim`), and a screen is told. */
function filledOrder(y: Yard, order: Standing): void {
  y.news.push({ kind: "filled", id: order.id, title: order.title, pay: order.pay });
}

/**
 * A goal has all it wants: it is done, pays and unlocks what it unlocks; when it was the node in hand,
 * or nothing is in hand, the next comes into hand (`upNext`); research known lets the next in the
 * line begin.
 */
function finish(y: Yard, g: Goal): void {
  const info = GOALS[g];
  if (!info) return;
  y.done.push(g);
  y.got[g] = null;
  earn(y, info.pay * MILLI);
  y.paid += info.pay * MILLI;
  y.news.push({ kind: "done", goal: info.id, title: info.title, pay: info.pay });
  reopen(y);
  if (y.hand === g || y.hand === -1) hold(y, upNext(y));
  if (y.line[0] === g) {
    y.line.shift();
    begin(y);
  }
  fillBoard(y);
}

/**
 * The research first in the line begins: somewhere to count what it is given, and every Study looks
 * again at what it holds. The work a Study had done was for the research first before, and is dropped.
 * Research is the player's, so every Study of every yard of theirs does (`lookAgain`).
 */
export function makerCredit(y: Yard, g: Goal): number {
  const info = GOALS[g];
  if (!info?.equipment || !hasLesson(y.makerNotes, info.equipment)) return 0;
  // A note gets the first quarter on paper. Fill to this point once. Removing
  // and re-queuing the plan cannot compound the discount.
  const part = info.want.find((n) => n > 0) ?? 0;
  return Math.floor(part / 4);
}
export function learnFromMakers(y: Yard, notes: readonly string[]) {
  const held = y.makerNotes ?? [];
  if (!notes.some((n) => !held.includes(n))) return;
  y.makerNotes = [...new Set([...held, ...notes])].sort();
  startDrawing(y);
}
function startDrawing(y: Yard) {
  const g = y.line[0];
  if (g === undefined) return;
  const got = (y.got[g] ??= counts());
  if (!y.makerNotes) return;
  const credit = makerCredit(y, g);
  const wants = GOALS[g]?.want;
  if (!credit || !wants) return;
  const i = wants.findIndex((n) => n > 0);
  const each = RESEARCH_WORTH[i] ?? 0;
  if (!each) return;
  const remaining = Math.floor((credit * each - givenWorth(got)) / each);
  if (remaining > 0) got[i] = (got[i] ?? 0) + remaining;
}
function begin(y: Yard): void {
  startDrawing(y);
  const home = y.home ?? y;
  lookAgain(home);
  for (let k = 0; k < home.outposts.length; k++) lookAgain(home.outposts[k] ?? home);
}

/** Every Study of one yard looks again at what it holds, the work it had done dropped. */
function lookAgain(y: Yard): void {
  const h = y.holders;
  h.idle.fill(0);
  for (let r = 0; r < h.size; r++)
    if (STUDIES[y.kind[h.tile[r] ?? 0] ?? NONE] === 1) {
      h.making[r] = NONE;
      h.work[r] = 0;
    }
}

/** Why a piece of research cannot be put in the line just now, or nothing if it can. */
export function studyRefusal(y: Yard, g: Goal): string | null {
  const info = GOALS[g];
  if (!info || isNode(g)) return "There is no such research";
  if (y.open.done[g] === 1) return `${info.title} is known already`;
  if (y.line.includes(g)) return `${info.title} is in the line already`;
  if (!ready(y.open, g)) return `${info.title} cannot be studied yet`;
  return y.line.length >= LINE ? `The line holds ${LINE} pieces of research` : null;
}

/** Puts a piece of research at the end of the line: studied at once if the line was empty. Says whether it could. */
export function study(y: Yard, g: Goal): boolean {
  if (studyRefusal(y, g) !== null) return false;
  y.line.push(g);
  if (y.line.length === 1) begin(y);
  return true;
}

/** Takes a piece of research out of the line, keeping what it has been given; if it was being studied, the next begins. Says whether it was there. */
export function unstudy(y: Yard, g: Goal): boolean {
  const at = y.line.indexOf(g);
  if (at < 0) return false;
  y.line.splice(at, 1);
  if (at === 0) begin(y);
  return true;
}

/** Why a node cannot be taken into hand just now, or nothing if it can. */
export function takeRefusal(y: Yard, g: Goal): string | null {
  const info = GOALS[g];
  if (!info || !isNode(g)) return "There is no such project";
  if (y.hand === g) return `${info.title} is in hand already`;
  if (y.open.done[g] === 1) return `${info.title} is done already`;
  return ready(y.open, g) ? null : `${info.title} is not open yet`;
}

/** Takes a node into hand in place of the one there, and out of the line if it was in it; what each has been given stays given. Says whether it could. */
export function takeNode(y: Yard, g: Goal): boolean {
  if (takeRefusal(y, g) !== null) return false;
  unqueue(y, g);
  hold(y, g);
  return true;
}

/** The node that comes into hand when the one there is finished: the first in line after it that may be taken now, out of the line; else the next by itself (`nextHand`). */
function upNext(y: Yard): Goal | -1 {
  const at = y.queue.findIndex((g) => takeRefusal(y, g) === null);
  return at < 0 ? nextHand(y.open) : (y.queue.splice(at, 1)[0] ?? -1);
}

/** Why a node cannot be put in line after the one in hand just now, or nothing if it can: as for taking it, and the line not full. */
export function queueRefusal(y: Yard, g: Goal): string | null {
  const why = takeRefusal(y, g);
  if (why !== null) return why;
  if (y.queue.includes(g)) return `${GOALS[g]?.title ?? ""} is in the line already`;
  return y.queue.length >= QUEUE ? `The line holds ${QUEUE} projects` : null;
}

/** Puts a node at the end of the line after the one in hand; with nothing in hand it is taken at once. Says whether it could. */
export function queue(y: Yard, g: Goal): boolean {
  if (queueRefusal(y, g) !== null) return false;
  if (y.hand === -1) hold(y, g);
  else y.queue.push(g);
  return true;
}

/** Takes a node out of the line after the one in hand, keeping what it has been given. Says whether it was there. */
export function unqueue(y: Yard, g: Goal): boolean {
  const at = y.queue.indexOf(g);
  if (at >= 0) y.queue.splice(at, 1);
  return at >= 0;
}

/** What finished nodes have left in the town, oldest first. */
export function townGifts(y: Yard): { id: string; title: string; line: string }[] {
  return y.done.flatMap((g) => {
    const node = NODES[g];
    return isNode(g) && node?.gift ? [{ id: node.gift.id, title: node.title, line: node.gift.line }] : [];
  });
}

// ---------- the board ----------

/**
 * Hangs orders on the board until it is full, once it is up. From tier 2 an order not yet filled
 * that asks only for things straight off the ground, hung before the board stopped asking for those,
 * is taken down, on every copy of the yard alike; a fresh one is hung in its place as `fresh` would
 * draw today. That goes by the yard's tier, not the board's: a board set back to tier 1 from tier 2
 * asks for none either (`orderPool`), so setting it forward again takes none down. A yard with no
 * seed, as the page's copy is, hangs none: it hears them from Leaf.
 */
export function fillBoard(y: Yard): void {
  if (!y.open.board) return;
  if (y.open.tier >= 2 && boardAsks(y).some((k) => step(k) > 0))
    for (let slot = y.board.length - 1; slot >= 0; slot--) {
      const o = y.board[slot];
      if (o && !isFilled(o.want, o.filled) && ALL_ITEMS.every((k) => (o.want[k] ?? 0) === 0 || step(k) === 0))
        rehang(y, slot);
    }
  const seed = y.seed;
  if (seed === null) return;
  while (y.board.length < y.open.hooks) y.board.push(fresh(y, seed));
  if (y.news.length > 200) y.news.splice(0, y.news.length - 200);
}

/** Takes an order down, and hangs a fresh one at the end of the board, drawn while the old one still hung; a yard with no seed hangs none. */
function rehang(y: Yard, slot: number): void {
  const next = y.seed === null ? null : fresh(y, y.seed);
  y.board.splice(slot, 1);
  if (next) y.board.push(next);
}

/**
 * Everything a yard could make on some land with what is open and the plots it owns: what lies in them,
 * and whatever its machines make of that. A thing grown from itself (star crystal) is made only where
 * the yard owns a tile of it: a grower needs some to begin, so its growing (`isGrown`) adds nothing here.
 */
export const makeableOn = (land: Land, open: Open, plots: readonly Plot[]): Item[] =>
  makeableIn(open, [{ land, plots }]);

/** What can be made from what lies in the plots owned of several yards' lands (a player's home and outposts), as `makeableOn` from one. */
export function makeableIn(
  open: Open,
  places: readonly { readonly land: Land; readonly plots: readonly Plot[] }[],
): Item[] {
  const can = new Uint8Array(ITEM_COUNT);
  for (const { land, plots } of places) {
    const owned = land.plots.map((p) => plots.includes(p.plot));
    const { deposit, plot } = land;
    for (let i = 0; i < deposit.length; i++) {
      const raw = deposit[i] ?? NONE;
      if (raw !== NONE && owned[plot[i] ?? NONE] === true) can[raw] = 1;
    }
  }
  // Then each thing a recipe it may make makes from what it can, its own thing or beside it, till none is new.
  const may = (r: Recipe): boolean =>
    !isGrown(r) && locked(open, { make: r.out }) === null && r.from.every((k) => can[k] === 1);
  for (let grew = true; grew;) {
    grew = false;
    for (const n of ALL_ITEMS) {
      if (can[n] === 1 || !makersOf(n).some(may)) continue;
      can[n] = 1;
      grew = true;
    }
  }
  return ALL_ITEMS.filter((k) => can[k] === 1);
}
/** Everything the player could make as their yards stand: the home's and every outpost's (`outposts.ts`). */
export const makeable = (y: Yard): Item[] => makeableIn(y.open, yardsOf(y));

/** What the board may ask for: things the yard could make that the nodes done or in hand have given it a reason to make, that the town buys, and that it asks for (not a rocket). */
export function askable(y: Yard): Item[] {
  const met = new Uint8Array(ITEM_COUNT);
  for (const g of y.hand === -1 ? y.done : [...y.done, y.hand]) {
    const want = isNode(g) ? GOALS[g]?.want : undefined;
    for (const k of ALL_ITEMS) if ((want?.[k] ?? 0) > 0) for (const part of partsOf(k)) met[part] = 1;
  }
  return makeable(y).filter((k) => met[k] === 1 && ITEM_INFO[k]?.unsold !== true && ITEM_INFO[k]?.noAsk !== true);
}

/** The tier of each thing (`itemTier`), worked out the first time one is asked for. */
const ITEM_TIERS: { tiers?: Uint8Array } = {};

/**
 * The first tier at which a thing can be made: the lowest tier whose goals, and every goal before
 * them, open its recipe and those of everything it is made of, on the guild land (`LAND`) with every
 * plot owned (`makeableOn`), whatever land the yard asking is on. A thing no tier makes is past every
 * tier.
 */
export function itemTier(k: Item): number {
  ITEM_TIERS.tiers ??= workOutItemTiers();
  return ITEM_TIERS.tiers[k] ?? TIERS.length;
}

function workOutItemTiers(): Uint8Array {
  const tiers = new Uint8Array(ITEM_COUNT).fill(TIERS.length);
  const plots = LAND.plots.map((p) => p.plot);
  for (let t = TIERS.length - 1; t >= 0; t--)
    for (const k of makeableOn(LAND, openOf(goalsBelow(t + 1)), plots)) tiers[k] = t;
  return tiers;
}

/** The tier the board draws new orders as: the yard's, or the tier before it while its owner has the board set back. */
export const boardTier = (y: Yard): number => Math.max(0, y.open.tier - y.boardBack);

/**
 * What the board may ask for at its tier (`boardTier`): what it may ask for at all (`askable`) that
 * that tier could make. At the yard's own tier that is everything it may ask for.
 */
function boardAsks(y: Yard): Item[] {
  const tier = boardTier(y);
  return askable(y).filter((k) => itemTier(k) <= tier);
}

/** Why the board cannot be set to draw its orders `back` tiers before the yard's just now, or nothing if it can. */
export function boardBackRefusal(y: Yard, back: number): string | null {
  if (!y.open.board) return "The board is not up yet";
  if (back > BOARD_BACK_MOST) return `The board can go back ${BOARD_BACK_MOST} tier at most`;
  return back > y.open.tier ? "There is no tier before this one" : null;
}

/**
 * Whether the board set `back` tiers draws new orders just as at the yard's own tier (`fresh`): of
 * the same size, at the same rate and of the same things. Every tier has its own tables, so none
 * does; a tier past their end would, set back to the last (`byTier`), were there one.
 */
export function drawsAsOwn(y: Yard, back: number): boolean {
  const [own, then] = [y.open.tier, Math.max(0, y.open.tier - back)];
  const alike = (table: readonly number[]): boolean => byTier(table, own) === byTier(table, then);
  if (!alike(ORDER_BUDGET) || !alike(ORDER_PAY) || asksDeep(own) !== asksDeep(then)) return false;
  return askable(y).every((k) => itemTier(k) <= then);
}

/**
 * The orders setting the board `back` tiers would take down (`setBoardBack`): none when that is no
 * further back than it is; else each not yet filled that asks for anything past the tier it would
 * draw as then.
 */
export function takenDownBy(y: Yard, back: number): Standing[] {
  if (back <= y.boardBack) return [];
  const tier = Math.max(0, y.open.tier - back);
  return y.board.filter(
    (o) => !isFilled(o.want, o.filled) && ALL_ITEMS.some((k) => (o.want[k] ?? 0) > 0 && itemTier(k) > tier),
  );
}

/**
 * Sets how many tiers back the board draws new orders as (`boardTier`). Set further back, the orders
 * that ask past its tier then (`takenDownBy`) are taken down for fresh ones of that tier, so the board
 * is of it at once; set nearer, the orders hanging stay, and those hung from then on are of the nearer
 * tier. Orders of an earlier tier are smaller and paid at that tier's rate, so going back and forth
 * swaps orders only for ones worth less. Says whether it could.
 */
export function setBoardBack(y: Yard, back: number): boolean {
  if (boardBackRefusal(y, back) !== null) return false;
  const down = takenDownBy(y, back);
  y.boardBack = back;
  for (let slot = y.board.length - 1; slot >= 0; slot--) {
    const o = y.board[slot];
    if (o && down.includes(o)) rehang(y, slot);
  }
  fillBoard(y);
  return true;
}

/** A run of numbers from 0 up to 1 that is the same every time for the same seed. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A round number near `n`: whole below twenty, fives below two hundred, tens above. */
const round = (n: number): number =>
  n < 20 ? Math.max(1, Math.round(n)) : n < 200 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;

const PLANK = item("plank");

/** How many machines deep a thing is. */
const step = (k: Item): number => ITEM_INFO[k]?.step ?? 0;

/**
 * What a fresh order may ask for: from the board's tier 4, things two machines deep or more; from the
 * yard's tier 2, whatever the board's, things made by a machine (as `fillBoard` holds the board to).
 */
function orderPool(y: Yard): Item[] {
  const all = boardAsks(y);
  if (asksDeep(boardTier(y))) {
    const deep = all.filter((k) => step(k) >= 2);
    if (deep.length > 0) return deep;
  }
  if (y.open.tier >= 2) {
    const made = all.filter((k) => step(k) > 0);
    if (made.length > 0) return made;
  }
  return all;
}

function pickOrderItem(
  pool: readonly Item[],
  taken: Uint8Array,
  tier: number,
  not: Item | null,
  roll: () => number,
): Item | null {
  const weights = pool.map((k) => {
    if (k === not) return 0;
    const s = step(k);
    return (asksDeep(tier) ? 0.4 + s * s : 0.4 + s) * (taken[k] === 1 ? 0.15 : 1);
  });
  let at = roll() * weights.reduce((a, b) => a + b, 0);
  for (const [n, k] of pool.entries()) {
    at -= weights[n] ?? 0;
    if (at < 0) return k;
  }
  return pool.find((k) => k !== not) ?? null;
}

function orderPay(worth: number, tier: number, pair: boolean, roll: number): number {
  const mult = byTier(ORDER_PAY, tier);
  return Math.max(5, Math.round((worth * mult * (pair ? 1.15 : 1) * (0.9 + roll * 0.2)) / 5) * 5);
}

/**
 * The next standing order, drawn from the yard's seed and how many orders the board has shown before,
 * as of the board's tier (`boardTier`).
 */
export function fresh(y: Yard, seed: number): Standing {
  const id = y.serial++;
  const roll = dice(Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(id + 1, 0xc2b2ae35));
  const tier = boardTier(y);
  const pool = orderPool(y);
  const taken = new Uint8Array(ITEM_COUNT);
  for (const o of y.board) for (const k of ALL_ITEMS) if ((o.want[k] ?? 0) > 0) taken[k] = 1;
  const first = pickOrderItem(pool, taken, tier, null, roll) ?? PLANK;
  const second = pool.length > 2 && roll() < 0.35 ? pickOrderItem(pool, taken, tier, first, roll) : null;
  const budget = byTier(ORDER_BUDGET, tier) * (second === null ? 1 : 0.6);
  const want = counts();
  let worth = 0;
  const items = second === null ? [first] : [first, second];
  for (const k of items) {
    const share = step(k) >= 4 ? ORDER_WORK.deepest : step(k) === 0 ? ORDER_WORK.ground : 1;
    const n = round((budget * share * (0.8 + roll() * 0.4)) / workOf(k));
    want[k] = n;
    worth += n * (WORTH[k] ?? 0);
  }
  const asks = ASKS[itemName(first)] ?? [];
  const ask = asks[Math.floor(roll() * asks.length)] ?? { from: "The guild", line: "" };
  const pay = orderPay(worth, tier, second !== null, roll());
  const title = titled(items, ask.from);
  return { id, title, from: ask.from, line: ask.line, want, pay, filled: counts(), starts: y.tick + ORDER_WAITS };
}

/** "Planks for the gate": the things lead, and a place loses its capital mid-sentence. */
function titled(items: readonly Item[], from: string): string {
  const things = items.map((k) => ITEM_INFO[k]?.many ?? "").join(" and ") || "things";
  const whom = from.startsWith("The ") ? `the ${from.slice(4)}` : from;
  return `${things.charAt(0).toUpperCase()}${things.slice(1)} for ${whom}`;
}

/** Where an order hangs on the board, by its id, or -1. */
const slotOf = (y: Yard, id: number): number => y.board.findIndex((o) => o.id === id);
/** The order on the board with an id, wherever it hangs; nothing once it has been taken down. */
export const orderAt = (y: Yard, id: number): Standing | undefined => y.board.find((o) => o.id === id);

/** Hands a filled standing order that counts over, by its id: it pays into the till and a fresh order takes its place. */
export function claim(y: Yard, id: number): number | null {
  const slot = slotOf(y, id);
  const order = y.board[slot];
  if (!order || !counting(order, y.tick) || !isFilled(order.want, order.filled)) return null;
  earn(y, order.pay * MILLI);
  y.paid += order.pay * MILLI;
  y.handed++;
  y.news.push({ kind: "standing", id: order.id, title: order.title, pay: order.pay });
  rehang(y, slot);
  return order.pay;
}

/** Why an order on the board, by its id, cannot be swapped just now, or nothing if it can. */
export function swapRefusal(y: Yard, id: number): string | null {
  const order = orderAt(y, id);
  if (!order) return "There is no such order";
  if (isFilled(order.want, order.filled)) return "That order is filled. Hand it over instead";
  if (y.tick < y.swapAt) {
    const minutes = Math.ceil((y.swapAt - y.tick) / 600);
    return `You can replace an order again in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return null;
}

/** Swaps an order on the board, by its id, for a fresh one, free, once every so often. Says whether it did. */
export function swap(y: Yard, id: number): boolean {
  if (swapRefusal(y, id) !== null) return false;
  rehang(y, slotOf(y, id));
  y.swapAt = y.tick + SWAP_EVERY;
  return true;
}

/** The most of one thing a piece of research is read back as given: past any ask paid wholly in the cheapest good. */
const RESEARCH_GIVEN_MOST = 1e9;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function applyGot(y: Yard, got: Record<string, unknown>, untally: (v: unknown, max: number) => Counts): void {
  for (const g of ALL_GOALS) {
    if (y.done.includes(g)) continue;
    const raw = got[GOALS[g]?.id ?? ""];
    if (!isObj(raw)) continue;
    // Research paid in goods may be given far more than a million of a cheap one (a tier 10 ask in deadfall is 150 million).
    const given = untally(raw, isResearch(g) ? RESEARCH_GIVEN_MOST : 1e6);
    // A line grade's goal that counts as done by a higher one (`openOf`) gives back what it was given.
    if (y.open.done[g] === 1) {
      for (const n of ALL_ITEMS) y.depot[n] = (y.depot[n] ?? 0) + (given[n] ?? 0);
      continue;
    }
    y.got[g] ??= counts();
    // What it was given past what it asks now (a price lowered since: tier 8 to 10's research on 12-12)
    // finishes it, and the rest is paid back into the till at what the depot pays for it.
    // Research takes back whatever it was given, goods and folios, at their worth (`giveResearch`).
    for (const n of ALL_ITEMS) {
      const giving = isResearch(g) ? giveResearch : giveGoal;
      const past = (given[n] ?? 0) - giving(y, g, n, given[n] ?? 0);
      if (past > 0) earn(y, past * arrivalOf(n, y.open.tier));
    }
  }
}

/** Puts back a kept yard's hand, queue, research line and progress toward goals, returning the studied goal if kept. */
export function goalsOnto(
  y: Yard,
  raw: Record<string, unknown>,
  untally: (v: unknown, max: number) => Counts,
): Goal | undefined {
  y.got = GOALS.map(() => null);
  const hand = goalNamed(raw.hand);
  hold(y, hand !== null && isNode(hand) && ready(y.open, hand) ? hand : nextHand(y.open));
  if (Array.isArray(raw.queue))
    for (const id of raw.queue) {
      const g = goalNamed(id);
      if (g !== null) queue(y, g);
    }
  const line: unknown[] = Array.isArray(raw.line) ? raw.line : [];
  for (const id of line) {
    const g = goalNamed(id);
    if (g !== null) study(y, g);
  }
  if (isObj(raw.got)) applyGot(y, raw.got, untally);
  return y.line[0] !== undefined && y.line[0] === goalNamed(line[0]) ? y.line[0] : undefined;
}
