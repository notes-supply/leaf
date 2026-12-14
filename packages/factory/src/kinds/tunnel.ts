/**
 * The tunnel: a belt that runs under 1 to 3 tiles (more, as goals raise `span`) and comes up on the
 * other side. It is two pieces set down and taken up together: the way-in mouth, which takes things
 * in from behind (and with wide mouths from behind, left and right by default, plus ahead when
 * opened, with any of its four sides toggleable via `shut` bits 0..2 for behind/left/right and
 * `ins` bit 0 for ahead) and holds what is under the ground in a row of `tunnels` (`span` positive),
 * and the far mouth (`span` negative), which hands on ahead as a belt — or, with wide mouths, can be
 * turned to send left or right (`first`, kept as `2` left / `3` right, `0` ahead) and takes things
 * in from its other two sides in turn with the tunnel (`farOnTurn`, toggleable via `shut` bits 0..2
 * for ahead/left/right), its next way in kept in `turn`.
 * Laid over one of its kind, a tunnel is only raised or lowered (or, on paste, its mouth ways set).
 */
import type { Lay } from "../build.ts";
import type { KeptPiece } from "../cells.ts";
import type { Kept, Piece } from "../pieces.ts";
import type { Open } from "../tables.ts";
import type { Dir } from "../tiles.ts";
import type { Wire, Yard } from "../yard.ts";
import { gradeKept, tintKept, upTo } from "./kept.ts";
import { kind, type Unchecked } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { anything, carrierCondition, carrierWords, lay, readyAhead } from "./line.ts";
import { direction } from "./ports.ts";
import { passUnder } from "./under.ts";

/**
 * The way a tunnel's far mouth sends things out: 0 ahead (default), 1 left (`first === 2`),
 * 2 right (`first === 3`).
 */
export const farWay = (y: { readonly first: Uint8Array }, i: number): 0 | 1 | 2 =>
  y.first[i] === 2 ? 1 : y.first[i] === 3 ? 2 : 0;

/** The direction a tunnel's far mouth sends things out: ahead, left or right of its tunnel's axis. */
export function farDir(y: { readonly dir: Uint8Array; readonly first: Uint8Array }, i: number): Dir {
  const w = farWay(y, i);
  const out = ((y.dir[i] ?? 0) + (w === 1 ? 3 : w === 2 ? 1 : 0)) & 3;
  return out === 1 ? 1 : out === 2 ? 2 : out === 3 ? 3 : 0;
}

/**
 * Quarter-turn offsets from the tunnel's axis `d` for a far mouth's three ways in, indexed by
 * `farWay`: slot 0 is always the tunnel itself (behind, `2`), and slots 1 and 2 are the two
 * remaining non-output sides in clockwise order.
 */
const FAR_IN = [
  [2, 3, 1],
  [2, 0, 1],
  [2, 3, 0],
] as const;

/** Way index (`0` ahead, `1` left, `2` right) in `y.shut[far]` for each far mouth input slot (1 and 2), indexed by `farWay`. */
const FAR_SLOT_WAY = [
  [0, 1, 2],
  [0, 0, 2],
  [0, 1, 0],
] as const;

/** The side of a far mouth that its way in `slot` (0 tunnel, 1 first side, 2 second side) enters from. */
export function farInDir(y: { readonly dir: Uint8Array; readonly first: Uint8Array }, i: number, slot: number): Dir {
  const side = ((y.dir[i] ?? 0) + (FAR_IN[farWay(y, i)]?.[slot] ?? 2)) & 3;
  return side === 1 ? 1 : side === 2 ? 2 : side === 3 ? 3 : 0;
}

/** Which of a far mouth's ways in the side `side` is: 0 behind (tunnel), 1 or 2 a side input, -1 its output side. */
export function farSlot(y: { readonly dir: Uint8Array; readonly first: Uint8Array }, i: number, side: number): number {
  const off = (side - (y.dir[i] ?? 0)) & 3;
  const slots = FAR_IN[farWay(y, i)];
  if (!slots) return -1;
  return off === slots[0] ? 0 : off === slots[1] ? 1 : off === slots[2] ? 2 : -1;
}

/** Whether a far mouth's surface input slot `slot` (1 or 2) is shut. */
export function farSlotShut(
  y: { readonly first: Uint8Array; readonly shut: Uint8Array },
  i: number,
  slot: number,
): boolean {
  if (slot !== 1 && slot !== 2) return false;
  const w = FAR_SLOT_WAY[farWay(y, i)][slot];
  return (((y.shut[i] ?? 0) >> w) & 1) === 1;
}

/** Converts a far mouth's packed 2-bit slot-shut mask (`bits & 3`) into its `y.shut` bitmask (`0..7`). */
export function farShutFromBits(out: 0 | 1 | 2, bits: number): number {
  const slots = FAR_SLOT_WAY[out];
  return ((bits & 1) !== 0 ? 1 << slots[1] : 0) | ((bits & 2) !== 0 ? 1 << slots[2] : 0);
}

/** Packs a far mouth's two non-output shut bits into 2 bits (`0..3`), for blueprint/copy `Piece.ins >> 1`. */
export const farShutToBits = (y: { readonly first: Uint8Array; readonly shut: Uint8Array }, i: number): number =>
  (farSlotShut(y, i, 1) ? 1 : 0) | (farSlotShut(y, i, 2) ? 2 : 0);

/** Whether a tunnel mouth at tile `i` accepts items from world direction `side` (assuming wide mouths are open). */
export function mouthSideOpen(
  y: {
    readonly dir: Uint8Array;
    readonly span: Int8Array;
    readonly shut: Uint8Array;
    readonly first: Uint8Array;
    readonly ins: Uint8Array;
  },
  i: number,
  side: Dir,
): boolean {
  const off = (side - (y.dir[i] ?? 0)) & 3;
  if ((y.span[i] ?? 0) > 0) {
    if (off === 0) return ((y.ins[i] ?? 0) & 1) === 1;
    const bit = off === 2 ? 1 : off === 3 ? 2 : 4;
    return ((y.shut[i] ?? 0) & bit) === 0;
  }
  if (off === 2 || side === farDir(y, i)) return false;
  const bit = off === 0 ? 1 : off === 3 ? 2 : 4;
  return ((y.shut[i] ?? 0) & bit) === 0;
}

/** Where a tunnel going in at (x, y) facing `d` would come up: the nearest clear tile beyond one to as many as it may run under, or the end of `span`. */
export function exitOf(
  k: Kit,
  y: Yard,
  x: number,
  z: number,
  d: number,
  span?: number,
): { x: number; y: number; span: number } | null {
  const most = span ?? y.open.span;
  if (most < 1 || most > y.open.span) return null;
  for (let s = 1; s <= most; s++) {
    if (!digs(k, y, x + (k.DX[d & 3] ?? 0) * s, z + (k.DY[d & 3] ?? 0) * s)) return null;
    if (span !== undefined && s < span) continue;
    const ex = x + (k.DX[d & 3] ?? 0) * (s + 1);
    const ey = z + (k.DY[d & 3] ?? 0) * (s + 1);
    if (k.ground(y, ex, ey) === null && k.kindAt(y, ex, ey) === k.NONE) return { x: ex, y: ey, span: s };
  }
  return null;
}

/** Whether a tunnel may pass under a tile: under anything but the depot. */
export const digs = (k: Kit, y: Yard, x: number, z: number): boolean => k.FIXED[k.kindAt(y, x, z)] !== 1;

function underDepot(k: Kit, y: Yard, x: number, z: number, d: number, span?: number): boolean {
  for (let s = 1; s <= (span ?? y.open.span); s++)
    if (!digs(k, y, x + (k.DX[d & 3] ?? 0) * s, z + (k.DY[d & 3] ?? 0) * s)) return true;
  return false;
}

/** Why a tunnel cannot go in here facing `d`: nowhere to come up, or the depot in the way. */
function refusal(k: Kit, y: Yard, i: number, d: number, l: Lay): string | null {
  const x = i % y.land.w;
  const z = Math.floor(i / y.land.w);
  if (exitOf(k, y, x, z, d, l.span)) return null;
  return underDepot(k, y, x, z, d, l.span)
    ? "A tunnel cannot go under the depot"
    : `A tunnel needs a free tile to come up on, 1 to ${y.open.span} tiles ${direction(d)}`;
}

/**
 * Laid over one of its kind, a tunnel only raises or lowers; and one asked for with its span (as a
 * blueprint or a copy asks) only the tunnel going in here, that way, that far — also at the same
 * grade when pasting, so carried items in a matching tunnel can be cleared.
 */
function relaid(_k: Kit, y: Yard, i: number, d: number, grade: number, l: Lay): string | null {
  const other = (l.span ?? 0) > 0 && (y.span[i] !== l.span || y.dir[i] !== d);
  if (other) return "Something is here already";
  return y.grade[i] === grade && !l.paste ? "Something is here already" : null;
}

/** Updates a way-in mouth's `shut` and `ins` from `m`, returning whether anything changed. */
function applyNearWays(y: Yard, near: number, m: NonNullable<Lay["mouth"]>): boolean {
  if (near < 0 || (y.span[near] ?? 0) <= 0) return false;
  const shut = m.shut & 7;
  const ins = m.ins & 1;
  if (y.shut[near] === shut && y.ins[near] === ins) return false;
  y.shut[near] = shut;
  y.ins[near] = ins;
  return true;
}

/** Updates a far mouth's `first` and `shut` from `m`, returning whether anything changed. */
function applyFarWays(y: Yard, far: number, m: NonNullable<Lay["mouth"]>): boolean {
  if (far < 0 || (y.span[far] ?? 0) >= 0) return false;
  const first = m.far === 1 ? 2 : m.far === 2 ? 3 : 0;
  const shut = farShutFromBits(m.far, (m.ins >> 1) & 3);
  if (y.first[far] === first && y.shut[far] === shut) return false;
  y.first[far] = first;
  y.shut[far] = shut;
  return true;
}

/** Sets a tunnel's way-in and far-mouth side settings together, once wide mouths are unlocked. */
function applyMouthWays(k: Kit, y: Yard, near: number, far: number, m: NonNullable<Lay["mouth"]>): void {
  if (k.locked(y.open, { mouths: true }) !== null) return;
  const nearChanged = applyNearWays(y, near, m);
  const farChanged = applyFarWays(y, far, m);
  if (nearChanged || farChanged) k.changed(y);
}

/** Set down as its way-in mouth on the tile `i`: its row for what is under the ground, and the far mouth where it comes up. */
function lays(k: Kit, y: Yard, i: number, d: number, grade: number, l: Lay): readonly number[] {
  const exit = exitOf(k, y, i % y.land.w, Math.floor(i / y.land.w), d, l.span);
  const own = y.kind[i] ?? k.NONE;
  if (!exit || !k.isKind(own)) return [];
  y.span[i] = exit.span;
  k.tunnelRow(y, i);
  const far = k.at(y, exit.x, exit.y);
  k.place(y, far, own, d, grade);
  y.span[far] = -exit.span;
  if (l.mouth !== undefined) applyMouthWays(k, y, i, far, l.mouth);
  return [far];
}

/** Updates a relaid tunnel's mouth settings when pasted from a copy or blueprint (ordinary `lay` keeps them). */
function laid(k: Kit, y: Yard, i: number, l: Lay): void {
  if (!l.paste || l.mouth === undefined) return;
  const span = y.span[i] ?? 0;
  if (span === 0) return;
  applyMouthWays(k, y, span > 0 ? i : k.otherMouth(y, i), span < 0 ? i : k.otherMouth(y, i), l.mouth);
}

/** Toggles one bit in `y.shut[i]`, calling `k.changed(y)` when it moves. */
function toggleShutBit(k: Kit, y: Yard, i: number, bit: number, open: boolean): void {
  const was = y.shut[i] ?? 0;
  const shut = open ? was & ~bit : was | bit;
  if (shut === was) return;
  y.shut[i] = shut;
  k.changed(y);
}

/** Opens or shuts one intake side on a way-in mouth (offset `off` quarter turns right from its axis). */
function setWayInSide(k: Kit, y: Yard, i: number, off: number, open: boolean): null {
  if (off === 0) {
    const next = open ? 1 : 0;
    if (((y.ins[i] ?? 0) & 1) !== next) {
      y.ins[i] = next;
      k.changed(y);
    }
    return null;
  }
  toggleShutBit(k, y, i, off === 2 ? 1 : off === 3 ? 2 : 4, open);
  return null;
}

/** Opens or shuts one intake side on a far mouth (`dir` world direction, offset `off` from its axis). */
function setFarSide(k: Kit, y: Yard, i: number, dir: Dir, off: number, open: boolean): string | null {
  if (off === 2) return "A tunnel's exit cannot take items from behind its hood";
  if (dir === farDir(y, i)) return "That side sends items out";
  toggleShutBit(k, y, i, off === 0 ? 1 : off === 3 ? 2 : 4, open);
  return null;
}

/** Opens or shuts one side of a tunnel mouth for intake (`mouth`), once wide mouths are unlocked. */
function setMouthSide(k: Kit, y: Yard, i: number, dir: Dir, open: boolean): string | null {
  const lock = k.locked(y.open, { mouths: true });
  if (lock !== null) return lock;
  const off = (dir - (y.dir[i] ?? 0)) & 3;
  return (y.span[i] ?? 0) > 0 ? setWayInSide(k, y, i, off, open) : setFarSide(k, y, i, dir, off, open);
}

/** Bitmask of world sides shut on a way-in mouth (with wide mouths): bits in `shut` plus ahead unless `ins & 1`. */
function wayInShutMask(y: Yard, i: number, d: number): number {
  const shut = y.shut[i] ?? 0;
  return (
    ((shut & 1) !== 0 ? 1 << ((d + 2) & 3) : 0) |
    ((shut & 2) !== 0 ? 1 << ((d + 3) & 3) : 0) |
    ((shut & 4) !== 0 ? 1 << ((d + 1) & 3) : 0) |
    (((y.ins[i] ?? 0) & 1) === 0 ? 1 << (d & 3) : 0)
  );
}

/** Bitmask of world sides closed on a far mouth (with wide mouths): hood, active exit, and `shut`. */
function farShutMask(y: Yard, i: number, d: number): number {
  const shut = (y.shut[i] ?? 0) | (1 << farWay(y, i));
  return (
    (1 << ((d + 2) & 3)) |
    ((shut & 1) !== 0 ? 1 << (d & 3) : 0) |
    ((shut & 2) !== 0 ? 1 << ((d + 3) & 3) : 0) |
    ((shut & 4) !== 0 ? 1 << ((d + 1) & 3) : 0)
  );
}

/**
 * The sides a mouth takes things in from: without wide mouths, a way-in mouth takes from behind
 * alone and a far mouth from none; with wide mouths, a way-in mouth takes from behind, left and
 * right by default (each shuttable via `shut`) plus ahead when opened (`ins & 1`), and a far mouth
 * takes from whichever of its two non-output sides are not shut (`shut`).
 */
function sides(k: Kit, y: Yard, i: number): number {
  const base = k.takesAt(y, i);
  const d = y.dir[i] ?? 0;
  if (!y.open.mouths) return (y.span[i] ?? 0) > 0 ? base : 0;
  return base & ~((y.span[i] ?? 0) > 0 ? wayInShutMask(y, i, d) : farShutMask(y, i, d));
}

/** Whether it is the turn of a surface side feeding a far mouth (slot 1 or 2). */
function farSideOnTurn(k: Kit, y: Yard, i: number, side: number, wire: Wire): boolean {
  const slot = farSlot(y, i, side);
  return slot > 0 && k.farOnTurn(y, i, slot, wire);
}

/** Room for a thing from its side `side`: a carrier's, and at the far mouth, that side's turn. */
const room = (k: Kit, y: Yard, i: number, _n: number, side: number, wire: Wire): boolean =>
  k.carrierRoom(y, i, wire) && ((y.span[i] ?? 0) > 0 || farSideOnTurn(k, y, i, side, wire));

/** Whether its ways in take turns: a far mouth something hands into from a side, with wide mouths. */
const turns = (k: Kit, y: Yard, i: number): boolean =>
  (y.span[i] ?? 0) < 0 && y.wire?.tunnelTurns[k.tunnelOf(y, k.otherMouth(y, i))] === 1;

/** What it keeps: its colour, its shut ways, its turned exit (`first`), its packed `ins` bits, and its grade. */
function keeps(k: Kit, _kind: number, v: Unchecked): Kept {
  const shut = upTo(v.shut, 7) ? v.shut : 0;
  const ins = upTo(v.ins, 7) ? v.ins : 0;
  return {
    ...tintKept(k, v),
    ...(shut > 0 ? { shut } : {}),
    ...(v.first === 1 || v.first === 2 ? { first: v.first } : {}),
    ...(ins > 0 ? { ins } : {}),
    ...gradeKept(k, v),
  };
}

/** Sets a tunnel mouth's ways from a combined blueprint/copy `Kept`, once wide mouths are unlocked. */
function waysTo(k: Kit, y: Yard, i: number, kept: Kept): void {
  const open = k.locked(y.open, { mouths: true }) === null;
  if ((y.span[i] ?? 0) > 0) {
    y.shut[i] = open ? (kept.shut ?? 0) & 7 : 0;
    y.first[i] = 0;
    y.ins[i] = open ? (kept.ins ?? 0) & 1 : 0;
    return;
  }
  if ((y.span[i] ?? 0) < 0 && open) {
    const out: 0 | 1 | 2 = kept.first === 1 ? 1 : kept.first === 2 ? 2 : 0;
    y.first[i] = out === 1 ? 2 : out === 2 ? 3 : 0;
    y.shut[i] = farShutFromBits(out, ((kept.ins ?? 0) >> 1) & 3);
    y.ins[i] = 0;
    return;
  }
  y.shut[i] = 0;
  y.first[i] = 0;
  y.ins[i] = 0;
}

/** Why a yard may not have one kept so: any turned exit or toggled mouth side needs wide mouths. */
const locks = (k: Kit, open: Open, p: Piece): string | null =>
  p.first === 1 || p.first === 2 || (p.shut ?? 0) !== 0 || (p.ins ?? 0) !== 0 ? k.locked(open, { mouths: true }) : null;

/** A kept tunnel mouth's per-tile settings (`o.ways`, and `o.turn` on the far mouth), put back. */
function onto(k: Kit, y: Yard, i: number, _r: number, o: KeptPiece): void {
  const open = k.locked(y.open, { mouths: true }) === null;
  const u = k.unpackWays(k.whole(o.ways, 255) ?? 0);
  if ((y.span[i] ?? 0) > 0) {
    y.shut[i] = open ? u.shut & 7 : 0;
    y.first[i] = 0;
    y.ins[i] = open ? u.ins & 1 : 0;
    return;
  }
  if ((y.span[i] ?? 0) < 0) {
    y.turn[i] = k.whole(o.turn, 2) ?? 0;
    if (!open) {
      y.first[i] = 0;
      y.shut[i] = 0;
      y.ins[i] = 0;
      return;
    }
    const way: 0 | 1 | 2 = u.first === 1 ? 1 : u.first === 2 ? 2 : 0;
    y.first[i] = way === 1 ? 2 : way === 2 ? 3 : 0;
    y.shut[i] = u.shut & 7 & ~(1 << way);
    y.ins[i] = 0;
  }
}

/** A tunnel's far mouth advances the entire unified tunnel transport line (`wayIn + under + farMouth`). */
function hands(k: Kit, y: Yard, i: number, wire: Wire): void {
  if ((y.span[i] ?? 0) < 0) passUnder(k, y, i, wire);
}

export const tunnel = kind({
  name: "tunnel",
  info: {
    name: "Tunnel",
    cost: 12,
    draw: 0,
    gives: 0,
    what: "A belt that runs under 1 to 3 tiles and comes up on the other side.",
  },
  graded: true,
  carries: true,
  tint: "line",
  fast: true,
  spans: true,
  deeper: { past: 5, each: 2 },
  owns: ["span"],
  // Its way-in mouth takes things in from behind, and with wide mouths from behind, left and right
  // by default (plus ahead when opened), with every side toggleable; its far mouth takes from
  // whichever of its two non-output sides are open (`sides`). What it carries it hands by its hooks:
  // under the ground to its far mouth, then out along `farDir`.
  ports: {
    in: [
      [0, 0, 2],
      [0, 0, 1, "mouths"],
      [0, 0, 3, "mouths"],
      [0, 0, 0, "mouths"],
    ],
    out: [],
  },
  rules: {
    sides,
    next: (k, y, i) => ((y.span[i] ?? 0) > 0 ? k.farMouth(y, i) : k.toward(y.land, i, farDir(y, i))),
    wants: anything,
    room,
    give: lay,
    turns,
    hands,
    ready: readyAhead,
    refusal,
    over: relaid,
    lays,
    laid,
    asLaid: (_k, p: Piece): Lay => ({
      ...p,
      mouth: { shut: p.shut ?? 0, far: p.first === 1 ? 1 : p.first === 2 ? 2 : 0, ins: p.ins ?? 0 },
    }),
    set: { mouth: setMouthSide },
    condition: carrierCondition,
    words: carrierWords,
    keeps,
    waysTo,
    locks,
    onto,
  },
});
