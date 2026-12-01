/**
 * The tunnel: a belt that runs under 1 to 3 tiles (more, as goals raise `span`) and comes up on the
 * other side. It is two pieces set down and taken up together: the way-in mouth, which takes things
 * in from behind (and from all four sides with wide mouths) and holds what is under the ground in a
 * row of `tunnels` (`span` positive, how many tiles it passes under), and the far mouth (`span`
 * negative), which hands on ahead as a belt — or, with wide mouths, can be turned to send left or
 * right (`first`, kept as `2` left / `3` right, `0` ahead) and takes things in from its other two
 * sides in turn with the tunnel (`farOnTurn`), its next way in kept in `turn`.
 * Laid over one of its kind, a tunnel is only raised or lowered (or, on paste, its far mouth set).
 */
import type { Lay } from "../build.ts";
import type { KeptPiece } from "../cells.ts";
import type { Kept, Piece } from "../pieces.ts";
import type { Open } from "../tables.ts";
import type { Dir } from "../tiles.ts";
import type { Wire, Yard } from "../yard.ts";
import { gradeKept, tintKept } from "./kept.ts";
import { kind, type Unchecked } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { anything, carrierCondition, carrierWords, lay, readyAhead } from "./line.ts";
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
    : `A tunnel needs a free tile to come up on, 1 to ${y.open.span} tiles ahead`;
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

/** Sets a far mouth's output way (`0` ahead, `1` left, `2` right) when wide mouths are unlocked. */
function setFarWay(k: Kit, y: Yard, far: number, way: number): void {
  if (far < 0 || (y.span[far] ?? 0) >= 0 || k.locked(y.open, { mouths: true }) !== null) return;
  const next = way === 1 ? 2 : way === 2 ? 3 : 0;
  if (y.first[far] === next) return;
  y.first[far] = next;
  k.changed(y);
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
  if (l.far !== undefined) setFarWay(k, y, far, l.far);
  return [far];
}

/** Updates a relaid tunnel's far mouth output way when pasted from a copy or blueprint (ordinary `lay` keeps it). */
function laid(k: Kit, y: Yard, i: number, l: Lay): void {
  if (!l.paste || l.far === undefined) return;
  const far = (y.span[i] ?? 0) < 0 ? i : k.otherMouth(y, i);
  setFarWay(k, y, far, l.far);
}

/**
 * The sides a mouth takes things in from: a way-in mouth by its ports (behind, or all four sides
 * with wide mouths); a far mouth from its two non-output sides with wide mouths, never from behind
 * (the hood) or its output side.
 */
const sides = (k: Kit, y: Yard, i: number): number =>
  (y.span[i] ?? 0) > 0 ? k.takesAt(y, i) : k.takesAt(y, i) & ~(1 << (((y.dir[i] ?? 0) + 2) & 3)) & ~(1 << farDir(y, i));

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

/** What it keeps: its colour, its far mouth's turned way out (1 left, 2 right), and its grade. */
const keeps = (k: Kit, _kind: number, v: Unchecked): Kept => ({
  ...tintKept(k, v),
  ...(v.first === 1 || v.first === 2 ? { first: v.first } : {}),
  ...gradeKept(k, v),
});

/** Sets a far mouth's turned way out as kept, once wide mouths are unlocked. */
function waysTo(k: Kit, y: Yard, i: number, kept: Kept): void {
  y.shut[i] = 0;
  if ((y.span[i] ?? 0) < 0 && k.locked(y.open, { mouths: true }) === null)
    y.first[i] = kept.first === 1 ? 2 : kept.first === 2 ? 3 : 0;
}

/** Why a yard may not have one kept so: a turned far mouth (left or right) needs wide mouths. */
const locks = (k: Kit, open: Open, p: Piece): string | null =>
  p.first === 1 || p.first === 2 ? k.locked(open, { mouths: true }) : null;

/** A kept far mouth's next way in and turned way out, put back. */
function onto(k: Kit, y: Yard, i: number, _r: number, o: KeptPiece): void {
  if ((y.span[i] ?? 0) < 0) {
    y.turn[i] = k.whole(o.turn, 2) ?? 0;
    waysTo(k, y, i, keeps(k, y.kind[i] ?? k.NONE, k.unpackWays(k.whole(o.ways, 255) ?? 0)));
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
  // Its way-in mouth takes things in from behind, and with wide mouths from all four sides; its far
  // mouth takes from whichever two non-hood sides are not its output side (`sides`). What it carries
  // it hands by its hooks: under the ground to its far mouth, then out along `farDir`.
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
    asLaid: (_k, p: Piece): Lay => ({ ...p, far: p.first === 1 ? 1 : p.first === 2 ? 2 : 0 }),
    condition: carrierCondition,
    words: carrierWords,
    keeps,
    waysTo,
    locks,
    onto,
  },
});
