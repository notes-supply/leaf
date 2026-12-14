/**
 * A tunnel takes two clicks (or taps): the first sets where it goes in (`setWayIn`), and builds
 * nothing; the second, where it comes up (`comesUp`), builds both ends at once, that far apart.
 * Between them the tunnel is aimed at the tile pointed at (`tunnelAim`): it comes up there when it
 * can, and otherwise the far mouth shown is the nearest tile it can come up at, and the aim says why
 * the tile pointed at will not do. A second click where it goes in comes up at that nearest tile, as
 * one click did before.
 */

import {
  at,
  BACK,
  BELT,
  type Dir,
  direction,
  DX,
  DY,
  farDir,
  farShutFromBits,
  farWay,
  kindAt,
  NONE,
  otherMouth,
  type Piece,
  priceAt,
  refusal,
  RIGHT,
  SPANS,
  TUNNEL,
  tunnelExit,
  turnable,
  type Yard,
} from "@sequoia-leaf/factory";
import { num } from "@sequoia-leaf/kit/say.ts";

import { tunnelAct } from "./acts.ts";
import { TILE } from "./art/belts.ts";
import { pieceOn } from "./big.ts";
import { reaches, reachOf } from "./figure/reach.ts";
import { puff } from "./fx.ts";
import type { Tile } from "./hand.ts";
import { aimed, DUST, landed, paid, refused } from "./outcome.ts";
import { yardSfx } from "./sound.ts";
import { type Aim, gradeInHand, moveHand, S, toolHooks } from "./state.ts";
import { beltDir, dirAt, isFarMouth } from "./tiles.ts";
import { coins, doNow } from "./yard.ts";

/** How many tiles straight ahead of `from`, going way `d`, a tile is: 0 for one that is not ahead. */
function ahead(from: Tile, x: number, y: number, d: Dir): number {
  if (DX[d] !== 0) return y === from.y ? Math.max(0, (x - from.x) * DX[d]) : 0;
  return x === from.x ? Math.max(0, (y - from.y) * DY[d]) : 0;
}

/** How many tiles a tunnel going in at `from` and coming up at `out` runs under: its price goes by it. */
const under = (from: Tile, out: Tile): number => Math.abs(out.x - from.x) + Math.abs(out.y - from.y) - 1;

/** Brought to a tile in line with where it goes in, the tunnel faces that tile. */
function facing(from: Tile, x: number, y: number): void {
  const here = x === from.x && y === from.y;
  if (here || (x !== from.x && y !== from.y)) return;
  const d: Dir = x > from.x ? 0 : x < from.x ? 2 : y > from.y ? 1 : 3;
  if (S.dir === d) return;
  S.dir = d;
  toolHooks.changed();
}

/** Why a tunnel going in at `from` the way it faces cannot come up on a tile other than `from`, Coins aside, or nothing if it can. */
function whyNot(from: Tile, x: number, y: number, grade: number): string | null {
  const w = S.world;
  const n = ahead(from, x, y, S.dir);
  const most = w.open.span;
  if (n < 1) return `This tunnel comes up directly ${direction(S.dir)} of its entrance`;
  if (n < 2 || n > most + 1) return `A tunnel passes under ${most === 1 ? "1 tile" : `1 to ${num(most)} tiles`}`;
  if (kindAt(w, x, y) !== NONE) return "Something is here already";
  return refusal(w, TUNNEL, from.x, from.y, Infinity, S.dir, { grade, span: n - 1 });
}

/**
 * The tunnel whose way in is set (`from`), aimed at a tile. Brought to a tile in line with the way in
 * anew (not the tile it last took its facing from, `faced`), it faces that way, until R turns it, as a
 * piece brought over a belt faces the belt. It comes up on the tile if the tile is straight ahead,
 * within its reach and free; aimed at the way in itself, at the nearest tile it can. Aimed anywhere
 * else, or short of Coins, the far mouth shown is that nearest tile, and the aim says why this one
 * will not do. Its price is the tunnel's asked for, where the tile will do: so a tunnel the purse is
 * short for shows what it costs (for one passing under 5 tiles or fewer, what the nearest costs too),
 * and is worked out again as the purse changes. Its span is the one it is priced by (`Aim.span`).
 */
export function tunnelAim(from: Tile, faced: number, x: number, y: number): Aim {
  const w = S.world;
  const here = x === from.x && y === from.y;
  if (faced !== at(w, x, y)) facing(from, x, y);
  const grade = gradeInHand(TUNNEL);
  const nearest = tunnelExit(w, from.x, from.y, S.dir);
  const fits = here ? refusal(w, TUNNEL, from.x, from.y, Infinity, S.dir, { grade }) : whyNot(from, x, y, grade);
  // The tunnel asked for, where the tile will do: its span prices it, Coins aside.
  const asked = fits !== null ? null : here ? nearest : { x, y };
  const span = under(from, asked ?? nearest ?? from);
  const rules = fits ?? refusal(w, TUNNEL, from.x, from.y, coins(), S.dir, { grade, span });
  const exit = rules === null ? asked : nearest;
  // Out of reach is judged on the very command `comesUp` would send for the far mouth shown.
  const why = (exit && reachOf(tunnelAct(from, here, exit, grade))) ?? rules;
  const priced = asked || exit ? span : 0;
  const cost = priceAt(w, TUNNEL, from.x, from.y, grade, w.spare, priced);
  return { ...aimed(x, y, why, cost, exit ? at(w, exit.x, exit.y) : -1), grade, span: priced };
}

/** How many tiles the tunnel aimed now passes under, as it is priced (`Aim.span`), with `tool` in hand; 0 for any other tool, or none aimed. */
export const aimedSpan = (tool: unknown): number => (tool === TUNNEL ? (S.aim?.span ?? 0) : 0);

/**
 * Whether a press with the tunnel in hand and no way in set would set its way in on a tile: a clear
 * tile in reach it could go in at, some way. Out of reach it is not set: the press builds there
 * instead, which reach refuses, and says so.
 */
function wayInFree(x: number, y: number): boolean {
  const w = S.world;
  const h = S.hand;
  const grade = gradeInHand(TUNNEL);
  const may = (d: Dir): boolean => refusal(w, TUNNEL, x, y, Infinity, d, { grade }) === null;
  const free = kindAt(w, x, y) === NONE && reaches(x, y);
  return h.is === "build" && h.kind === TUNNEL && free && ([0, 1, 2, 3] as const).some(may);
}

/**
 * The tunnel in hand with no way in set, aimed at a tile where a press would set its way in: judged
 * on that tile alone, since that press builds nothing. The far mouth shown is where it would come up
 * the way it faces now, if it can. Nothing where the press would not set it: it would build there.
 */
export function wayInAim(x: number, y: number): Aim | null {
  if (!wayInFree(x, y)) return null;
  const w = S.world;
  const grade = gradeInHand(TUNNEL);
  const exit = tunnelExit(w, x, y, S.dir);
  const span = exit?.span ?? 0;
  const cost = priceAt(w, TUNNEL, x, y, grade, w.spare, span);
  return { ...aimed(x, y, null, cost, exit ? at(w, exit.x, exit.y) : -1), grade, span };
}

/**
 * A click or tap with the tunnel in hand and no way in set, on a clear tile in reach it could go in
 * at, some way (`wayInFree`): its way in is set there, and nothing is built yet. Says whether it was set.
 */
export function setWayIn(x: number, y: number): boolean {
  const w = S.world;
  if (!wayInFree(x, y)) return false;
  moveHand({ do: "from", from: { x, y } });
  moveHand({ do: "aim", aim: tunnelAim({ x, y }, -1, x, y), faced: at(w, x, y) });
  yardSfx.pick();
  toolHooks.changed();
  return true;
}

/**
 * The second click with the way in set (`from`), on a tile: the tunnel comes up there, both ends laid
 * at once, that many tiles apart; or on the way in itself, at the nearest tile it can, built as one
 * click built it. Where it cannot come up, nothing is built. Says whether it was built: then the
 * tunnel is in hand again, with no way in set.
 */
export function comesUp(from: Tile, x: number, y: number): boolean {
  const w = S.world;
  const h = S.hand;
  const a = tunnelAim(from, h.is === "tunnel" ? h.faced : -1, x, y);
  moveHand({ do: "aim", aim: a, faced: at(w, x, y) });
  const far = a.far ?? -1;
  if (a.why !== null || far < 0) {
    yardSfx.no();
    toolHooks.changed();
    return false;
  }
  const out = { x: far % w.land.w, y: Math.floor(far / w.land.w) };
  const did = doNow(tunnelAct(from, x === from.x && y === from.y, out, a.grade ?? 1));
  if (refused(did)) return false;
  landed(from.x, from.y, false);
  landed(out.x, out.y, false, 0, true);
  paid(from.x, from.y, a.cost);
  moveHand({ do: "from", from: null });
  toolHooks.changed();
  return true;
}

/** Turns what stands on a tile directly to `dir` (or no-ops if it already sends that way). */
export function turnTo(tx: number, ty: number, dir: Dir): boolean {
  const w = S.world;
  const { i, x, y } = pieceOn(w, tx, ty);
  if (!turnable(w, x, y)) {
    yardSfx.no();
    return false;
  }
  if (beltDir(w, i) === dir) return false;
  if ("refused" in doNow({ do: "turn", x, y, dir })) return false;
  yardSfx.turn();
  return true;
}

/** The next clockwise way when turning tile `i`: skips behind (the hood) on a tunnel's far mouth. */
export function nextTurnDir(w: Yard, i: number): Dir {
  const d = dirAt(w, i);
  if (!isFarMouth(w, i)) return RIGHT[d];
  const next = RIGHT[farDir(w, i)];
  return next === BACK[d] ? RIGHT[next] : next;
}

/** Whether dragging a belt starting on tile `i` toward `dir` bends the belt or tunnel far mouth standing there. */
export const canBendRun = (w: Yard, i: number, dir: Dir): boolean =>
  (w.kind[i] === BELT && dirAt(w, i) !== dir) ||
  (isFarMouth(w, i) && w.open.mouths && dir !== BACK[dirAt(w, i)] && farDir(w, i) !== dir);

/** Opens or shuts one intake side (`dir`) of the tunnel mouth on a tile. Says whether it did. */
export function mouthAt(tx: number, ty: number, dir: Dir, open: boolean): boolean {
  const { i, x, y } = pieceOn(S.world, tx, ty);
  const did = i < 0 ? null : doNow({ do: "mouth", x, y, dir, open });
  if (!did || "refused" in did) {
    yardSfx.no();
    return false;
  }
  puff(x * TILE + 8 + DX[dir] * 7, y * TILE + 9 + DY[dir] * 7, 3, DUST, 5);
  if (open) yardSfx.belt();
  else yardSfx.turn();
  return true;
}

/** Whether pasting piece `p` onto a matching standing tunnel on tile `i` changes its far mouth exit or either mouth's side toggles. */
export function farChanged(w: Yard, i: number, p: Piece): boolean {
  const far = SPANS[p.kind] === 1 ? otherMouth(w, i) : -1;
  if (far < 0) return false;
  const out: 0 | 1 | 2 = p.first === 1 ? 1 : p.first === 2 ? 2 : 0;
  return (
    farWay(w, far) !== out ||
    (w.shut[i] ?? 0) !== (p.shut ?? 0) ||
    ((w.ins[i] ?? 0) & 1) !== ((p.ins ?? 0) & 1) ||
    (w.shut[far] ?? 0) !== farShutFromBits(out, ((p.ins ?? 0) >> 1) & 3)
  );
}
