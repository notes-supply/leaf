/**
 * The Works as Leaf plays it: Leaf owns the yard, its clock and its Coins; the
 * page holds a copy and runs it ahead with the same rules. A yard holds `tick` and `at`, the moment
 * of Leaf's clock that tick stands for; every command carries the tick the page's copy stood at and
 * is done at that tick. Coins are the ledger's: each change is keyed by the yard's `bank`.
 */
import { type Ctx, type Done, type Game, LOGGED, type Logged } from "@sequoia-leaf/core";

import { productionAwards } from "./accolades.ts";
import { check } from "./check.ts";
import { awayOf, here, stillAt, TICK_MS } from "./clock.ts";
import { decode, encode, encodeSteps, landsNamed } from "./codec.ts";
import { type Act, type ActOf, COMMANDS, LOCKED, readAct, type Spec } from "./commands.ts";
import { keptDesign, landMeasure, measureResult, toMeasure } from "./designs.ts";
import { type Did, payback, type Turned } from "./did.ts";
import { after, before, isId } from "./history.ts";
import type { KeptOrder } from "./keptboard.ts";
import { LAND, type Land } from "./land.ts";
import { landFromRecord } from "./landrecord.ts";
import { emptyYard } from "./newyard.ts";
import { fillBoard, learnFromMakers, ORDER_TOLD, ORDER_WAITS } from "./orders.ts";
import { yardAt } from "./outposts.ts";
import { shortOf, writeCommand } from "./page.ts";
import { capstonesMade, postcard } from "./postcard.ts";
import { unnamed } from "./printname.ts";
import { endedRoutes } from "./routes.ts";
import { type Steps, together } from "./steps.ts";
import { GOALS, isNode, locked, MILLI } from "./tables.ts";
import { step } from "./tick.ts";
import { townsFrom } from "./towns.ts";
import { drain, type Landing, type News, type Standing, type Yard } from "./yard.ts";

/** How far behind Leaf's clock `advance` leaves a yard, in ticks; and how far ahead a command may be done. */
export const LEAD = 30;

/**
 * A command: what the player did, the tick the page's copy stood at when they did it, its id (the
 * page's, unique among the player's commands to the Works, which Leaf answers it by and what Undo
 * would undo is named by: `history.ts`; one of the tests' may have none), and the yard it is done in,
 * by its site's number: none for the home (`outposts.ts`).
 */
export type Command = Act & { readonly tick: number; readonly id?: string; readonly site?: number };

/** What the page is given: the yard as kept, without its seed, with its letter, and Leaf's tick now. */
export interface View {
  readonly yard: string;
  readonly clock: number;
}

/**
 * What Leaf answers a batch of commands with, in place of the yard the page already holds: the
 * yard's tick after the batch and its check there (`check.ts`), and the orders hung on its board in
 * the last minute, which only Leaf, holding the seed, can draw. An order goes with every answer for
 * a minute, counting or not, so that a batch that runs past the tick an order counts from still
 * tells the page of it: the page passes over one it has, and takes Leaf's yard for one it hears
 * of too late.
 */
export interface Answer {
  readonly tick: number;
  readonly check: number;
  readonly hung: readonly Standing[];
  /** The player's designs' measures on their way (`designs.ts`), which the page puts on its copy before they land (`hear`). */
  readonly landing: readonly Landing[];
}
export const answer = (y: Yard): Answer => ({
  tick: y.tick,
  check: check(y),
  hung: y.board.filter((o) => y.tick < o.starts - ORDER_WAITS + ORDER_TOLD),
  landing: (y.home ?? y).landing,
});

/** The answer as it goes on the wire (`FACTORY.answer`): Leaf's tick now beside it, and each order by name (`keptOrder`). */
export interface Short {
  readonly clock: number;
  readonly tick: number;
  readonly check: number;
  readonly hung: readonly KeptOrder[];
  readonly landing: readonly Readonly<Record<string, unknown>>[];
}

/** A new yard: the depot in the middle, a few pieces to hand, seeded; production below `tier` learned already, for trying later parts. */
export function create(opts: { readonly seed?: number; readonly land?: Land; readonly tier?: number } = {}): Yard {
  const y = emptyYard(opts.land ?? LAND, opts.tier ?? 0);
  y.seed = (opts.seed ?? 1) >>> 0;
  fillBoard(y);
  return y;
}

/** Leaf's tick for a yard at a moment of its clock. */
export const clockOf = (y: Yard, now: number): number => y.tick + Math.floor((now - y.at) / TICK_MS);

/**
 * Runs the yard on, a tick at a time, to `tick` or to where it stands still, moving its moment with
 * it. Where it stands still is read again at every tick: what the yard does on the way may put it
 * further (research a Study finishes, a node the depot finishes, each may lengthen its time away),
 * so it ends at the same tick however its ticks are cut up, at once or in slices.
 */
export function stepTo(y: Yard, tick: number): void {
  const from = y.tick;
  while (y.tick < Math.min(tick, stillAt(y))) step(y);
  y.at += (y.tick - from) * TICK_MS;
}

const tickOf = (y: Yard, c: Command, now: number): number => Math.min(c.tick, clockOf(y, now) + LEAD);

/** Runs a yard toward a tick while `more` says, never past where it stands still (`stepTo`); says whether it has further to go. */
function runTo(y: Yard, tick: number, more: () => boolean): boolean {
  while (y.tick < Math.min(tick, stillAt(y)) && more()) stepTo(y, y.tick + 1);
  return y.tick < Math.min(tick, stillAt(y));
}

/** Runs a yard toward `LEAD` short of Leaf's clock, or toward a command's tick, whose news is what happened on the way. */
function runOn(y: Yard, now: number, more: () => boolean, c?: Command): boolean {
  if (c) return runTo(y, tickOf(y, c, now), more);
  const further = runTo(y, clockOf(y, now) - LEAD, more);
  drain(y);
  return further;
}

function advance(y: Yard, ctx: Ctx): Yard {
  // These roads are for new routes. A shortcut through a new region must not reset carts already on the road.
  y.towns = townsFrom(y, ctx);
  if (y.townPickup && y.towns.orders[y.townPickup.town]?.n !== y.townPickup.n) y.townPickup = null;
  // A stale opening or a replay can neither grant a receipt twice nor spend it twice.
  y.townHelp.earned = Math.max(y.townHelp.earned, ctx.world?.townHelp ?? 0);
  if (ctx.world?.makerNotes) learnFromMakers(y, ctx.world.makerNotes);
  runOn(y, ctx.now, () => true);
  if (y.tick >= stillAt(y)) y.at = ctx.now;
  return y;
}

/** The nodes finished since the yard last logged one. */
function told(y: Yard): Logged[] {
  const log = y.done.slice(y.told).flatMap((g): Logged[] => {
    const info = GOALS[g];
    return info && isNode(g)
      ? [{ kind: LOGGED.worksStory, data: { node: info.id, title: info.title, pay: info.pay } }]
      : [];
  });
  y.told = y.done.length;
  return log;
}

/** Does one command, as its entry in the table has it: refused `LOCKED` first if the yard has not unlocked what it needs. */
function actOne<D extends Act["do"]>(y: Yard, a: ActOf<D>, coins: number, id: string): Did {
  const spec: Spec<D> = COMMANDS[a.do];
  const lock = spec.lock?.(a) ?? null;
  const why = lock === null ? null : locked(y.open, lock);
  if (why !== null) return { refused: LOCKED, why };
  return spec.act(y, a, coins, (said) => ({ refused: spec.refused ?? LOCKED, why: said }), id);
}

/**
 * Does a command (its id `id`) to a yard already at its tick, with `coins` to spend (`COMMANDS`).
 * Nothing is changed unless it is done; done, what Undo would need to undo it is kept under its id,
 * or the history forgotten (`history.ts`).
 */
export function act(y: Yard, a: Act, coins: number, id = ""): Did {
  // A command reads tiles of any land (`TILES`): one past the yard's own is refused before anything is asked of it.
  if ("tiles" in a && a.tiles.some((t) => t >= y.kind.length))
    return { refused: COMMANDS[a.do].refused ?? LOCKED, why: "That is off the map" };
  const was = before(y, a);
  const did = actOne(y, a, coins, id);
  if (!("refused" in did)) after(y, a, was, did.coins, id);
  return did;
}

/**
 * Does a command at its tick: the yard is run on to it, then the command is done or refused. With
 * the purse (the member's Coins in the ledger), a command that costs more than the purse and the
 * till's whole Coins is refused before it changes the yard.
 */
export function play(y: Yard, c: Command, purse = Infinity): Done<Yard, News> | Turned {
  stepTo(y, c.tick);
  // Both directions follow the entry to its own yard, even after the player changes sites.
  const at = yardAt(y, c.do === "undo" ? y.history.at(-1)?.site : c.do === "redo" ? y.redo.at(-1)?.site : c.site);
  if (at === null) return { refused: COMMANDS[c.do].refused ?? LOCKED, why: "There is no such yard" };
  const did = act(at, c, purse + Math.floor(y.till / MILLI), c.id ?? "");
  if ("refused" in did) return did;
  y.acted = at.site;
  // A dock taken up ends its route (`routes.ts`).
  if (y.routes.length > 0) endedRoutes(y);
  y.seen = here(y);
  y.rev++;
  return { state: y, notes: drain(y), coins: did.coins, log: [...did.log, ...told(y)] };
}

// ---------- off the wire ----------

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most;

/** A command off the wire, every field checked, or null. Fields it does not use are let be. */
export function readCommand(v: unknown): Command | null {
  if (!isRecord(v) || !whole(v.tick, 1e12)) return null;
  if (v.id !== undefined && !isId(v.id)) return null;
  if (v.site !== undefined && !(typeof v.site === "number" && whole(Math.abs(v.site), SITE_MOST))) return null;
  const rest = readAct(v);
  return (
    rest && {
      ...rest,
      tick: v.tick,
      ...(v.id === undefined ? {} : { id: v.id }),
      ...(v.site === undefined ? {} : { site: v.site }),
    }
  );
}

/** The highest site number a command may name: as many as the plan's ids can be. */
const SITE_MOST = 0xffffffff;

/**
 * The yard as a page is given it at `now`: a visitor's (`names` false) with each blueprint called by its place. Both
 * with what Leaf told it of the towns, so that a visitor's copy sends a dock to a town as its owner's does.
 */
export function* viewSteps(y: Yard, now: number, names: boolean): Steps<View> {
  const yard = yield* encodeSteps(y, { seed: false, away: awayOf(y), names, towns: true });
  return { yard, clock: clockOf(y, now) };
}

const view = (y: Yard, now: number, names = true): View => together(viewSteps(y, now, names));

/** Leaf checks the price against the balance left by earlier commands in this batch.
 * Every price pays in the till and any retired research first. Keep the ledger's refusal
 * code for a short purse, whether the page's sentence gives the shortfall or not. */
export function applyWithPurse(y: Yard, c: Command, ctx: Ctx, balance = Infinity): Done<Yard, News> | Turned {
  const did = play(y, { ...c, tick: tickOf(y, c, ctx.now) }, balance + payback(y));
  if ("refused" in did && did.why.startsWith("Not enough Coins")) return { ...did, refused: "not_enough_coins" };
  return did;
}

/** The Works on flat data, for Leaf's play service. */
export const FACTORY: Game<Yard, Command, View, News, Short, Land> = {
  id: "works",
  create: (ctx) => {
    const y = create({ seed: ctx.seed });
    y.at = ctx.now;
    return y;
  },
  advance,
  tend: (y, ctx, more, c) => runOn(y, ctx.now, more, c),
  // A tend toward `at` leaves a yard where it is (`LEAD` behind the moment); toward `now` it runs on until it stands still (`stillAt`).
  running: (y, now) => {
    const at = y.at + LEAD * TICK_MS;
    const still = at + Math.max(0, stillAt(y) - y.tick) * TICK_MS;
    return { at, until: Math.max(at, Math.min(now, still)) };
  },
  apply: applyWithPurse,
  view: (y, ctx) => view(y, ctx.now),
  answer: (y, ctx) => shortOf(clockOf(y, ctx.now), answer(y)),
  // A visitor is given the yard as its owner's page is, blueprints and all, so that its copy can do
  // each command the owner does (a blueprint set down among them); the page shows none of them. Each
  // is called by its place: a name one player wrote is not for another to read (`printname.ts`).
  visit: (y, ctx) => view(y, ctx.now, false),
  // A still is a visit's yard at the moment it was kept.
  still: (y) => view(y, y.at, false),
  // The command as the owner's page wrote it, at the tick it was done at: the yard's, after it; with
  // no name for a blueprint, as the yard a visitor is given has none; naming the yard it was done in
  // (`acted`: for an Undo, which names none, the yard of the entry it undid), for that yard's room.
  echo: (y, c) =>
    writeCommand({
      ...unnamed(c),
      tick: y.tick,
      ...(c.id === undefined ? {} : { id: c.id }),
      ...(y.acted === null ? {} : { site: y.acted }),
    }),
  // A yard on a land of its own names that land's record (`landsNamed`); Leaf reads each record once
  // (`landFromRecord`) and keeps it, and hands it to `decode` by its id.
  needs: (text) => landsNamed(text),
  record: (id, body) => landFromRecord(body, id),
  decode: (text, records) => decode(text, records ?? new Map<string, Land>()),
  encode: (y) => encode(y),
  command: readCommand,
  // The page collects once a minute while the yard is watched, whether or not anybody is; and, with
  // its switch on, hands over each filled order itself, marked so (`auto`).
  chore: (c) => c.do === "collect" || (c.do === "handOver" && c.auto === true),
  standing: (y) => ({
    score: Math.floor((y.sold + y.paid) / MILLI),
    also: { tier: y.open.tier },
  }),
  // Camp models follow the depot's lifetime totals. Production accolades use only this settlement.
  awards: (y, held) => [...capstonesMade(y).map((k) => `model-${k}`), ...productionAwards(y, held)],
  // What is waiting at the gate and the Coins in the till, for the town's door and its letter.
  postcard,
  // A design to measure, one at a time (`designs.ts`): Leaf's worker measures it off the thread that serves, and what it
  // measured lands on the design a while on, at a tick the page hears of first.
  asks: (y) =>
    toMeasure(y)
      .slice(0, 1)
      .map((d) => ({ key: `design:${d.id}`, work: JSON.stringify(keptDesign(d)) })),
  answered: (y, key, result) => {
    const id = Number(key.slice("design:".length));
    const made = measureResult(result);
    if (Number.isInteger(id) && made !== null) landMeasure(y, id, made);
  },
};
