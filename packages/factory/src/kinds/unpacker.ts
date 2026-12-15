/**
 * The unpacker, two tiles by two: takes loads (`ItemInfo.holds`) in on every edge but its
 * outlet, holding two waiting, and hands out what they hold from the left tile of its front, up to
 * 4 a tick onto a line, else 1 (`UNPACKS_MOST`). It opens the next once the last is empty, on a tick
 * the yard works: what is left of the open one is its thing and how many more of it
 * (`Holders.out`, `Holders.more`), kept exactly. Its front blocked, it waits, and nothing it holds is
 * lost. It has no grade, so no clock (`hasClock`): it does no timed work of its own.
 */
import { aMinute } from "@sequoia-leaf/core";

import type { KeptPiece } from "../cells.ts";
import { MINUTE } from "../content/machines.ts";
import type { Counts, Wire, Yard } from "../yard.ts";
import { firstOut, readyPorts } from "./big.ts";
import { keep, stockOnto } from "./holder.ts";
import { kind, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { everySide } from "./line.ts";
import { outWords } from "./maker.ts";
import { front, machinePorts } from "./ports.ts";
import { as, holding, many, NO_POWER, stuckAs } from "./say.ts";

/** The most it hands out a tick onto a line: as many as a grade IX belt carries. */
export const UNPACKS_MOST = 4;
/** The most loads it holds waiting, beside the one it has open. */
export const LOADS_WAITING = 2;
/** The most of a thing an open load has left beyond the one out: the largest load's, less that one. */
const LEFT_MOST = 39;

/** Whether it holds as many loads waiting as it may. */
const full = (k: Kit, y: Yard, i: number): boolean => (y.holders.count[k.holderOf(y, i)] ?? 0) >= LOADS_WAITING;

/** It opens a load once the last is empty: the first it holds in the tables' order. Says whether it did. */
function openLoad(k: Kit, y: Yard, i: number, r: number, wire: Wire): boolean {
  const h = y.holders;
  if (h.out[r] !== k.NONE || (h.count[r] ?? 0) === 0) return false;
  for (let n = 0; n < k.ITEM_COUNT; n++) {
    const holds = k.loadHolds(n);
    if (holds === null || !k.isItem(n) || k.held(h, r, n) === 0) continue;
    k.take(h, r, n);
    h.out[r] = holds.thing;
    h.more[r] = holds.n - 1;
    k.roomBeside(y, i, wire.waiting);
    return true;
  }
  return false;
}

/** A fast belt can take an item on its own turn, before the Unpacker steps.
 * Both spend the same allowance. Open the next load immediately if there is
 * time for another item, just as on an uninterrupted line. */
export function sendUnpacked(k: Kit, y: Yard, i: number, r: number, wire: Wire): boolean {
  const turn = wire.unpacking;
  if (!turn || y.holders.out[r] === k.NONE) return false;
  const sent = turn.sent[r] ?? 0;
  if (sent >= UNPACKS_MOST || !k.sendPort(y, i, r, 0, wire)) return false;
  turn.sent[r] = sent + 1;
  if (sent + 1 < UNPACKS_MOST && y.holders.out[r] === k.NONE && turn.powered && k.litBig(y, y.lit, i))
    openLoad(k, y, i, r, wire);
  return true;
}

/** One item to a neighbour, or the rest of the allowance on a line. */
function hands(k: Kit, y: Yard, i: number, wire: Wire): void {
  const r = k.holderOf(y, i);
  if (y.holders.out[r] === k.NONE) return;
  if (!k.carries(y.kind[k.portTo(y, i, 0)] ?? k.NONE)) k.sendPort(y, i, r, 0, wire);
  else while (sendUnpacked(k, y, i, r, wire));
}

function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  if (!lit) return as("unpowered", true);
  const r = k.holderOf(y, i);
  const out = y.holders.out[r] ?? k.NONE;
  if (k.isItem(out)) return stuckAs(k, y, i, out) === as("waiting") ? as("working") : as("blocked", true);
  return (y.holders.count[r] ?? 0) > 0 ? as("working") : as("idle");
}

function words(k: Kit, y: Yard, i: number, state: string): Words {
  if (state === "unpowered") return { line: NO_POWER };
  const r = k.holderOf(y, i);
  const out = y.holders.out[r] ?? k.NONE;
  if (state === "blocked" && k.isItem(out)) return outWords(k, y, i, state, out);
  const waiting = (y.holders.count[r] ?? 0) > 0 ? ` Waiting: ${holding(k, y, r)}.` : "";
  if (k.isItem(out)) return { line: `Unpacking: ${(y.holders.more[r] ?? 0) + 1} ${many(k, out)} left.${waiting}` };
  return { line: waiting === "" ? "No loads to unpack." : waiting.trim() };
}

/**
 * What it adds a minute: what the load it has open, or the first it holds, holds, as many a minute as
 * it hands out (`UNPACKS_MOST` a tick onto a line), and the loads that takes.
 */
function flow(k: Kit, y: Yard, i: number, made: Counts, needed: Counts): void {
  const h = y.holders;
  const r = k.holderOf(y, i);
  const load = k.ALL_ITEMS.find((n) => k.isLoad(n) && k.held(h, r, n) > 0);
  const holds = load === undefined ? null : k.loadHolds(load);
  const thing = k.isItem(h.out[r] ?? k.NONE) ? (h.out[r] ?? k.NONE) : (holds?.thing ?? k.NONE);
  if (!k.isItem(thing)) return;
  const perMinute = (k.carries(y.kind[k.portTo(y, i, 0)] ?? k.NONE) ? UNPACKS_MOST : 1) * k.MINUTE;
  made[thing] = (made[thing] ?? 0) + perMinute;
  if (load !== undefined && holds !== null) needed[load] = (needed[load] ?? 0) + perMinute / holds.n;
}

/** A kept unpacker: the loads it held waiting, and what was left of the one it had open, exactly. */
function onto(k: Kit, y: Yard, i: number, r: number, o: KeptPiece): void {
  stockOnto(k, y, i, r, o, LOADS_WAITING);
  if (o.out === undefined || !k.isItem(o.out) || !k.isRaw(o.out)) return;
  y.holders.out[r] = o.out;
  y.holders.more[r] = Math.min(k.whole(o.more, 255) ?? 0, LEFT_MOST);
}

export const unpacker = kind({
  name: "unpacker",
  info: {
    name: "Unpacker",
    cost: 2000,
    draw: 20,
    gives: 0,
    what: `Opens loads and sends out the goods, up to ${aMinute(UNPACKS_MOST * MINUTE)} on a grade IX belt.`,
  },
  holds: true,
  size: [2, 2],
  ports: machinePorts(2, 2, [{ at: front(2, 0), sends: "out" }]),
  rules: {
    sides: everySide,
    next: firstOut,
    wants: (k, _y, _i, n) => k.isLoad(n),
    room: (k, y, i) => !full(k, y, i),
    give: keep,
    hands,
    ready: readyPorts,
    work: (k, y, i, r, _speed, wire) => openLoad(k, y, i, r, wire),
    condition,
    words,
    flow,
    most: (k, _y, _i, n) => (k.isLoad(n) ? LOADS_WAITING : 0),
    onto,
  },
});
