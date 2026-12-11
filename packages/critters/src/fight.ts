/**
 * Critters fight with The Little Raid's engine, and with nothing of their own. The engine reads every
 * figure from the catalogue it is handed (`openFight`'s second argument): a critter fight is handed the
 * raid's catalogue of its era with each species standing in for the raid figure it `moves` as. The raid's
 * own fights never see that catalogue, and no line of the raid changes for it.
 */
import { type Catalog, catalogAt, type Figure } from "@sequoia-leaf/raid/content/catalog.ts";
import { STAR, type Stars, starScale } from "@sequoia-leaf/raid/content/figures.ts";
import { type Era, eraAt } from "@sequoia-leaf/raid/content/releases.ts";
import { openFight, runFight } from "@sequoia-leaf/raid/fight/engine.ts";
import type { FightSetup, FightSummary } from "@sequoia-leaf/raid/fight/types.ts";
import type { Party, Placed } from "@sequoia-leaf/raid/party.ts";

import { NUMBERS } from "./numbers.ts";
import type { Species } from "./shapes.ts";

/** A critter as it fights: its species and level. */
export interface Fighter {
  readonly species: Species;
  readonly level: number;
}

/**
 * A critter's level as the engine sees it: its strength grows by `NUMBERS.fight.growth` of its level-1 self a
 * level, as the most stars that strength reaches (a star grows its body and moves its ability to its next
 * numbers) and the rest of it (`rest`, from 1 to under a star's step), which its side's might carries. Might
 * grows a body and its abilities alike; the engine's own level grows a body alone, which tilted fights toward
 * the party as levels rose within a star, more the more a side leans on its abilities.
 */
/** A critter's fight scale at a level: its level-1 self, grown by `NUMBERS.fight.growth` of it a level. */
export const scaleOf = (level: number): number => 1 + (level - 1) * NUMBERS.fight.growth;

export function strengthOf(level: number): { readonly stars: Stars; readonly rest: number } {
  const scale = scaleOf(level);
  const stars: Stars = scale >= STAR[2] ? 3 : scale >= STAR[1] ? 2 : 1;
  return { stars, rest: scale / starScale(stars) };
}

/**
 * The wild side's might before its strength past its stars: about even with the party at equal levels whatever
 * the two sides' sizes, and `deeper` more for each level the wild critters are past 1, so a place at a party's
 * own level is won a little more than half the time low down and about half at the top.
 */
export function wildMight(party: number, wild: readonly Fighter[]): number {
  const { even, spread, deeper, bend } = NUMBERS.fight;
  const level = wild.reduce((sum, f) => sum + f.level, 0) / Math.max(1, wild.length);
  const depth = (level - 1) / (NUMBERS.levels.most - 1);
  return even * (party / Math.max(1, wild.length)) ** spread * (1 + deeper * depth ** bend);
}

/** A side's might: `base` times the mean of its critters' strength past their stars. */
const mightOf = (fighters: readonly Fighter[], base: number): number =>
  Math.max(
    10,
    Math.round((base * fighters.reduce((sum, f) => sum + strengthOf(f.level).rest, 0)) / Math.max(1, fighters.length)),
  );

// Who can reach from the back sits there; the rest stand in front, from the middle out.
const FRONT = [3, 2, 4, 1, 5, 0, 6];
const BACK = [24, 23, 25, 22, 26, 21, 27];

function placed(fighters: readonly Fighter[]): Placed[] {
  const rows = { front: 0, back: 0 };
  return fighters.map(({ species, level }) => {
    const row = species.range > 1 ? "back" : "front";
    const seat = (row === "back" ? BACK : FRONT)[rows[row]++] ?? 0;
    return { kind: species.moves, stars: strengthOf(level).stars, seat, items: [], fed: 0 };
  });
}

const sideOf = (who: string, fighters: readonly Fighter[], base: number): Party => ({
  who,
  title: "",
  figures: placed(fighters),
  boons: [],
  might: mightOf(fighters, base),
});

const asFigure = (s: Species): Figure => ({
  ...s,
  since: "base",
  access: "shared",
  everyones: false,
  retired: false,
  prize: s.rarity,
  look: "set",
  chairs: 1,
});

export interface Fights {
  /** The raid's catalogue of an era, with every species in the place of the figure it moves as. */
  readonly catalog: (era: Era) => Catalog;
  /** A meeting as the engine plays it: the party (side 0) against the wild critters (side 1), at Leaf's clock `at`. */
  readonly setup: (party: readonly Fighter[], wild: readonly Fighter[], seed: number, at: number) => FightSetup;
  /** One player's party (side 0) against another's (side 1): both at might 100, each carrying its strength past its stars. */
  readonly versus: (ours: readonly Fighter[], theirs: readonly Fighter[], seed: number, at: number) => FightSetup;
  readonly fight: (setup: FightSetup) => FightSummary;
}

export function fightsOf(species: readonly Species[]): Fights {
  const made = new Map<Era, Catalog>();
  const catalog = (era: Era): Catalog => {
    const had = made.get(era);
    if (had) return had;
    const raid = catalogAt(era);
    const cat: Catalog = {
      ...raid,
      figures: { ...raid.figures, ...Object.fromEntries(species.map((s) => [s.moves, asFigure(s)])) },
    };
    made.set(era, cat);
    return cat;
  };
  return {
    catalog,
    setup: (party, wild, seed, at) => ({
      seed: seed >>> 0,
      era: eraAt(at),
      sides: [sideOf("party", party, 100), sideOf("wild", wild, wildMight(party.length, wild))],
    }),
    versus: (ours, theirs, seed, at) => ({
      seed: seed >>> 0,
      era: eraAt(at),
      sides: [sideOf("party", ours, 100), sideOf("them", theirs, 100)],
    }),
    fight: (setup) => runFight(openFight(setup, catalog(setup.era))),
  };
}
