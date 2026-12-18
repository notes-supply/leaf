/**
 * The yard's plumbing: who hands to whom, and in what order, and the one rule by which a piece hands
 * a thing to another. Who hands to whom depends only on what stands where, so it is worked out once
 * after a change (`rewire`) and kept until the next. Each kind says for itself, in its module
 * (`kinds/`), which sides it takes things in from, the tile it hands to or its ways out, what it wants
 * and has room for, and its step in handing on; this asks each piece's kind, and so names none.
 * Ways are numbered east, south, west, north; a quarter turn right is one more.
 *
 * The kinds play with the kit made here (`KIT`): everything of the rules they may use, handed to
 * each of their hooks, since a kind's module imports nothing of the rules (`kinds/kind.ts`).
 */
import { toBeat } from "./beat.ts";
import { boxRun } from "./boxes.ts";
import { BURNS } from "./burns.ts";
import { clockAt, drawOf, givesAt } from "./clocks.ts";
import { BUFFER } from "./content/machines.ts";
import { REACTOR_INFO } from "./content/reactor.ts";
import { heatGiven, heatOf } from "./heat.ts";
import { type Joined, machineAt, machineRow } from "./joined.ts";
import { connectGroup, giveJoined, type JoinedWork, pacedGroup, sentJoined } from "./joinedwork.ts";
import { readyPorts } from "./kinds/big.ts";
import { alight } from "./kinds/burner.ts";
import { handOut } from "./kinds/holder.ts";
import { armSetting, DROP, hopPickup, SOURCE_SHIFT } from "./kinds/hop.ts";
import type { Kit } from "./kinds/kit.ts";
import { anything, empty, lay } from "./kinds/line.ts";
import { RULES, TAKES_TURNS } from "./kinds/list.ts";
import { allowedRecipes, room as makerRoom, wants as makerWants } from "./kinds/maker.ts";
import { sendUnpacked, UNPACKS_MOST } from "./kinds/unpacker.ts";
import { besideWater, gatheredAt, toward } from "./land.ts";
import { CHARGED, FIRST_ROCKET, forNothing, PAD_HOLDS, rocketSet } from "./launch.ts";
import { deliver, giveClearing, giveGoal, giveResearch } from "./orders.ts";
import {
  carried,
  GATHER_WORK,
  gathers,
  gathersAt,
  grownPerRun,
  growPerMinute,
  makes,
  MINUTE,
  mixPerMinute,
  mixShare,
} from "./planner.ts";
import { litAt, litOf } from "./power.ts";
import { fitFlight, hasProjectKey } from "./projects.ts";
import { lit as litBig, outsOf, OWN, pieceOf, roomRound, sendsThing, takesAt } from "./sizes.ts";
import { type Steps, together } from "./steps.ts";
import {
  ACROSS,
  ALL_ITEMS,
  ALL_KINDS,
  ASK,
  BELT,
  CARRIES,
  CARRY,
  CRATE,
  DEADFALL,
  drawnAt,
  FIXED,
  FOLIOS,
  GATHERING,
  GENERATOR,
  givenWorth,
  givesTwo,
  GOALS,
  GRADED,
  GROW_OF,
  HATCH,
  holdsMost,
  isFactory,
  isFolio,
  isItem,
  isKind,
  isLoad,
  isMaker,
  isRaw,
  ITEM_COUNT,
  ITEM_INFO,
  JOINER,
  type Kind,
  KIND_INFO,
  LEAPFROG,
  loadHolds,
  locked,
  makesThing,
  MIX_OF,
  nextHand,
  NONE,
  PACE,
  PACE_MOST,
  placeAfter,
  places,
  POWER,
  REACTOR,
  RECIPE,
  recipesFor,
  RESEARCH_WORTH,
  ROD,
  SINKS,
  SPAN_MOST,
  SPANS,
  SPENT,
  TIMES_MOST,
  timesOf,
  TINTED,
  TINTS,
  TOP,
  UNPACKER,
  WAYS,
  WORK_OF,
} from "./tables.ts";
import {
  ahead,
  at,
  behind,
  DX,
  DY,
  farMouth,
  ground,
  kindAt,
  otherMouth,
  pickupOf,
  unpackWays,
  WAY_TURN,
  wayIn,
  wayTo,
} from "./tiles.ts";
import { crossed } from "./traffic.ts";
import {
  carrierRoom,
  compileTransport,
  type Delivery,
  drain,
  farOnTurn,
  handIntoCarrier,
  OPPOSED,
  owes,
  PAIRED,
  readyCarrier,
  stepJunction,
  stepTunnel,
  tileList,
  waitsOn,
} from "./transport.ts";
import {
  changed,
  counts,
  enough,
  type Factory,
  held,
  hold,
  holderOf,
  type Holders,
  insTo,
  openFor,
  type Paced,
  place,
  put,
  shutTo,
  take,
  type TileList,
  tunnelOf,
  tunnelRow,
  type Wire,
  type Yard,
} from "./yard.ts";

export { ALL_BUT, sortedWay, sortsAllBut, sortWay } from "./kinds/sorter.ts";
export { ahead, behind, WAY_TURN, wayIn } from "./tiles.ts";
export { outsOf, pieceOf, sendsThing, takesAt } from "./sizes.ts";

// ---------- who hands to whom ----------

/** The rules of the kind standing on a tile; none where nothing stands. */
const rulesAt = (y: Yard, i: number) => RULES[y.kind[i] ?? NONE];
/** Whether a tile is a piece's own: one of one tile, or the tile a piece of more than one stands on (`sizes.ts`). */
const isOwn = (y: Yard, i: number): boolean => y.part[i] === 0 || y.part[i] === OWN;

/** Whether a kind carries things across its tile. */
export const carries = (k: number): k is Kind => CARRIES[k] === 1;
/** How many ways out a piece with ways has: a splitter's and a sorter's are ahead, left and right; 0 for one that hands to one tile. */
export const waysOf = (k: number): number => WAYS[k] ?? 0;

/** The one tile a piece hands to, or -1: none for a piece with ways, nor for one that hands nothing on. */
export function nextOf(y: Yard, i: number): number {
  if (y.joined.size && y.joined.has(i)) return -1;
  const r = rulesAt(y, i);
  return r ? r.next(KIT, y, pieceOf(y, i)) : -1;
}

/** The ways out a piece sends nothing by, a bit each (1 ahead, 2 left, 4 right). */
export function closedWays(y: Yard, i: number): number {
  const r = rulesAt(y, i);
  return r ? r.closed(KIT, y, i) : 0;
}

/** A piece's way out (0 ahead, 1 left, 2 right), or -1 where it is closed or off the map. */
export const wayOut = (y: Yard, i: number, way: number): number =>
  (closedWays(y, i) >> way) & 1 ? -1 : wayTo(y, i, way);

/** The ways out (a bit each, as `closedWays`) a piece with ways sends the thing `n` by. */
export function sendsOf(y: Yard, i: number, n: number): number {
  const r = rulesAt(y, i);
  return r ? r.sends(KIT, y, pieceOf(y, i), n) : 0;
}

/**
 * The sides a piece takes things in from, a bit for each way (east 1, south 2, west 4, north 8),
 * whatever it holds just now, as its kind says.
 */
export function sidesTaken(y: Yard, i: number): number {
  if (y.part[i] !== 0) return takesAt(y, i);
  if (y.joined.size && y.joined.has(i)) return 15 & ~((y.shut[i] ?? 0) | ((y.first[i] ?? 0) << 3));
  const r = rulesAt(y, i);
  return r ? r.sides(KIT, y, i) : 0;
}

/**
 * Whether the tile at `to` takes things from the tile beside it at `from`: the one answer to which
 * sides connect, read by the plumbing (`Wire.taken`), the tick, a piece's status and the router. A
 * full piece still takes from that side. A splitter passes a way by when this says no.
 */
export function takes(y: Yard, to: number, from: number): boolean {
  if (to < 0) return false;
  if (y.kind[to] === LEAPFROG && y.shut[to]) return from >= 0 && pickupOf(y, to) === from;
  for (let way = 0; way < 4; way++) if (toward(y.land, to, way) === from) return ((sidesTaken(y, to) >> way) & 1) === 1;
  return false;
}

/**
 * Whether the piece on a tile takes the thing `n` at all, from whichever side it takes things by,
 * full or not, as its kind says. Whether it has room for it this tick is the tick's to ask, after this.
 */
export function wants(y: Yard, to: number, n: number): boolean {
  const r = rulesAt(y, to);
  return r ? r.wants(KIT, y, machineAt(y, to), n) : false;
}

// ---------- the one rule by which a piece hands a thing to another ----------

/** Each kind's hooks for taking a thing in, by its number: whether it wants it, has room for it, and takes it. */
const WANTS = RULES.map((r) => r.wants);
const ROOM = RULES.map((r) => r.room);
const GIVE = RULES.map((r) => r.give);
/**
 * 1 for each kind that takes a thing as a belt does, by the carriers' own hooks (`kinds/line.ts`):
 * anything, onto its tile while nothing is on it. Most of what a tick hands on goes onto such a tile,
 * so it is asked here, before any hook: what the hooks would say, without the calls.
 */
const PLAIN = Uint8Array.from(RULES, (r) => (r.wants === anything && r.room === empty && r.give === lay ? 1 : 0));

/** Whether the tile at `i` has something finished that it means to hand to the tile at `to`. */
export function ready(y: Yard, i: number, to: number): boolean {
  if (i < 0) return false;
  // A turn-taking crossing must not wait for an outlet serving an Arm.
  const wire = y.wire;
  if (wire && (wire.taken[to] ?? 0) >= 16 && outletMask(y, i, to)) return false;
  if (CARRIES[y.kind[i] ?? NONE] === 1 && wire) return readyCarrier(y, i, to, wire, DELIVERY);
  const r = rulesAt(y, i);
  const group = y.joined.get(i);
  if (group) return y.holders.out[group.r] !== NONE && !!joinedPort(group, to);
  const own = pieceOf(y, i);
  if (y.kind[i] === UNPACKER && (wire?.unpacking?.sent[holderOf(y, own)] ?? 0) >= UNPACKS_MOST) return false;
  return r ? r.ready(KIT, y, own, to) : false;
}

/** Whether the tile at `to` lets things in by turns (a joiner, or a splitter with ways in): a thing it refuses does not wait. */
export function takesTurns(y: Yard, to: number): boolean {
  if (to < 0) return false;
  const k = y.kind[to] ?? NONE;
  if (k === BELT) {
    const wire = y.wire;
    return wire !== null && ((wire.queue[wire.nodeOf[to] ?? -1] ?? 0) & OPPOSED) !== 0;
  }
  if (TAKES_TURNS[k] !== 1) return false;
  return RULES[k]?.turns(KIT, y, to) ?? false;
}

/**
 * Whether it is the turn of the way in `slot` of a piece whose ways in take turns (`ways` of them,
 * the next being `turn`): it waits for whoever's turn it is, so long as they have something ready to
 * give, the tile each way in takes from being `from`. A slot of -1 is no way in, never its turn.
 */
export function onTurn(
  k: Kit,
  y: Yard,
  to: number,
  slot: number,
  ways: number,
  turn: number,
  from: (k: Kit, y: Yard, to: number, s: number) => number,
): boolean {
  if (slot < 0) return false;
  if (owes(y, to, slot)) return true;
  for (let s = turn % ways; s !== slot; s = (s + 1) % ways) if (ready(y, from(k, y, to, s), to)) return false;
  return true;
}

/**
 * Whether the tile at `to` will take the thing `n` handed to it from the tile beside it on its side
 * `side` (a way), asked in three steps the rules answer apart: whether it takes things from that side
 * (`Wire.taken`, which `takes` reads too), whether it takes that thing (`wants`), and whether it has
 * room for it this tick (its kind's `room`).
 */
export function accepts(y: Yard, to: number, n: number, side: number, wire: Wire, drop = false): boolean {
  // For a drop the Arm already checked the physical side at rewire.
  if (!drop && (to < 0 || (((wire.taken[to] ?? 0) >> side) & 1) === 0)) return false;
  const k = y.kind[to] ?? NONE;
  if (k === BELT || k === JOINER) {
    const flags = wire.queue[wire.nodeOf[to] ?? -1] ?? 0;
    // The pair is already being offered in turn. Asking about the other
    // side again can reserve a place for a later item behind its sorter.
    if (flags & PAIRED || (k === BELT && !(flags & OPPOSED))) return carrierRoom(y, to, wire);
    return ROOM[JOINER]?.(KIT, y, to, n, side, wire, to) ?? false;
  }
  if (PLAIN[k] === 1) return carrierRoom(y, to, wire);
  // A piece of more than one tile takes on the tile handed to, by its ports (`Wire.taken`), and as itself.
  const own = machineAt(y, to);
  const takesIt = WANTS[k];
  const roomFor = ROOM[k];
  // A machine's, which most of what is not a belt is, by its own name (`tick.ts` says why).
  // `makerRoom` already requires `takesUpTo > 0`, which strictly implies `makerWants`.
  if (takesIt === makerWants && roomFor === makerRoom) return makerRoom(KIT, y, own, n, side, wire);
  return (
    takesIt !== undefined && roomFor !== undefined && takesIt(KIT, y, own, n) && roomFor(KIT, y, own, n, side, wire, to)
  );
}

/** Hands the thing `n` to the tile at `to` from its side `side`, `over` twenty-fourths past the edge at speed `vFrom`. */
function handTo(
  y: Yard,
  to: number,
  n: number,
  side: number,
  over: number,
  vFrom: number,
  fromWait: boolean,
  wire: Wire,
  depth: number,
): number {
  const k = y.kind[to] ?? NONE;
  if (CARRIES[k] === 1) {
    // A fast line may pass several goods through this tile without leaving
    // one there at tick end. Offer each arrival once, before it moves on.
    if (wire.taps && wire.taps[to] && pickedUp(y, to, n, wire)) return over;
    return handIntoCarrier(y, to, n, side, over, vFrom, fromWait, wire, deliveryOf(wire), depth);
  }
  const group = y.joined.get(to);
  if (group) giveJoined(KIT, y, group, n, wire);
  else GIVE[k]?.(KIT, y, pieceOf(y, to), n, side, over, wire, to);
  return over;
}

/**
 * The tile at `i` may have room for more, or for another thing: the tiles that may hand to it stop
 * waiting. They are the tiles beside it, and for a tunnel's far mouth, its way-in mouth. Each side is
 * woken without asking first whether it is on the map, which every hand-off would pay for: past the
 * end of a row is a tile at the other end of the next, which at worst tries again for nothing, and
 * past the top or bottom row is outside the array, where writing does nothing.
 */
export function roomBeside(y: Yard, i: number, waiting: Uint8Array): void {
  const w = y.land.w;
  waiting[i + 1] = 0;
  waiting[i - 1] = 0;
  waiting[i + w] = 0;
  waiting[i - w] = 0;
  // A far mouth is the one tile with a span below 0. This stays this small so that every hand-off has
  // it inlined: with the far mouth's case in it, it was not, and a line of belts ran 40% slower.
  if ((y.span[i] ?? 0) < 0) mouthBehind(y, i, waiting);
}

/**
 * The piece on a tile that holds things may have room, as `roomBeside`: for a piece of more than one
 * tile, every tile round it (`roomRound`). What carries is one tile, and asks `roomBeside` itself, so
 * that stays as small as it must.
 */
export function roomAt(y: Yard, i: number, waiting: Uint8Array): void {
  const group = y.joined.get(i);
  if (group) {
    for (let j = 0; j < group.neighbours.length; j++) waiting[group.neighbours[j] ?? -1] = 0;
  } else if (y.part[i] !== 0) roomRound(y, i, waiting);
  else roomBeside(y, i, waiting);
}

/** A tunnel's far mouth may have room: its way-in mouth stops waiting. */
function mouthBehind(y: Yard, i: number, waiting: Uint8Array): void {
  if (SPANS[y.kind[i] ?? NONE] !== 1) return;
  const mouth = otherMouth(y, i);
  if (mouth >= 0) waiting[mouth] = 0;
}

/**
 * The tile at `i` could not hand on what it holds to the tile at `to`, which had no room for it: it
 * waits. Not at a tile whose ways in take turns, which may let it in once the thing whose turn it is
 * goes another way, with nothing beside that tile changed, nor at a fast one more than one thing
 * hands into (`waitsOn`); there it tries again each tick.
 */
export function refused(y: Yard, i: number, to: number, wire: Wire): void {
  if (waitsOn(y, to, wire, DELIVERY)) wire.waiting[i] = 1;
}

/**
 * Hands what the tile at `i` carries to the tile at `to`, which it comes into by its side `side`, if
 * that tile takes it, with how far past the edge it had come. Says whether it did.
 */
export function passTo(y: Yard, i: number, to: number, side: number, wire: Wire): boolean {
  const n = y.item[i] ?? NONE;
  const del = deliveryOf(wire);
  if (!del.accepts(y, to, n, side, wire)) return false;
  const p = y.prog[i] ?? ACROSS;
  del.hand(y, to, n, side, p > ACROSS ? p - ACROSS : 0, CARRY[y.grade[i] ?? 0] ?? 0, p === ACROSS, wire, 0);
  y.item[i] = NONE;
  y.prog[i] = 0;
  y.via[i] = 0;
  roomBeside(y, i, wire.waiting);
  return true;
}

/** Hands what a piece with ways carries to its way out `way`, if the tile there takes it. Says whether it did. */
export const passWay = (y: Yard, i: number, way: number, wire: Wire): boolean =>
  passTo(y, i, wayOut(y, i, way), ((y.dir[i] ?? 0) + (WAY_TURN[way] ?? 0) + 2) & 3, wire);

/** Carrier headroom & step hooks exposed on `KIT` for kinds (`kinds/line.ts`, `kinds/splitter.ts`, `kinds/sorter.ts`, `kinds/joiner.ts`, `kinds/under.ts`). */
export const stepJunctionOf = (y: Yard, i: number, wire: Wire): void => stepJunction(y, i, wire, deliveryOf(wire));
export const stepTunnelOf = (y: Yard, i: number, wire: Wire): void =>
  stepTunnel(y, i, wire, wire.waiting, deliveryOf(wire));

/** A holder hands on its finished piece (its row `r`), to the tile ahead. Says whether it did. */
export function sendOut(y: Yard, i: number, r: number, wire: Wire): boolean {
  const h = y.holders;
  const n = h.out[r] ?? NONE;
  const to = ahead(y, i);
  const side = ((y.dir[i] ?? 0) + 2) & 3;
  if (!offer(y, to, n, side, wire)) {
    refused(y, i, to, wire);
    return false;
  }
  left(h, r);
  roomAt(y, i, wire.waiting);
  return true;
}

/** A holder offers its item to an adjacent tile or the Arm taking from
 * this outlet. Neither can fall through onto a belt crossed on the way. */
export function offer(y: Yard, to: number, n: number, side: number, wire: Wire): boolean {
  if (accepts(y, to, n, side, wire)) {
    handTo(y, to, n, side, 0, 0, true, wire, 0);
    return true;
  }
  if (!((wire.taken[to] ?? 0) & (16 << side))) return false;
  const r = handAtOutlet(y, to, n, side, wire);
  if (r < 0) return false;
  y.holders.also[r] = n;
  return true;
}

/** The Arms using this outlet, in the same bit order as passing pickups.
 * Where an adjacent Arm is sharing with a longer one, it gets first refusal. */
function armsAtOutlet(y: Yard, from: number, to: number, side: number, wire: Wire): number {
  const d = (side + 2) & 3;
  const long = ((wire.pickups?.[from] ?? 0) & (0x111 << d)) << 4;
  return y.kind[to] === LEAPFROG && !y.shut[to] && y.dir[to] === d ? long | (1 << d) : long;
}

/** The nearest free Arm set to take this item from this particular outlet.
 * A shut crate, sorter or splitter still chooses what it sends, if anything. */
function handAtOutlet(y: Yard, to: number, n: number, side: number, wire: Wire): number {
  const from = to + (y.land.step[side] ?? 0);
  const mask = armsAtOutlet(y, from, to, side, wire);
  for (let bit = (side + 2) & 3; mask >> bit !== 0; bit += 4) {
    if (!(mask & (1 << bit))) continue;
    const i = armAt(y, from, bit);
    if (!wants(y, i, n)) continue;
    const r = holderOf(y, i);
    if (y.holders.also[r] === NONE && y.holders.out[r] === NONE) return r;
  }
  return -1;
}

/** For walking a line outside the tick. A masked outlet hands to these
 * Arms instead of to the crossing. An ordinary outlet has no mask. */
export function outletMask(y: Yard, from: number, to: number): number {
  if (to < 0 || from < 0) return 0;
  const wire = wireOf(y);
  if (!wire.pickups || (wire.taken[to] ?? 0) < 16) return 0;
  const side = y.land.step.indexOf(from - to);
  if (side < 0 || !((wire.taken[to] ?? 0) & (16 << side))) return 0;
  return armsAtOutlet(y, from, to, side, wire);
}

/** Which piece an outlet feeds, even when it cannot take another item
 * right now. If none wants it, name the closest one in the refusal. */
export function receiver(y: Yard, from: number, to: number, n: number): number {
  const mask = outletMask(y, from, to);
  let nearest = to;
  for (let bit = 0; mask >> bit !== 0; bit++) {
    if (!(mask & (1 << bit))) continue;
    const i = armAt(y, from, bit);
    if (wants(y, i, n)) return i;
    if (nearest === to) nearest = i;
  }
  return nearest;
}

/** The Arm on one bit of a pickup mask. All these steps were checked at rewire. */
export function armAt(y: Yard, from: number, bit: number): number {
  return from + (y.land.step[bit & 3] ?? 0) * (1 + (bit >> 2));
}

/** In the low nibble a passing tap is adjacent. In the high nibble
 * the other mask gives the exact distance, two to four tiles. */
export function passingMask(wire: Wire, from: number): number {
  const taps = wire.taps?.[from] ?? 0;
  const far = taps >> 4;
  if (!far) return taps;
  return (taps & 15) | (((wire.pickups?.[from] ?? 0) & (far | (far << 4) | (far << 8))) << 4);
}

/** A passing item is offered in order of distance, then direction. The nearer
 * hand gets first refusal, including on a belt moving several items a tick. */
function pickedUp(y: Yard, from: number, n: number, wire: Wire): boolean {
  const mask = passingMask(wire, from);
  for (let bit = 0; mask >> bit !== 0; bit++)
    if (mask & (1 << bit) && pluck(y, armAt(y, from, bit), n, wire)) return true;
  return false;
}

/** Both an item resting on the belt and one arriving mid-tick must
 * match the Arm's choice and have a willing landing. */
export function pluck(y: Yard, i: number, n: number, wire: Wire): boolean {
  if (!wants(y, i, n)) return false;
  const d = y.dir[i] ?? 0;
  const r = holderOf(y, i);
  if (y.holders.also[r] !== NONE || y.holders.out[r] !== NONE) return false;
  if (!((wire.arms[r] ?? 0) & DROP)) return false;
  const to = nextOf(y, i);
  const side = (d + 2) & 3;
  // Work runs before the transport phase. Its transient headroom still
  // belongs to the last tick, so judge a carrier by the tile itself.
  if (carries(y.kind[to] ?? NONE)) {
    if (y.item[to] !== NONE || !wants(y, to, n)) return false;
  } else if (!accepts(y, to, n, side, wire, true)) return false;
  y.holders.also[r] = n;
  return true;
}

/** A distant landing opening cannot wake this Arm. Never cache a refusal here. */
export function landHop(y: Yard, i: number, r: number, wire: Wire): void {
  const to = nextOf(y, i);
  const side = ((y.dir[i] ?? 0) + 2) & 3;
  const n = y.holders.out[r] ?? NONE;
  if (!((wire.arms[r] ?? 0) & DROP) || !accepts(y, to, n, side, wire, true)) return;
  handTo(y, to, n, side, 0, 0, true, wire, 0);
  left(y.holders, r);
  // Only the pickup feeds this Arm. It can be a distant segment head or far mouth.
  wire.waiting[(wire.arms[r] ?? 0) >> SOURCE_SHIFT] = 0;
}

/** A fast belt can take a finished good before the machine itself steps.
 * The adjacent tile names the port. The machine's middle owns its stock.
 * Use the same hand-off as the machine, including the Unpacker’s limit. */
function pullPort(y: Yard, src: number, to: number, wire: Wire): boolean {
  const group = y.joined.get(src);
  if (group) {
    const port = joinedPort(group, to);
    return !!port && offerJoined(y, group, to, port.side, wire);
  }
  if (RULES[y.kind[src] ?? NONE]?.ready !== readyPorts) return false;
  const i = pieceOf(y, src);
  if (y.kind[i] === UNPACKER) return sendUnpacked(KIT, y, i, holderOf(y, i), wire);
  const ports = outsOf(y, i);
  for (let p = 0; p < ports.length; p++) if (portTo(y, i, p) === to) return sendPort(y, i, holderOf(y, i), p, wire);
  return false;
}

function joinedPort(group: Joined, to: number) {
  for (let j = 0; j < group.outlets.length; j++) {
    const port = group.outlets[j];
    if (port?.to === to) return port;
  }
  return undefined;
}

function offerJoined(y: Yard, g: Joined, to: number, side: number, wire: Wire): boolean {
  const n = y.holders.out[g.r] ?? NONE;
  if (n === NONE || !offer(y, to, n, side, wire)) return false;
  sentJoined(y, g);
  return true;
}

export function sendJoined(y: Yard, g: Joined, wire: Wire): void {
  if (y.holders.out[g.r] === NONE) return;
  const ports = g.outlets;
  for (let p = 0; p < ports.length; p++) {
    const o = ports[(p + y.tick) % ports.length];
    if (o) offerJoined(y, g, o.to, o.side, wire);
    if (y.holders.out[g.r] === NONE) break;
  }
}

/** A finished thing has left a holder's row: the next of the same it holds is ready (`Holders.more`), or none is. */
function left(h: Holders, r: number): void {
  const more = h.more[r] ?? 0;
  if (more > 0) h.more[r] = more - 1;
  else h.out[r] = NONE;
}

/**
 * A piece of more than one tile (its own tile `i`, its row `r`) hands what one of its ways out sends
 * (`port`: its finished thing, or its by-product) to the tile ahead of that way. Says whether it did.
 * One refused does not wait: its other way out may still send, so it tries again each tick.
 */
export function sendPort(y: Yard, i: number, r: number, port: number, wire: Wire): boolean {
  const o = outsOf(y, i)[port];
  const slot = o?.also ? y.holders.also : y.holders.out;
  const n = slot[r] ?? NONE;
  if (!o || n === NONE || !sendsThing(o, n)) return false;
  const w = y.land.w;
  const to = toward(y.land, i + o.dx + o.dy * w, o.way);
  const side = (o.way + 2) & 3;
  if (!offer(y, to, n, side, wire)) return false;
  if (o.also) slot[r] = NONE;
  else left(y.holders, r);
  roomRound(y, i, wire.waiting);
  return true;
}

/**
 * A piece of more than one tile (its own tile `i`, its row `r`) hands one of a thing it holds, `n`, not
 * one it finished, by its way out `port` to the tile ahead of that way: a launch pad's plain cells.
 * Says whether it did. One refused does not wait: it tries again on its next turn.
 */
export function sendHeld(y: Yard, i: number, r: number, port: number, n: number, wire: Wire): boolean {
  const o = outsOf(y, i)[port];
  if (!o || held(y.holders, r, n) === 0) return false;
  const to = toward(y.land, i + o.dx + o.dy * y.land.w, o.way);
  const side = (o.way + 2) & 3;
  if (!offer(y, to, n, side, wire)) return false;
  take(y.holders, r, n);
  roomRound(y, i, wire.waiting);
  return true;
}

/**
 * A piece of more than one tile (its own tile `i`) hands one of a thing it has made but does not hold
 * in its row, `n`, by its way out `port` to the tile ahead of that way: a box's (`kinds/box.ts`), which
 * counts what it has made itself. Says whether it did. One refused does not wait: it tries again next tick.
 */
export function sendMade(y: Yard, i: number, port: number, n: number, wire: Wire): boolean {
  const o = outsOf(y, i)[port];
  if (!o) return false;
  const to = toward(y.land, i + o.dx + o.dy * y.land.w, o.way);
  const side = (o.way + 2) & 3;
  if (!offer(y, to, n, side, wire)) return false;
  roomRound(y, i, wire.waiting);
  return true;
}

/** Why the piece on a tile never takes the thing `n`, as its kind says it, or null where it says nothing more than that it does not. */
export function refusing(y: Yard, to: number, n: number): string | null {
  const r = to < 0 ? undefined : rulesAt(y, to);
  return r ? r.refuses(KIT, y, pieceOf(y, to), n) : null;
}

/** Why the piece on a tile takes no `n` now though it takes it, other than having no room for more (`Hooks.notNow`); or null. */
export function notTaking(y: Yard, to: number, n: number): string | null {
  const r = to < 0 ? undefined : rulesAt(y, to);
  return r ? r.notNow(KIT, y, pieceOf(y, to), n) : null;
}

// ---------- the plumbing, worked out ----------

/** The yard's plumbing as it stands, worked out first if a change left it unknown. */
export const wireOf = (y: Yard): Wire => y.wire ?? rewire(y);

const NO_ARMS = new Int32Array(0);

/** Whether an Arm facing d can take from this exact outlet. Check the
 * individual port, not merely the anchor of a machine several tiles wide. */
export function facesArm(y: Yard, from: number, d: number): boolean {
  // Even an adjacent drop has its own destination. It cannot be diverted by a longer pickup.
  if (from < 0 || y.kind[from] === NONE || y.kind[from] === LEAPFROG) return false;
  if (y.part[from] !== 0 || y.joined.has(from)) {
    const own = machineAt(y, from);
    for (const o of outsOf(y, own)) if (o.way === d && own + o.dx + o.dy * y.land.w === from) return true;
    return false;
  }
  const to = toward(y.land, from, d);
  const ways = waysOf(y.kind[from] ?? NONE);
  for (let w = 0; w < ways; w++) if (wayOut(y, from, w) === to) return true;
  return ways === 0 && nextOf(y, from) === to;
}

/** The work of each entry is fixed until the plumbing changes. Keep it
 * in the low two bits of the entry so the tick reads it with the tile.
 * Even a land of 4096 by 4096 uses just 26 bits including the two here. */
export const SEGMENT = 0;
export const OUTPUT = 1;
export const JUNCTION = 2;
const OTHER = 3;

export const stepTile = (entry: number): number => entry >>> 2;

function handSteps(y: Yard, order: TileList, nodeOf: Wire["nodeOf"], segments: number): TileList {
  const steps = order.BYTES_PER_ELEMENT === 2 && y.kind.length > 16_384 ? new Int32Array(order.length) : order;
  for (let o = 0; o < order.length; o++) {
    const i = order[o] ?? 0;
    const node = nodeOf[i] ?? -1;
    const k = y.kind[i] ?? NONE;
    let action = OTHER;
    if (node >= 0) {
      if (node < segments) action = SEGMENT;
      else if (SPANS[k] !== 1) action = JUNCTION;
    } else if (RULES[k]?.hands === handOut && !y.joined.has(i)) action = OUTPUT;
    steps[o] = (i << 2) | action;
  }
  return steps;
}

/** Works out the yard's plumbing from what stands where. */
export function rewire(y: Yard): Wire {
  return together(wireSteps(y));
}

export function* wireSteps(y: Yard): Steps<Wire> {
  const lit = litOf(y);
  yield;
  const { kind } = y;
  const n = kind.length;
  // Keep the original tile order, including the covered tiles of large
  // machines. The first one reached can set the order of hand-offs.
  const occupied: number[] = [];
  const work: number[] = [];
  const joined: JoinedWork[] = [];
  const burners: number[] = [];
  // As the tick runs them (`Paced`): those with no clock, and those with one.
  const plain: number[] = [];
  const cold: number[] = [];
  const clocked: number[] = [];
  const fired: number[] = [];
  const gives: number[] = [];
  const reactors: number[] = [];
  const generators: number[] = [];
  // Power in thousandths: a piece draws its kind's power once for each power its grade draws (`drawnAt`), on its clock's curve (`drawOf`).
  let steady = y.inside ? 0 : y.open.depot * POWER;
  let demand = 0;
  for (let i = 0; i < n; i++) {
    const k = kind[i] ?? NONE;
    if (k === NONE) continue;
    occupied.push(i);
    const r = RULES[k];
    // A piece of more than one tile is listed once, by its own tile, and has power if any of its tiles has.
    if (!r || !isOwn(y, i) || carries(k)) continue;
    const g = y.joined.get(i);
    if (g) {
      if (g.i === i) {
        const run = pacedGroup(y, g, lit);
        if (run) {
          work.push(i);
          joined.push(run);
          demand += run.draw;
        }
      }
      continue;
    }
    if ((y.part[i] === 0 ? lit[i] : litBig(y, lit, i)) !== 1) continue;
    const c = clockAt(y.holders, holderOf(y, i));
    const burns = BURNS[k];
    if (k === REACTOR) reactors.push(i);
    else if (k === GENERATOR) generators.push(i);
    else if (r.work !== null) {
      work.push(i);
      (c ? clocked : plain).push(i);
      demand += drawOf(y, i);
    } else if (r.steady !== null) steady += r.steady(KIT, y, i);
    else if (burns) {
      burners.push(i);
      if (!c) cold.push(i);
      else {
        fired.push(i);
        gives.push(givesAt(burns.gives, c));
      }
    }
  }
  const every = { work: tileList(work, n), burners: tileList(burners, n) };
  const taken = new Uint8Array(n);
  for (const i of occupied) taken[i] = sidesTaken(y, i);
  let redirects = false;
  let atOutlet: Map<number, number[]> | undefined;
  let arms = NO_ARMS;
  let taps: Uint8Array | null = null;
  let pickups: Uint16Array | null = null;
  for (let i = kind.indexOf(LEAPFROG); i >= 0; i = kind.indexOf(LEAPFROG, i + 1)) {
    const d = y.dir[i] ?? 0;
    const pickup = hopPickup(y, i);
    const from = pickupOf(y, i);
    const passing = lit[i] === 1 && kind[from] === BELT && y.dir[from] !== d;
    if (arms === NO_ARMS) arms = new Int32Array(y.holders.size);
    // A landing takes a drop even if a different Arm diverts the adjacent
    // outlet on that side. Read the physical inlet before any redirection.
    const dest = nextOf(y, i);
    const side = (d + 2) & 3;
    const drop = dest >= 0 && (sidesTaken(y, dest) & (1 << side)) !== 0;
    arms[holderOf(y, i)] = armSetting(y, i, from, passing, drop);
    if (passing) {
      taps ??= new Uint8Array(n);
      taps[from] = (taps[from] ?? 0) | (1 << (d + (pickup === 1 ? 0 : 4)));
    }
    if (pickup === 1 || (!passing && !facesArm(y, from, d))) continue;
    pickups ??= new Uint16Array(n);
    pickups[from] = (pickups[from] ?? 0) | (1 << (d + (pickup - 2) * 4));
    if (passing) continue;
    if (carries(kind[from] ?? NONE)) redirects = true;
    atOutlet ??= new Map();
    const source = machineAt(y, from);
    const list = atOutlet.get(source);
    if (list) list.push(i);
    else atOutlet.set(source, [i]);
    // Route that one outlet to the Arm. The crossing must neither join its
    // belt segment nor pull its goods into a fast merge. Other sides stay open.
    const to = toward(y.land, from, d);
    taken[to] = ((taken[to] ?? 0) & ~(1 << side)) | (16 << side);
  }
  yield;
  for (const [t, g] of y.joined) if (g.i === t) connectGroup(y, g, taken);
  const { order, ...transport } = yield* compileTransport(y, occupied, taken, DELIVERY, taps, atOutlet);
  yield;
  const recipes = ALL_KINDS.map((k) => recipesFor(y.open, k));
  const wire: Wire = {
    factories: Array.from(y.factories.values()).toSorted((a, b) => a.tile - b.tile),
    ...transport,
    handSteps: handSteps(y, order, transport.nodeOf, transport.segCount),
    unpacking: kind.includes(UNPACKER) ? { sent: new Uint8Array(y.holders.size), powered: false } : null,
    arms,
    taps,
    pickups,
    redirects,
    receiving: -1,
    taken,
    joined,
    work: every.work,
    burners: every.burners,
    paced: pacedOf(y, every, { plain, cold, clocked, fired, gives }),
    // An automatic maker must keep choosing its old recipes when equipment
    // unlocks, even when two recipes share the same inputs.
    recipes: recipes.map((rs) => rs.filter((r) => !ITEM_INFO[r.out]?.equipment)),
    allowsRecipe: allowedRecipes(recipes, ITEM_COUNT),
    steady,
    demand,
    heat: heatOf(y, reactors, generators),
    waiting: new Uint8Array(n),
    waitingFrom: y.rev,
    phase: 0,
  };
  y.wire = wire;
  y.demand = demand;
  const { paced } = wire;
  y.supply = steady + burningNow(y, paced.burners) + heatGiven(y, wire.heat);
  for (let b = 0; b < paced.fired.length; b++) if (paced.gave[b] === 1) y.supply += paced.gives[b] ?? 0;
  return wire;
}

/**
 * The tick's lists (`Paced`): with no piece clocked, the plain ones are every one (`every`); else
 * those with none, and those with one apart, each clocked burner with what it gives and whether it
 * burns as it stands (`alight`).
 */
function pacedOf(
  y: Yard,
  every: { readonly work: TileList; readonly burners: TileList },
  lists: Readonly<Record<"plain" | "cold" | "clocked" | "fired" | "gives", readonly number[]>>,
): Paced {
  const n = y.kind.length;
  const { plain, cold, clocked, fired, gives } = lists;
  return {
    plain: plain.length === every.work.length ? every.work : tileList(plain, n),
    clocked: tileList(clocked, n),
    burners: fired.length === 0 ? every.burners : tileList(cold, n),
    fired: tileList(fired, n),
    gives: Int32Array.from(gives),
    gave: Uint8Array.from(fired, (i) => (alight(KIT, y, i) ? 1 : 0)),
  };
}

/** The power what burns gives as it stands, in thousandths: each burning now (`alight`), as its kind says (`KindDef.burns`). */
function burningNow(y: Yard, burners: TileList): number {
  let burning = 0;
  for (let b = 0; b < burners.length; b++) {
    const i = burners[b] ?? 0;
    if (alight(KIT, y, i)) burning += BURNS[y.kind[i] ?? NONE]?.gives ?? 0;
  }
  return burning;
}

/** Static transport-line callbacks shared across ticks with zero allocation. */
export const DELIVERY: Delivery = {
  accepts,
  hand: handTo,
  roomBeside,
  takesTurns,
  ready,
  nextOf,
  wayOut,
  portTo,
  pullPort,
  drain,
};

/** The carrier hands immediately after a successful offer. Remember the
 * receiver only for this pair of calls. An internal arrival at a tunnel's
 * far mouth has no offer and must never be taken from the surface above it. */
const PICKING_UP: Delivery = {
  ...DELIVERY,
  accepts(y, to, n, side, wire) {
    if (!((wire.taken[to] ?? 0) & (16 << side))) return accepts(y, to, n, side, wire);
    wire.receiving = handAtOutlet(y, to, n, side, wire);
    return wire.receiving >= 0;
  },
  hand(y, to, n, side, over, vFrom, fromWait, wire, depth) {
    const r = wire.receiving;
    if (r < 0) return handTo(y, to, n, side, over, vFrom, fromWait, wire, depth);
    wire.receiving = -1;
    y.holders.also[r] = n;
    return over;
  },
};

export const deliveryOf = (wire: Wire): Delivery => (wire.redirects ? PICKING_UP : DELIVERY);

/** The tile a piece of more than one tile's way out `port` sends to, or -1. */
export function portTo(y: Yard, i: number, port: number, item?: number): number {
  const o = outsOf(y, i)[port];
  if (!o) return -1;
  const from = i + o.dx + o.dy * y.land.w;
  const to = toward(y.land, from, o.way);
  return item === undefined ? to : receiver(y, from, to, item);
}

/** The power there is and the power drawn; the share of ticks the machines work on (`pace`), and as every screen says it (`speed`). */
export interface Power {
  readonly supply: number;
  readonly demand: number;
  readonly pace: number;
  /**
   * The whole per cent of ticks they work, rounded down, so a yard a little short is at 99%, never
   * at 100%: worked out in whole thousandths of power, which no rounding of a fraction moves.
   */
  readonly speed: number;
}

/** An underclocked floor runs on a share of the ticks. Show its average draw,
 * so the power meter doesn't flash on and off as the shell earns a tick. */
export function floorPace(f: Factory): number {
  const { yard, tile } = f;
  if (!litBig(yard, yard.lit, tile)) return 0;
  const r = holderOf(yard, tile);
  return yard.holders.den[r] ? (yard.holders.num[r] ?? 0) / (yard.holders.den[r] ?? 1) : 1;
}

export function power(y: Yard): Power {
  if (y.inside) return power(y.inside.yard);
  const wire = wireOf(y);
  let { demand, supply } = y;
  for (const f of wire.factories) {
    const pace = floorPace(f);
    if (!pace) continue;
    const floor = wireOf(f.floor);
    demand += floor.demand * pace;
    supply += f.floor.supply * pace;
  }
  const short = demand > supply;
  return {
    supply: supply / POWER,
    demand: demand / POWER,
    pace: short ? supply / demand : 1,
    speed: short ? Math.floor((supply * 100) / demand) : 100,
  };
}

/** A stage finished or a pad setting retired. Only the settings, slots and next
 * commission can change. Keep the yards' power and plumbing, even on the last flight. */
function finishFreight(y: Yard): void {
  y.open = openFor(y, (y.home ?? y).outposts.length);
  y.rev++;
  if (y.hand === -1) hold(y, nextHand(y.open));
}

/** How many of each thing the piece on a tile may hold, as its kind says (`Hooks.most`). */
const mostHeld = (y: Yard, i: number, n: number): number => rulesAt(y, i)?.most(KIT, y, pieceOf(y, i), n) ?? 0;

/** A whole number from 0 to `most`, or null. */
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;

/**
 * The kit: what of the rules each kind's hooks are given (`kinds/kind.ts`). A kind uses only this,
 * so whatever a kind can do to a yard is here to read.
 */
export const KIT: Kit = {
  // The tables.
  BELT,
  CRATE,
  HATCH,
  isFactory,
  NONE,
  ITEM_COUNT,
  ALL_ITEMS,
  ITEM_INFO,
  RECIPE,
  GOALS,
  FOLIOS,
  RESEARCH_WORTH,
  ASK,
  givenWorth,
  DEADFALL,
  PACE,
  PACE_MOST,
  CARRY,
  ACROSS,
  POWER,
  TOP,
  TINTS,
  SPAN_MOST,
  WORK_OF,
  FIXED,
  SINKS,
  KIND_INFO,
  MIX_OF,
  GROW_OF,
  places,
  givesTwo,
  placeAfter,
  GATHERING,
  GATHER_WORK,
  LEAPFROG,
  TINTED,
  GRADED,
  isItem,
  isKind,
  isRaw,
  isLoad,
  loadHolds,
  isFolio,
  isMaker,
  drawnAt,
  drawOf,
  clockAt,
  holdsMost,
  timesOf,
  makesThing,
  TIMES_MOST,
  BUFFER,
  locked,
  recipesFor,
  makes,
  mixPerMinute,
  mixShare,
  gathers,
  gathersAt,
  growPerMinute,
  grownPerRun,
  MINUTE,
  carried,
  BURNS,
  CHARGED,
  rocketSet,
  FIRST_ROCKET,
  PAD_HOLDS,
  forNothing,
  hasProjectKey,
  flew(y, rocket) {
    if (y.projects && fitFlight(y.projects, rocket)) finishFreight(y);
  },
  REACTOR_INFO,
  ROD,
  SPENT,
  toBeat,
  whole,
  // The yard's reads and writes.
  holderOf: machineRow,
  tunnelOf,
  put,
  take,
  held,
  enough,
  counts,
  changed,
  place,
  tunnelRow,
  insTo,
  shutTo,
  unpackWays,
  mostHeld,
  // The tiles about a piece.
  DX,
  DY,
  WAY_TURN,
  at,
  kindAt,
  ground,
  toward,
  besideWater,
  gatheredAt,
  ahead,
  behind,
  wayIn,
  farMouth,
  otherMouth,
  // Who hands to whom, and the one rule of handing a thing on.
  nextOf,
  carries,
  closedOf: closedWays,
  wayOut,
  waysOf,
  sendsOf,
  takes,
  wants,
  ready,
  takesTurns,
  onTurn,
  passTo,
  passWay,
  carrierRoom,
  stepJunction: stepJunctionOf,
  stepTunnel: stepTunnelOf,
  farOnTurn: (y, far, slot, wire) => farOnTurn(y, far, slot, wire, DELIVERY),
  pluck,
  landHop,
  sendOut,
  sendPort,
  sendHeld,
  sendMade,
  boxRun,
  pieceOf,
  portTo,
  receiver,
  outsOf,
  sendsThing,
  takesAt,
  refused,
  refusing,
  notTaking,
  roomBeside: roomAt,
  wireOf,
  // What reaches the depot and the research; power.
  crossed,
  deliver,
  giveClearing,
  giveGoal,
  giveResearch,
  litOf,
  litAt,
  litBig,
  pace: (y: Yard): number => power(y).pace,
};
