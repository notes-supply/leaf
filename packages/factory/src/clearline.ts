/**
 * A line of belts, and clearing it (`clearLine`): every carrier (belt, splitter, joiner, sorter, Leapfrog or
 * tunnel) joined to one as things travel on them, downstream and upstream, and as far as anything
 * that is not a carrier. Who is joined is the plumbing's own answer (`wire.ts`): a carrier's ways out
 * or the one tile it hands to, where the carrier there takes things from that side (`takes`), and a
 * tunnel's two mouths, which are one tunnel. Two belts side by side that hand nothing to each other
 * are two lines, and a machine, a crate or the depot ends a line: what they hold is theirs.
 *
 * Clearing a line empties every carrier of it as pasting a layout empties one (`clearCarrier`),
 * under the ground too, and changes nothing else: no Coins, nothing to the depot or an order, no
 * piece's settings. What was carried is lost, as when a belt is removed, and Undo does not bring it
 * back (a removal undone stands the belt again holding nothing): the command keeps no Undo entry and
 * leaves the history as it was, as a tick does (`history.ts`). It needs nothing unlocked: it fixes a
 * line, as the spade does.
 */
import { clearCarrier } from "./build.ts";
import type { Spec } from "./commands.ts";
import { done } from "./did.ts";
import { spot } from "./fields.ts";
import { ARM_DISTANCES } from "./kinds/hop.ts";
import { toward } from "./land.ts";
import { BELT, LEAPFROG, NONE, SPAN_MOST } from "./tables.ts";
import { ahead, at, otherMouth, pickupOf } from "./tiles.ts";
import { carries, facesArm, nextOf, outletMask, takes, wayOut, waysOf } from "./wire.ts";
import { changed, holderOf, tunnelOf, type Yard } from "./yard.ts";

/** Whether the carrier on `from` hands what it carries on to the tile `to`: by a way out or the one tile it hands to, which takes from that side; or as one mouth of a tunnel to the other. */
function handsTo(y: Yard, from: number, to: number): boolean {
  if (
    y.kind[to] === LEAPFROG &&
    pickupOf(y, to) === from &&
    (y.kind[from] === BELT || facesArm(y, from, y.dir[to] ?? 0))
  )
    return true;
  if (y.kind[from] === LEAPFROG) return nextOf(y, from) === to && takes(y, to, ahead(y, from));
  if (otherMouth(y, from) === to) return true;
  // A long pickup owns the outlet that would otherwise feed this crossing.
  if (outletMask(y, from, to)) return false;
  const ways = waysOf(y.kind[from] ?? NONE);
  for (let way = 0; way < ways; way++) if (wayOut(y, from, way) === to) return takes(y, to, from);
  return ways === 0 && nextOf(y, from) === to && takes(y, to, from);
}

/** Whether a tile holds a carrier. */
const carrier = (y: Yard, i: number): boolean => i >= 0 && (y.kind[i] === LEAPFROG || carries(y.kind[i] ?? NONE));

/**
 * The line through a tile: the tile and every carrier joined to it, in the order they are reached
 * (both mouths of each tunnel); none where no carrier stands. One pass over a list, never twice over
 * a tile, so a loop ends and a line as large as the yard takes no deeper a stack than one.
 */
export function beltLine(y: Yard, i: number): number[] {
  if (!carrier(y, i)) return [];
  const seen = new Uint8Array(y.kind.length);
  const line = [i];
  seen[i] = 1;
  for (let k = 0; k < line.length; k++) {
    const t = line[k] ?? -1;
    const join = (j: number) => {
      if (!carrier(y, j) || seen[j] === 1 || !(handsTo(y, t, j) || handsTo(y, j, t))) return;
      seen[j] = 1;
      line.push(j);
    };
    join(otherMouth(y, t));
    if (y.kind[t] === LEAPFROG) {
      join(pickupOf(y, t));
      join(nextOf(y, t));
    }
    for (let way = 0; way < 4; way++) {
      const beside = toward(y.land, t, way);
      join(beside);
      // Look back from the landing for every possible spring. Only a
      // spring actually feeding this line joins it, never a skipped belt.
      let far = beside;
      for (let step = 1; step < ARM_DISTANCES.length && far >= 0; step++) {
        far = toward(y.land, far, way);
        if (y.kind[far] === LEAPFROG) join(far);
      }
    }
  }
  return line;
}

/** What a line carries: how many things ride on it, under the ground too, and on how many carriers (a tunnel is one). */
export interface Load {
  readonly items: number;
  readonly carriers: number;
}

/** What the tiles of a line carry (`beltLine`). */
export function loadOf(y: Yard, line: readonly number[]): Load {
  let items = 0;
  let carriers = 0;
  for (const i of line) {
    const span = y.span[i] ?? 0;
    // A tunnel is counted once, by its way-in mouth, which keeps what is under the ground.
    if (span >= 0) carriers++;
    if (y.kind[i] === LEAPFROG) {
      const r = holderOf(y, i);
      if (y.holders.also[r] !== NONE || y.holders.out[r] !== NONE) items++;
      continue;
    }
    if (y.item[i] !== NONE) items++;
    const t = tunnelOf(y, i);
    if (t < 0) continue;
    for (let s = 0; s < span; s++) if (y.tunnels.under[t * SPAN_MOST + s] !== NONE) items++;
  }
  return { items, carriers };
}

/** Empties the line through a tile, and says what it carried; or why not: no carrier there, or nothing on it. */
export function clearLine(y: Yard, x: number, z: number): Load | string {
  const line = beltLine(y, at(y, x, z));
  if (line.length === 0) return "There is no belt here";
  const load = loadOf(y, line);
  if (load.items === 0) return "There is nothing on this line";
  for (const i of line) {
    if (y.kind[i] !== LEAPFROG) {
      clearCarrier(y, i);
      continue;
    }
    const r = holderOf(y, i);
    y.holders.also[r] = y.holders.out[r] = NONE;
    y.holders.work[r] = y.first[i] = 0;
    changed(y);
  }
  return load;
}

/** The command (`COMMANDS.clearLine`): a tile of the line. Done, its news says what was cleared. */
export const CLEAR_LINE: Spec<"clearLine"> = {
  refused: "nothing_to_clear",
  read: (_v, f) => f.spot && { do: "clearLine", ...f.spot },
  write: spot,
  act: (y, a, _coins, no) => {
    const did = clearLine(y, a.x, a.y);
    if (typeof did === "string") return no(did);
    y.news.push({ kind: "cleared", ...did });
    return done();
  },
};
