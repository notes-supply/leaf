/**
 * Reach is off for now. You build by hand anywhere on your land, wherever your character stands.
 * The limit got in the way of building more than it added, so it is switched off (`reachRule.on`)
 * until it earns its place back. The rule below is kept whole and tested with the
 * switch on, so turning it back on is one line. While it is off, nothing is out of reach, exactly as
 * without a figure, and the research that only widens reach (`REACH_RESEARCH`) is not listed; yards
 * that know it keep it, and saves do not change.
 *
 * The rule, when on: you build by hand only near where you stand, on the plot you stand on and the
 * plots round it, as many plots out as the yard's range (`Open.range`: 1, the eight round it, until
 * research makes it more: 2 with `longreach`, 3 with `longerreach`). A plot is one out from another
 * when they share an edge or a corner of a tile (`meets`, `shapes.ts`), whatever their shapes; on a land
 * of plots in rows, as the guild land is, that is the plots round it. On the 9 by 9 land, 3 is all
 * but the fourth ring from its middle plot; with less you walk out to build by hand far away.
 *
 * Reach is for building by hand and for nothing else (`footprint`): one piece built, raised or
 * turned in place by building over it, a run of belt, a tunnel, and one piece removed by hand. Every
 * tile such a command puts a piece on or takes one off must be in reach, whatever stood there
 * before. Nothing the select tool or a blueprint does is limited by reach: moving, copying or
 * removing an area, saving it, and setting down a blueprint (a pasted code's too) work anywhere on
 * the yard's land. Nor is anything that puts no piece down and takes none up: turning a piece,
 * Upgrade, a card's settings, painting, Undo.
 *
 * A preview asks it of the very command its press would send (`acts.ts`), and `doNow` asks it before
 * the rules, so a gold preview is never refused and a coral one never goes through. Without a figure
 * of yours (a visit, a review page's own yard) nothing is out of reach.
 *
 * It is the page's rule alone: Leaf does not know where you stand until visitors walk, and building
 * far away gains nothing over anyone else.
 */
import {
  type Act,
  at,
  type Goal,
  GOALS,
  legPiece,
  NONE,
  type Piece,
  piecesAt,
  SPANS,
  tilesAt,
  tilesOf,
  tunnelExit,
  type Turned,
  type Yard,
} from "@sequoia-leaf/factory";

import { meets } from "../shapes.ts";
import { S } from "../state.ts";
import { yourPlot } from "./you.ts";

/** Whether reach limits building by hand: off for now. Tests switch it on to test the rule. */
export const reachRule: { on: boolean } = { on: false };

/** The research that only widens reach: not listed while reach is off. */
export const REACH_RESEARCH: readonly string[] = ["longreach", "longerreach"];

/** Whether a piece of research is listed: all of it, but the reach research while reach is off. */
export const researchListed = (g: Goal): boolean => reachRule.on || !REACH_RESEARCH.includes(GOALS[g]?.id ?? "");

/** What a press out of reach says, and the code it is refused with. */
export const OUT_OF_REACH = "Out of reach";
const REACH = "out_of_reach";

/**
 * The plots within reach, by their places in the land's list, or nothing for no limit: reach is off, or
 * you have no figure here. The one set every question of reach asks: the plot you stand on and every
 * plot `range` steps from it or fewer, a step being to a plot that shares an edge or a corner with the last.
 */
export function reachPlots(y: Yard = S.world): ReadonlySet<number> | null {
  const plot = reachRule.on ? yourPlot() : null;
  if (plot === null) return null;
  // Off every plot (only ever for a moment, before you are put on clear ground), nothing is in reach.
  if (!y.land.plots[plot]) return new Set();
  const near = meets(y.land);
  const seen = new Set([plot]);
  let edge = [plot];
  for (let r = 0; r < y.open.range; r++) {
    const next: number[] = [];
    for (const p of edge)
      for (const q of near[p] ?? [])
        if (!seen.has(q)) {
          seen.add(q);
          next.push(q);
        }
    edge = next;
  }
  return seen;
}

/** Whether a tile is within reach of plots `near` (none for no limit). A tile off the map or on no plot is let be: the rules say why nothing goes there. */
function within(near: ReadonlySet<number> | null, x: number, y: number, yard: Yard): boolean {
  if (!near || x < 0 || y < 0 || x >= yard.land.w || y >= yard.land.h) return true;
  const p = yard.land.plot[y * yard.land.w + x] ?? NONE;
  return p === NONE || near.has(p);
}

/** Whether a tile is within reach. */
export const reaches = (x: number, y: number, yard: Yard = S.world): boolean => within(reachPlots(yard), x, y, yard);

/** What standing on some tiles takes up: the pieces there, a tunnel by both its mouths. */
function taken(y: Yard, tiles: readonly number[]): number[] {
  const on = tiles.filter((i) => i >= 0);
  return tilesOf(y, piecesAt(y, on));
}

/** The tiles a piece set down changes: every tile it stands on (a tunnel's far mouth too), and every tile of whatever stood there. */
function setsDown(y: Yard, p: Piece): number[] {
  const tiles = tilesOf(y, [p]);
  return [...tiles, ...taken(y, tiles)];
}

/**
 * The tiles a build changes, as the rules build it. Over one of its kind, which the rules lay again
 * only on its own tile, it is that piece set down again where it stands, raised or turned: the piece
 * as it stands (a tunnel by its two mouths), and every tile it will cover as it then faces, which
 * differ for a piece of more than one tile that is not square. Else every tile the new piece will
 * cover (a tunnel's far mouth where the rules dig it), and every tile of whatever stood there.
 */
function built(y: Yard, act: Extract<Act, { do: "build" }>): number[] {
  const i = at(y, act.x, act.y);
  if (i >= 0 && y.kind[i] === act.kind)
    return [...new Set([...taken(y, [i]), ...tilesAt(act.kind, act.x, act.y, act.dir, y.land.w, y.land.h)])];
  const exit = SPANS[act.kind] === 1 ? tunnelExit(y, act.x, act.y, act.dir) : null;
  return setsDown(y, { kind: act.kind, x: act.x, y: act.y, dir: act.dir, span: exit?.span ?? 0 });
}

/**
 * The tiles reach asks of a command: every tile it puts a piece on or takes one off, if it is
 * building by hand, and none else. Building by hand is a build (raising or turning a piece in place
 * too), a run of belt, a tunnel (built or laid), a remove, and standing one piece, which the rules
 * count a build of no tool. Everything else, the select tool's and a blueprint's commands among
 * them, is done anywhere on the land.
 */
export function footprint(y: Yard, act: Act): number[] {
  if (act.do === "dispatch") return [at(y, act.x, act.y)];
  if (act.do === "build") return built(y, act);
  if (act.do === "lay") return act.legs.flatMap((l) => setsDown(y, legPiece(l)));
  if (act.do === "remove") return taken(y, [at(y, act.x, act.y)]);
  if (act.do === "stand" && act.pieces.length === 1) return act.pieces.flatMap((p) => setsDown(y, p));
  return [];
}

/** Why a command cannot be done for reach, or null: what a single preview, a run and `doNow` ask. */
export function reachOf(act: Act, y: Yard = S.world): string | null {
  const near = reachPlots(y);
  const w = y.land.w;
  return footprint(y, act).every((i) => i < 0 || within(near, i % w, Math.floor(i / w), y)) ? null : OUT_OF_REACH;
}

/** The refusal of a command out of reach, or null: what `doNow` asks before the rules. */
export function beyondReach(act: Act, y: Yard = S.world): Turned | null {
  const why = reachOf(act, y);
  return why === null ? null : { refused: REACH, why };
}
