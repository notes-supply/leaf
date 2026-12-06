/**
 * A figure going down and getting back up on the table, as the rules say it, whoever it is and
 * however it gets up: the one place that lays an actor down at a `fall` and stands it up at a `rise`.
 *
 * A `fall` that says `back` leaves it lying where it fell, never puffed away, until the rules' `rise`
 * stands it up. If the fight ends first, or its step passes without one (nowhere free to stand), it
 * is down for good and goes in its puff as anyone does. A `rise` always leaves it standing, whatever
 * its `why`: on the cell the rules say, in the form they say, its health the unit's own.
 *
 * What getting up looks like (a true form's ring and horn, Graid's "Back up!", Seqwawa's roots,
 * Second Wind's gold) is drawn over this by `fightshow.ts`, `rising.ts` and `roots.ts`. None of them
 * stands anyone up.
 */
import type { Fight, FightEvent } from "@sequoia-leaf/raid";

import { feetAt, fightNow, FV, travel } from "./board.ts";
import { type Actor, TUMBLE } from "./motion.ts";
import { fateOf, type Rising, risingAt } from "./risetime.ts";

type Fall = Extract<FightEvent, { t: "fall" }>;
type Rise = Extract<FightEvent, { t: "rise" }>;

/** Steps one stood up away from where it lay takes to get to its cell, and how high it hops on the way. */
const WALK = 4;
const HOP = 6;

/** Who of the fight on show lies down for a moment, waiting for the rules to stand them up: by id. */
const LYING: { fight: Fight | null; by: Map<number, Rising> } = { fight: null, by: new Map() };

function lying(): Map<number, Rising> {
  const f = fightNow();
  if (LYING.fight !== f) {
    LYING.fight = f;
    LYING.by = new Map();
  }
  return LYING.by;
}

/** Knocked off its base at a `fall`, tumbling away from whoever felled it. One the rules will stand back up (`back`) lies there until they do. */
export function liesDown(ev: Fall, at: number): Actor | undefined {
  const a = FV.actors[ev.id];
  lying().delete(ev.id);
  if (!a) return undefined;
  const by = FV.actors[ev.by];
  a.fallAt = at;
  a.tumble = by && by.x > a.x ? -1 : 1;
  a.castUntil = -99;
  a.wind = null;
  a.rising = (ev.back ?? 0) > 0;
  if (a.rising) lying().set(ev.id, risingAt(at, ev.back ?? 0));
  return a;
}

/** Stood up at a `rise`, whatever its `why`: standing again, in the rules' form, going to their cell if it lay somewhere else. */
export function standsUp(ev: Rise, at: number): Actor | undefined {
  const a = FV.actors[ev.id];
  lying().delete(ev.id);
  if (!a) return undefined;
  const wasDown = a.fallAt !== Infinity;
  a.fallAt = Infinity;
  a.gone = false;
  a.rising = false;
  a.form = ev.form;
  a.hopAt = at;
  const to = feetAt(ev.cell);
  if (wasDown && Math.hypot(to.x - a.x, to.y - a.y) > 1) travel(a, to, at, WALK, HOP);
  return a;
}

/** One lying down whose fight ended, or whose step passed without a `rise`, stays down: it no longer waits. */
export function stepLying(): void {
  const f = fightNow();
  const by = lying();
  for (const [id, when] of by) {
    if (f && fateOf(when, f, false) === "waits") continue;
    by.delete(id);
    const a = FV.actors[id];
    if (a) a.rising = false;
  }
}

/** Those fallen whose tumble is over at the clock `c` and who are not waiting to get back up: gone now, each for its puff. */
export function goneNow(c: number): Actor[] {
  const out: Actor[] = [];
  for (const a of FV.actors) {
    if (!a || a.gone || a.rising || c < a.fallAt + TUMBLE) continue;
    a.gone = true;
    out.push(a);
  }
  return out;
}
