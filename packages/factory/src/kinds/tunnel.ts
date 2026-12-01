/**
 * The tunnel: a belt that runs under 1 to 3 tiles (more, as goals raise `span`) and comes up on the
 * other side. It is two pieces set down and taken up together: the way-in mouth, which takes things
 * in from behind (and from its sides, with wide mouths) and holds what is under the ground in a row of `tunnels` (`span` positive, how many
 * tiles it passes under), and the far mouth (`span` negative), which takes things in from its sides
 * with wide mouths too, and hands on ahead as a belt. At the far mouth what comes up out of the
 * tunnel and what comes in from each side take turns, as a joiner's ways in do (`farOnTurn`), its
 * next way in kept in `turn`.
 * Neither can be turned; laid over one of its kind, a tunnel is only raised or lowered.
 */
import type { Lay } from "../build.ts";
import type { KeptPiece } from "../cells.ts";
import type { Wire, Yard } from "../yard.ts";
import { kind } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { anything, carrierCondition, carrierWords, lay, readyAhead } from "./line.ts";
import { passUnder } from "./under.ts";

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
  return [far];
}

/** The sides a mouth takes things in from: a way-in mouth by its ports, a far mouth from its left and right with wide mouths, never from behind. */
const sides = (k: Kit, y: Yard, i: number): number =>
  (y.span[i] ?? 0) > 0 ? k.takesAt(y, i) : k.takesAt(y, i) & ~(1 << (((y.dir[i] ?? 0) + 2) & 3));

/** Which of a far mouth's ways in the side `side` is: 1 its left, 2 its right, -1 any other. */
function farSlot(y: Yard, i: number, side: number): number {
  const d = y.dir[i] ?? 0;
  return side === ((d + 3) & 3) ? 1 : side === ((d + 1) & 3) ? 2 : -1;
}

/** Room for a thing from its side `side`: a carrier's, and at the far mouth, that side's turn. */
const room = (k: Kit, y: Yard, i: number, _n: number, side: number, wire: Wire): boolean =>
  k.carrierRoom(y, i, wire) && ((y.span[i] ?? 0) > 0 || k.farOnTurn(y, i, farSlot(y, i, side), wire));

/** Whether its ways in take turns: a far mouth something hands into from a side, with wide mouths. */
const turns = (k: Kit, y: Yard, i: number): boolean =>
  (y.span[i] ?? 0) < 0 && y.wire?.tunnelTurns[k.tunnelOf(y, k.otherMouth(y, i))] === 1;

/** A kept far mouth's next way in, put back. */
function onto(k: Kit, y: Yard, i: number, _r: number, o: KeptPiece): void {
  if ((y.span[i] ?? 0) < 0) y.turn[i] = k.whole(o.turn, 2) ?? 0;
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
  // Its way-in mouth takes things in from behind, and with wide mouths both mouths take from their
  // left and right too, as a belt does. What it carries it hands by its hooks: under the ground to its far mouth.
  ports: {
    in: [
      [0, 0, 2],
      [0, 0, 1, "mouths"],
      [0, 0, 3, "mouths"],
    ],
    out: [],
  },
  rules: {
    sides,
    next: (k, y, i) => ((y.span[i] ?? 0) > 0 ? k.farMouth(y, i) : k.ahead(y, i)),
    wants: anything,
    room,
    give: lay,
    turns,
    hands,
    ready: readyAhead,
    refusal,
    over: relaid,
    lays,
    condition: carrierCondition,
    words: carrierWords,
    onto,
  },
});
