/** The tunnel on the page: a hood at each mouth over its belt, the way-in mouth facing in and the far mouth out. */
import {
  BACK,
  type Dir,
  farDir,
  KIND_INFO,
  LEFT,
  otherMouth,
  RIGHT,
  takes,
  toward,
  TUNNEL,
  type Yard,
} from "@sequoia-leaf/factory";
import { STONE } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";

import { type Arms, arms, beltTile, withArm, woodOf } from "../art/belts.ts";
import { hoodOf } from "../art/hoods.ts";
import { beltDir, dirAt, isFarMouth } from "../tiles.ts";
import type { StandingPrint } from "../ui/cards.ts";
import { carries, feeds } from "./carrier.ts";
import type { Hold, KindPage } from "./kind.ts";

/** What the dock says with the tunnel in hand: where to click (or tap) first, then where next; for a finger with the way out aimed, how to build it. */
function says(h: Hold): string {
  if (!h.from)
    return h.finger
      ? "Tunnel: tap where it goes in."
      : `Tunnel: click where it goes in, then where it comes up.${h.turns}`;
  if (h.finger) return h.away ? "Tap again, or Build." : "Now tap where it comes up.";
  return `Now click where it comes up.${h.turns}`;
}

/**
 * A tunnel far mouth's arms for an output along `out`: out along `out`, shut bars on shut sides,
 * and in from whichever of its other two non-hood sides something feeds (with `preview`, treats
 * open sides as accepting even before `out` is committed so a belt on the old exit side connects
 * cleanly in the drag preview).
 */
export function farMouthArms(y: Yard, i: number, out: Dir, preview = false): Arms {
  const d = (y.dir[i] ?? 0) & 3;
  const shut = y.open.mouths ? (y.shut[i] ?? 0) : 0;
  let a = withArm(0, out, 2);
  ([d, LEFT[d] ?? 3, RIGHT[d] ?? 1] as const).forEach((side, k) => {
    if (side === out) return;
    if (((shut >> k) & 1) === 1) {
      a = withArm(a, side, 3);
      return;
    }
    const from = toward(y.land, i, side);
    if ((preview ? y.open.mouths : takes(y, i, from)) && feeds(y, from, i, preview)) a = withArm(a, side, 1);
  });
  return a;
}

type RunTurns = readonly { readonly x: number; readonly y: number; readonly dir: Dir }[] | undefined;

/** Proposed exit direction if a belt drag bends a far mouth on tile `i`, else `fallback`. */
export function farBend(y: Yard, i: number, turns: RunTurns, fallback: number): number {
  if (!turns || turns.length === 0 || !isFarMouth(y, i)) return fallback;
  return turns.find((t) => t.y * y.land.w + t.x === i)?.dir ?? fallback;
}

/**
 * The belt tile drawn in `flatLayer` for tile `i`: when a belt drag proposes bending a far mouth on
 * `i`, draws the proposed output and its connected input arms in place (under the hood) instead of
 * the old arms.
 */
export function flatBelt(
  y: Yard,
  i: number,
  a: Arms,
  steps: readonly number[],
  step: number,
  turns: RunTurns,
): HTMLCanvasElement {
  const grade = y.grade[i] ?? 0;
  const bend =
    turns && turns.length > 0 && isFarMouth(y, i) ? turns.find((t) => t.y * y.land.w + t.x === i) : undefined;
  const armsNow = bend ? farMouthArms(y, i, bend.dir, true) : a;
  const dir = bend ? bend.dir : beltDir(y, i);
  return beltTile(armsNow, dir, steps[grade] ?? step, woodOf(grade), y.tint[i] ?? 0);
}

/**
 * A mouth's arms: a way-in mouth shows shut bars on explicitly shut back/left/right sides, input
 * arms on open fed sides (including ahead when opened), and a default tail behind when nothing
 * feeds it and behind is open; a far mouth goes out along `farDir` with shut bars on shut sides
 * and input arms on open fed sides.
 */
function mouthArms(y: Yard, i: number): Arms {
  const d = (y.dir[i] ?? 0) & 3;
  const back = BACK[d] ?? 2;
  const left = LEFT[d] ?? 3;
  const right = RIGHT[d] ?? 1;
  if ((y.span[i] ?? 0) > 0) {
    const shut = y.open.mouths ? (y.shut[i] ?? 0) : 0;
    let a: Arms = 0;
    let fed = false;
    ([back, left, right] as const).forEach((side, k) => {
      if (((shut >> k) & 1) === 1) {
        a = withArm(a, side, 3);
        return;
      }
      const from = toward(y.land, i, side);
      if (takes(y, i, from) && feeds(y, from, i)) {
        a = withArm(a, side, 1);
        fed = true;
      }
    });
    const front = toward(y.land, i, d);
    if (takes(y, i, front) && feeds(y, front, i)) {
      a = withArm(a, d, 1);
      fed = true;
    }
    return !fed && (shut & 1) === 0 ? withArm(a, back, 1) : a;
  }
  return farMouthArms(y, i, farDir(y, i));
}

/** The line under a standing tunnel's name: what its rules say, and for a far mouth fed from a side (wide mouths), that its ways take turns. */
function said(p: StandingPrint): string {
  const line = p.line ?? KIND_INFO[TUNNEL]?.what ?? "";
  return p.turns ? `${line} The tunnel and each side take turns.` : line;
}

export const tunnel: KindPage = {
  picture: ({ m }, grade) => {
    const hood = must(m.hood[hoodOf(grade)]?.[0], "hood");
    const { c, g } = makeCanvas(18, 20);
    g.drawImage(beltTile(arms(0, 0, 1, 0), 0, 5, woodOf(grade)), 1, 3);
    g.drawImage(hood.c, 0, 0);
    return c;
  },
  draw(art, _y, at) {
    const s = art.m.hood[hoodOf(at.grade)]?.[at.span > 0 ? at.d : BACK[at.d]];
    if (s) at.stand(s, at.cx, at.foot + 1, at.z - 2, at.a);
    return at.foot - 16;
  },
  partner: otherMouth,
  arms: mouthArms,
  aimArms: (d) => withArm(0, BACK[d], 1),
  far: (art, grade, d) => art.m.hood[hoodOf(grade)]?.[BACK[d]],
  sends: (y, i) => ((y.span[i] ?? 0) < 0 ? farDir(y, i) : dirAt(y, i)),
  rides: (y, i) => ((y.span[i] ?? 0) < 0 ? farDir(y, i) : dirAt(y, i)),
  mapMark: STONE[3],
  dock: 3,
  line: 3,
  pace: carries,
  says,
  // A far mouth fed from a side (wide mouths) says that its ways take turns, after what it carries.
  standing: { said },
};
