/**
 * A match's fight, worked out again from what the match keeps (`setupOf`): the same engine Leaf fought it with,
 * opened at its start for the stage to step as it is watched. The rules bring the engine with them, so this is
 * fetched when a match is first watched and not before.
 */
import { setupOf } from "@sequoia-leaf/critters/match.ts";
import type { Match, Stood } from "@sequoia-leaf/critters/shapes.ts";
import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { kitOf } from "@sequoia-leaf/critters/walk.ts";
import { HZ } from "@sequoia-leaf/raid/fight/core.ts";
import { openFight, stepFight } from "@sequoia-leaf/raid/fight/engine.ts";
import type { Fight, Unit } from "@sequoia-leaf/raid/fight/types.ts";

const KIT = kitOf(SPECIES);

/** The longest a fight is watched for, in seconds, however long it was fought. */
export const WATCH_MOST = 15;
/** Ticks of a fight shown in a second: a quarter faster than it was fought, and faster still for a long one. */
export const paceOf = (ticks: number): number => Math.max(HZ * 1.25, ticks / WATCH_MOST);

export interface Replay {
  /** The fight at its start, to be stepped. */
  readonly fight: Fight;
  /** How many ticks it runs. */
  readonly ticks: number;
  /**
   * Whether stepping it ends as Leaf kept the match. Rules other than these may have fought it (a page left open
   * over a change of them): such a match is told by its result alone and never played to another end.
   */
  readonly plays: boolean;
  /** Which critter of the match a unit of the fight is; one it called up is its caller's kind. */
  stood(unit: Unit): Stood | null;
}

/** What of a match its fight is played from: both parties, its dice, and how Leaf kept it ending. */
export type Fought = Pick<Match, "at" | "seed" | "level" | "result" | "ours" | "theirs">;

export function openReplay(m: Fought): Replay {
  const setup = setupOf(KIT, m);
  const cat = KIT.fights.catalog(setup.era);
  const ahead = openFight(setup, cat);
  while (!ahead.over) stepFight(ahead);
  const known = (party: readonly Stood[]): Stood[] => party.filter((c) => KIT.species.has(c.species));
  const sides = [known(m.ours), known(m.theirs)] as const;
  const fight = openFight(setup, cat);
  const stood = (u: Unit): Stood | null => {
    const caller = u.summoned ? fight.units.find((o) => o.id === u.owner) : undefined;
    if (caller && !caller.summoned) return stood(caller);
    const seat = setup.sides[u.side].figures.findIndex((f) => f.seat === u.seat);
    return sides[u.side][seat] ?? null;
  };
  return { fight, ticks: ahead.tick, plays: ahead.result === m.result, stood };
}
