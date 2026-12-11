/**
 * Time passing in Critters, as a function of Leaf's clock. A walk is cut into stretches (`NUMBERS.walk.stretch`);
 * stretch k is worked out from the walk's dice mixed with k alone, so it comes out the same whoever works it
 * out and however the clock is stepped to it: when in its stretch it falls, what is found, who is met and the
 * fight. Stretches are done in order, each on the state the last left (the party's xp grows as it goes), and
 * nothing but the stretches done is kept. Clay jars come back on the same clock, in order with the stretches.
 */
import { below, chance, draw32, mix, type Stream, weighted } from "@sequoia-leaf/core";

import { type Fighter, type Fights, fightsOf } from "./fight.ts";
import { levelOf, withForms, XP_MOST } from "./grow.ts";
import { NUMBERS } from "./numbers.ts";
import { type Place, placeOf } from "./places.ts";
import { type Habitat, ITEMS, type Meeting, type Species, type SpeciesId, type State, type Walk } from "./shapes.ts";

const MINUTE = 60_000;

/** What the rules know of the species they are run with. */
export interface Kit {
  readonly species: ReadonlyMap<SpeciesId, Species>;
  readonly dwellers: (habitat: Habitat) => readonly Species[];
  readonly fights: Fights;
}

export function kitOf(species: readonly Species[]): Kit {
  return {
    species: new Map(species.map((s) => [s.id, s])),
    dwellers: (habitat) => species.filter((s) => s.lives.includes(habitat)),
    fights: fightsOf(species),
  };
}

/** Leaf's clock when a walk comes home by itself. */
export const endOf = (walk: Pick<Walk, "from" | "minutes">): number => walk.from + walk.minutes * MINUTE;

/** Stretch k's own dice: the first draw is where in the stretch it falls. */
const diceOf = (walk: Walk, k: number): Stream => ({ rng: mix(walk.seed, k) });

/** When stretch k falls, or null where that is not before the walk comes home. */
function stretchAt(walk: Walk, k: number): number | null {
  const at = walk.from + Math.floor((k + chance(diceOf(walk, k))) * NUMBERS.walk.stretch);
  return at < endOf(walk) ? at : null;
}

/** Clay jars come back up to Leaf's clock `t`: one every `every` up to `most`, never taking away jars found or bought past it. */
function clayTo(s: State, t: number): State {
  const { every, most } = NUMBERS.clay;
  if (t < s.clayAt) return s;
  const due = Math.floor((t - s.clayAt) / every) + 1;
  const clay = Math.max(s.bag.clay, Math.min(most, s.bag.clay + due));
  return { ...s, bag: clay === s.bag.clay ? s.bag : { ...s.bag, clay }, clayAt: s.clayAt + due * every };
}

/** Who a place meets in a stretch: one to three of those living there, each drawn by its rarity's meeting weight. */
export function wildOf(kit: Kit, place: Place, r: Stream): Species[] {
  const there = kit.dwellers(place.habitat);
  if (there.length === 0) return [];
  const { least, most } = NUMBERS.walk.foes;
  const weights = there.map((s) => NUMBERS.walk.met[s.rarity]);
  const wild: Species[] = [];
  for (let n = least + below(r, most - least + 1); n > 0; n--) {
    const one = there[weighted(r, weights)];
    if (one) wild.push(one);
  }
  return wild;
}

/** Xp each critter of a party of `party` gets for a fight won against foes whose levels sum to `foeLevels`. */
export const wonXp = (foeLevels: number, party: number): number =>
  Math.floor((NUMBERS.levels.perFoeLevel * foeLevels) / party);

const plus = <T>(list: readonly T[], more: readonly T[]): readonly T[] => {
  const added = more.filter((v, i) => !list.includes(v) && more.indexOf(v) === i);
  return added.length === 0 ? list : [...list, ...added];
};

/** Stretch k of the walk that is out, at `at`: a find, then a meeting. */
function stretch(kit: Kit, s: State, walk: Walk, k: number, at: number): State {
  const r = diceOf(walk, k);
  chance(r);
  const { find } = NUMBERS.walk;
  const found =
    chance(r) < find.chance
      ? ITEMS[
          weighted(
            r,
            ITEMS.map((item) => find.what[item]),
          )
        ]
      : undefined;
  const bag = found === undefined ? s.bag : { ...s.bag, [found]: Math.min(NUMBERS.bag, s.bag[found] + 1) };
  const place = placeOf(walk.place);
  const party = s.party.flatMap((n) => s.hollow.find((c) => c.n === n) ?? []);
  const fighters = party.flatMap((c): Fighter[] => {
    const species = kit.species.get(c.species);
    return species ? [{ species, level: levelOf(c.xp) }] : [];
  });
  const wild = place === undefined ? [] : wildOf(kit, place, r);
  const quiet = {
    ...s,
    bag,
    walk: { ...walk, stretches: [...walk.stretches, { at, ...(found ? { found } : {}), meeting: null }] },
  };
  if (place === undefined || wild.length === 0 || fighters.length === 0) return quiet;
  const met = wild.map((species) => ({ species, level: place.level }));
  const { fights } = kit;
  const won = fights.fight(fights.setup(fighters, met, draw32(r), at)).result === "win";
  const moonlit = chance(r) < NUMBERS.catch.moonlit;
  const seen = plus(
    s.seen,
    wild.map((w) => w.id),
  );
  const wilds = met.map((w) => ({ species: w.species.id, level: w.level }));
  const done = (meeting: Meeting, changes: Partial<State>, walked: Partial<Walk>): State => ({
    ...s,
    bag,
    seen,
    ...changes,
    walk: { ...walk, ...walked, stretches: [...walk.stretches, { at, ...(found ? { found } : {}), meeting }] },
  });
  if (!won) {
    const lost = { wild: wilds, won: false, xp: 0 };
    return walk.sap > 0
      ? done({ ...lost, sap: true }, {}, { sap: walk.sap - 1 })
      : done(lost, {}, { home: { at, why: "beaten" } });
  }
  const xp = wonXp(
    met.reduce((sum, w) => sum + w.level, 0),
    fighters.length,
  );
  const hollow = s.hollow.map((c) => (s.party.includes(c.n) ? { ...c, xp: Math.min(XP_MOST, c.xp + xp) } : c));
  const coins = walk.coins + NUMBERS.walk.coinsPerWin;
  const lead = wilds[0];
  if (lead === undefined || s.sightings.length >= NUMBERS.sightings) {
    return done({ wild: wilds, won: true, xp }, { hollow }, { coins });
  }
  const sighting = { n: s.next, ...lead, moonlit, at, place: walk.place, throws: 0 };
  return done(
    { wild: wilds, won: true, xp, sighting: s.next },
    { hollow, sightings: [...s.sightings, sighting], next: s.next + 1 },
    { coins },
  );
}

/**
 * Everything that has happened by Leaf's clock `now`: every stretch of the walk out that has fallen, in
 * order, and clay jars come back in between; the walk home once it has run its length or was beaten with
 * no sap to carry it on. A state already at `now` is given back as it is.
 */
export function advance(kit: Kit, state: State, now: number): State {
  let s = state;
  const out = s.walk;
  if (out !== null && out.home === null) {
    for (let k = out.stretches.length; s.walk !== null && s.walk.home === null; k++) {
      const at = stretchAt(out, k);
      if (at === null || at > now) break;
      s = withForms(kit.species, stretch(kit, clayTo(s, at), s.walk, k, at));
    }
    const walk = s.walk;
    if (walk !== null && walk.home === null && now >= endOf(walk)) {
      s = { ...clayTo(s, endOf(walk)), walk: { ...walk, home: { at: endOf(walk), why: "done" } } };
    }
  }
  return clayTo(s, now);
}
