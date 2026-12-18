/**
 * Following a yard live (`yard.ts`'s visit, and a neighbour's yard you walk into, `stills/watched.ts`):
 * the batches Leaf tells of it, each command done to the copy as it reaches the command's tick, a
 * little behind Leaf's clock (`hold`) so that it hears of a command before it gets there; at the
 * tick of each batch's answer the copy is held to Leaf's check, and the orders Leaf hung are put on
 * its board. A batch at or under the revision the copy stands at (one a read already holds) is let
 * go. Leaf's word that comes after the copy passed its tick, a command the copy refuses, or a check
 * that differs, is a copy that is not Leaf's yard: it is read again, and one that heard too late is
 * held further behind from then on.
 */
import { check, type Command, hear, type Heard, readAnswer, readCommand, type Yard } from "@sequoia-leaf/factory";

import { runOn } from "./catch-up.ts";
import { playCopy } from "./layout-revision.ts";

/**
 * How far behind Leaf's clock a following copy runs, in ticks: at first half a second, time enough
 * for the owner's command to reach Leaf and Leaf's word of it to reach the page; and the most, once
 * that word has come too late.
 */
export const VISIT_HOLD = { first: 5, most: 30 };
/** How many ticks Leaf's clock, as a batch tells it, may be from the copy's reckoning before the copy takes Leaf's. */
export const VISIT_SLACK = 2;
/** The most batches kept told and not done (a tab put away, hearing all the while): past it, the yard is read. */
export const TOLD_MOST = 256;

/** A batch Leaf told of the yard: its revision, each command done, Leaf's answer after them, and how many the copy has done. */
export interface Told {
  readonly rev: number;
  readonly acts: readonly Command[];
  readonly after: Heard;
  done: number;
}

/**
 * How a copy follows the yard: the batches told and not yet all done to it, oldest first; the
 * revision it stands at (read at, or the newest batch begun); how far behind Leaf's clock it runs,
 * in ticks; when it last read the yard; and what came of each batch told.
 */
export interface Follow {
  told: Told[];
  upTo: number;
  hold: number;
  readAt: number;
  readonly counts: { batches: number; late: number; unlike: number };
}

export const unfollowed = (): Follow => ({
  told: [],
  upTo: 0,
  hold: VISIT_HOLD.first,
  readAt: -Infinity,
  counts: { batches: 0, late: 0, unlike: 0 },
});

/**
 * A batch Leaf told: kept to be done, at its revision. Says what came of it: `"old"` (at or under the
 * revision the copy stands at), `"unread"` (a command or the answer this page's rules cannot read:
 * newer rules than the page's), or the batch kept, and whether too many were kept before it (`full`:
 * those let go, the yard to be read again).
 */
export function tell(
  f: Follow,
  rev: number,
  did: readonly unknown[],
  answer: unknown,
): "old" | "unread" | { readonly told: Told; readonly full: boolean } {
  if (rev <= f.upTo) return "old";
  const after = readAnswer(answer);
  const acts = did.map(readCommand).filter((c): c is Command => c !== null);
  if (!after || acts.length !== did.length) return "unread";
  const full = f.told.length >= TOLD_MOST;
  if (full) f.told = [];
  const told = { rev, acts, after, done: 0 };
  f.told.push(told);
  return { told, full };
}

/**
 * Does to a copy what Leaf told was done, each command as the copy reaches its tick (`commanded` is
 * told after each; the copy run on by `runTo`: the page's own yard's counting, `runOn`, or the rules alone), and at the tick of each batch's answer holds the copy to Leaf's check and hears
 * the orders Leaf hung. False when the copy is not Leaf's yard: told after it had passed the tick
 * (from then on it is held further behind), a command it refuses, or a check that differs. Null when
 * the frame's time (`until`) ran out first, between whole ticks or commands: the rest is done in the
 * next frame.
 */
export function followTo(
  f: Follow,
  w: Yard,
  to: number,
  until: number,
  commanded: (w: Yard) => void = () => {},
  runTo: (w: Yard, tick: number, until: number) => boolean = runOn,
): boolean | null {
  for (let batch = f.told[0]; batch !== undefined; batch = f.told[0]) {
    for (let c = batch.acts[batch.done]; c !== undefined; c = batch.acts[batch.done]) {
      if (c.tick > to) return true;
      if (c.tick < w.tick) return late(f, w.tick - c.tick);
      // Run on to it a tick at a time where there are growers or pads, so their counts miss none (`runOn`).
      if (!runTo(w, c.tick, until)) return null;
      f.upTo = batch.rev;
      if ("refused" in playCopy(w, c)) return unlike(f);
      commanded(w);
      batch.done++;
      if (performance.now() >= until) return null;
    }
    const { after } = batch;
    if (after.tick > to) return true;
    if (after.tick < w.tick) return late(f, w.tick - after.tick);
    if (!runTo(w, after.tick, until)) return null;
    f.told.shift();
    f.counts.batches++;
    if (check(w) !== after.check || !hear(w, after.hung, after.landing)) return unlike(f);
  }
  return true;
}

/** Leaf's word came after the copy passed the tick it was of: the copy is held that much further behind, and more. */
function late(f: Follow, by: number): false {
  f.counts.late++;
  f.hold = Math.min(VISIT_HOLD.most, f.hold + by + 2);
  return false;
}

function unlike(f: Follow): false {
  f.counts.unlike++;
  return false;
}
