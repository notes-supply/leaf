/**
 * Matches: a player's party against another player's as Leaf last kept it. The other player need not be there,
 * and nothing of theirs changes. A party of 3 or more is kept (`Done.keep`) whenever it changes or grows, under
 * a slot for its band of strength and under its owner's own; a match is handed one kept party (`Ctx.met`) from
 * the slot the game `meets`: its own size, in its band. Nothing is staked: a match moves a rating and pays a little xp, and loses nothing.
 */
import type { FightResult, FightSetup } from "@sequoia-leaf/raid/fight/types.ts";

import { type Fighter, scaleOf } from "./fight.ts";
import { formNameOf, levelOf } from "./grow.ts";
import { NUMBERS } from "./numbers.ts";
import type { Battles, KeptParty, Match, State, Stood } from "./shapes.ts";
import { type Kit, wonXp } from "./walk.ts";

const DAY = 86_400_000;
const { least, strength, band, rating, lostShare } = NUMBERS.match;

/** A player who has fought no match. */
export const NO_BATTLES: Battles = {
  rating: rating.start,
  won: 0,
  lost: 0,
  drawn: 0,
  day: 0,
  paid: 0,
  last: null,
  kept: null,
  matches: [],
};

/** The party as it stands, in order: what a match fights with and Leaf keeps. Null while it has fewer than 3. */
export function standingOf(kit: Kit, s: State): Stood[] | null {
  const party = s.party.flatMap((n) => s.hollow.find((c) => c.n === n) ?? []);
  if (party.length < least) return null;
  return party.map((c) => {
    const level = levelOf(c.xp);
    return {
      species: c.species,
      form: formNameOf(kit.species.get(c.species), c.species, level),
      level,
      moonlit: c.moonlit,
    };
  });
}

/** What Leaf keeps of a player's party for others to meet, or null while it has fewer than 3. */
export function keptOf(kit: Kit, s: State): KeptParty | null {
  const party = standingOf(kit, s);
  return party === null ? null : { party, rating: s.battles.rating };
}

/** A critter's strength at a level: `unit` at level 1, growing as its fight scale to the power `power`. */
export const strengthAt = (level: number): number => strength.unit * scaleOf(level) ** strength.power;

/** A party's strength (its critters', summed and rounded) and the band it falls in. */
export const strengthOf = (party: readonly Stood[]): number =>
  Math.round(party.reduce((sum, c) => sum + strengthAt(c.level), 0));
export const bandOf = (party: readonly Stood[]): number => Math.floor(strengthOf(party) / band);

/** Where a kept party is met: by a match of its own size in its band, and by a spar with its owner. */
export const bandSlot = (party: readonly Stood[]): string => `band:${party.length}:${bandOf(party)}`;
export const ownSlot = (player: string): string => `of:${player}`;

/** Elo: `k` times how much better a match came out than its chance said, so more for an upset, and for a loss less. */
export function ratingChange(ours: number, theirs: number, result: FightResult): number {
  const expected = 1 / (1 + 10 ** ((theirs - ours) / rating.scale));
  const score = result === "win" ? 1 : result === "draw" ? 0.5 : 0;
  return Math.round(rating.k * (score - expected));
}

/**
 * Xp each critter of a party gets from a rated match: what a won walk fight at the party's own level pays, against
 * as many wild critters as a walk meets on average; `lostShare` of it for a loss or a draw.
 */
export function xpOf(party: readonly Stood[], result: FightResult): number {
  const level = Math.round(party.reduce((sum, c) => sum + c.level, 0) / party.length);
  const foes = (NUMBERS.walk.foes.least + NUMBERS.walk.foes.most) / 2;
  const won = wonXp(level * foes, party.length);
  return result === "win" ? won : Math.floor(won * lostShare);
}

/** The UTC day of Leaf's clock: the day a match's xp is counted on. */
export const dayOf = (now: number): number => Math.floor(now / DAY);

/** Those of a party these rules know, as they fight. */
export const fightersOf = (kit: Kit, party: readonly Stood[]): Fighter[] =>
  party.flatMap((c) => {
    const species = kit.species.get(c.species);
    return species ? [{ species, level: c.level }] : [];
  });

/** The fight a match was, worked out again from what it left: the page replays a match from this. */
export const setupOf = (kit: Kit, m: Pick<Match, "ours" | "theirs" | "seed" | "at">): FightSetup =>
  kit.fights.versus(fightersOf(kit, m.ours), fightersOf(kit, m.theirs), m.seed, m.at);
