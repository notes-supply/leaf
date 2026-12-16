/**
 * The page's own counts, a tick at a time, of what the rules keep nothing of: each grower's last
 * minute (`grown.ts`), each launch pad's (`pads.ts`), that of the pieces whose clock's card is up
 * (`clock/counted.ts`), and how the piece whose card is up stands (`ui/steady.ts`). The copy is run
 * on a tick at a time only while some count wants it (`counting`); each is begun before a tick, noted
 * after it, read again after a command, and carried over to Leaf's yard read afresh, in the same
 * order. Each is kept by its yard, as are the launches they show (`fx.ts`): a neighbour's yard ticked
 * beside yours touches none. A state of several yards (the home and its outposts) is counted in
 * every yard of it, each its own, as the rules tick each.
 */
import { followTraffic, keepLast, type Yard, yardAt, yardsOf } from "@sequoia-leaf/factory";

import * as clocked from "./clock/counted.ts";
import { keepLaunches } from "./fx.ts";
import * as grown from "./grown.ts";
import * as pads from "./pads.ts";
import * as steadied from "./ui/steady.ts";

/** Whether the page counts a tick at a time for a state: while any yard of it has a grower or a pad, or a piece whose card is up. */
export const counting = (y: Yard): boolean =>
  yardsOf(y).some((o) => grown.counting(o) || pads.counting(o) || clocked.counting(o) || steadied.counting(o));

/** Begins each count that has none, in every yard of the state as it stands now, before the next tick. */
export function beginCounts(y: Yard): void {
  for (const o of yardsOf(y)) {
    grown.beginCounts(o);
    pads.beginCounts(o);
  }
}

/** Notes what the tick the state has just run did, in every yard of it. */
export function noteTick(y: Yard): void {
  for (const o of yardsOf(y)) {
    if (grown.counting(o)) grown.noteGrowers(o);
    if (pads.counting(o)) pads.notePads(o);
    if (clocked.counting(o)) clocked.noteClocks(o);
    if (steadied.counting(o)) steadied.noteSteady(o);
  }
}

/** A command was played on the copy: each count, in every yard of it, reads what it counts again as it now stands. */
export function commanded(y: Yard): void {
  for (const o of yardsOf(y)) {
    for (const f of o.factories.values()) followTraffic(f);
    grown.commanded(o);
    pads.commanded(o);
  }
}

/** Leaf's yard read afresh (`into`) in place of the page's copy (`from`): each count keeps what stands in both, yard by yard (by its site). */
export function keepCounts(from: Yard, into: Yard): void {
  for (const now of yardsOf(into)) {
    const source = yardAt(from, now.site);
    for (const f of now.factories.values()) {
      const was = source?.factories.get(f.tile);
      followTraffic(f, was);
      if (was && was.floor.site === f.floor.site) keepLast(was.floor, f.floor);
    }
  }
  for (const was of yardsOf(from)) {
    const now = yardAt(into, was.site);
    if (now === null) continue;
    grown.keepCounts(was, now);
    pads.keepCounts(was, now);
    clocked.keepCounts(was, now);
    keepLaunches(was, now);
    // How its pieces stand, as their cards say it, is held over the read too (`ui/steady.ts`).
    steadied.keepSteady(was, now);
  }
}
