/**
 * Critters fight with The Little Raid's engine, and with nothing of their own. The engine reads every
 * figure from the catalogue it is handed (`openFight`'s second argument): a critter fight is handed the
 * raid's catalogue of its era with each species standing in for the raid figure it `moves` as. The raid's
 * own fights never see that catalogue, and no line of the raid changes for it.
 */
import { type Catalog, catalogAt, type Figure } from "@sequoia-leaf/raid/content/catalog.ts";
import { STAR, type Stars, starScale } from "@sequoia-leaf/raid/content/figures.ts";
import { type Era, eraAt } from "@sequoia-leaf/raid/content/releases.ts";
import { LEVELS } from "@sequoia-leaf/raid/content/rooms.ts";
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
 * A critter's level as the engine's stars and level: its strength grows by `NUMBERS.fight.growth` of its
 * level-1 self a level, as the most stars that strength reaches and the engine's levels (`LEVELS.boost`
 * percent each) that make up the rest. A star also moves its ability to its next numbers.
 */
export function strengthOf(level: number): { readonly stars: Stars; readonly level: number } {
  const scale = 1 + (level - 1) * NUMBERS.fight.growth;
  const stars: Stars = scale >= STAR[2] ? 3 : scale >= STAR[1] ? 2 : 1;
  return { stars, level: Math.round(((scale / starScale(stars) - 1) * 100) / LEVELS.boost) };
}

/** The wild side's might: about even with the party at equal levels, whatever the two sides' sizes. */
export function wildMight(party: number, wild: number): number {
  const { even, spread } = NUMBERS.fight;
  return Math.min(1000, Math.max(10, Math.round(even * (party / wild) ** spread)));
}

// Who can reach from the back sits there; the rest stand in front, from the middle out.
const FRONT = [3, 2, 4, 1, 5, 0, 6];
const BACK = [24, 23, 25, 22, 26, 21, 27];

function placed(fighters: readonly Fighter[]): Placed[] {
  const rows = { front: 0, back: 0 };
  return fighters.map(({ species, level }) => {
    const row = species.range > 1 ? "back" : "front";
    const seat = (row === "back" ? BACK : FRONT)[rows[row]++] ?? 0;
    return { kind: species.moves, ...strengthOf(level), seat, items: [], fed: 0 };
  });
}

const sideOf = (who: string, fighters: readonly Fighter[], might: number): Party => ({
  who,
  title: "",
  figures: placed(fighters),
  boons: [],
  might,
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
      sides: [sideOf("party", party, 100), sideOf("wild", wild, wildMight(party.length, wild.length))],
    }),
    fight: (setup) => runFight(openFight(setup, catalog(setup.era))),
  };
}
