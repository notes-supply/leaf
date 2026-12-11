// How Critters' fights come out, and what Critters costs Leaf's serving thread. Win rates on fixed dice: a party of
// six drawn by meeting weight from every species, against foes as a place meets them (`wildOf`), at a level-40 party
// against every place's foes at 30 and at 40, and at each place at its own level. Then one fight of a party of six
// against one to three, and a whole 8-hour walk worked out at once (`advance`), as a player coming back to a state
// stored when it set off. Then how matches come out between parties of one band, and what one match costs as a
// command. Run with the game's species, or the tests' three while the table is empty:
//   bun tools/cost.ts [party level] [place] [dice]
import { below, type Ctx, draw32, mix, weighted } from "@sequoia-leaf/core";

import { type Fighter, fightsOf } from "../src/fight.ts";
import { critters } from "../src/game.ts";
import { xpAt } from "../src/grow.ts";
import { NUMBERS } from "../src/numbers.ts";
import { type Place, placeOf, PLACES } from "../src/places.ts";
import type { State, Stood } from "../src/shapes.ts";
import { SPECIES } from "../src/species.ts";
import { FERN, FIXTURES } from "../src/testkit.ts";
import { kitOf, wildOf } from "../src/walk.ts";

const species = SPECIES.length > 0 ? SPECIES : FIXTURES;
const level = Number(process.argv[2] ?? 34);
const place = placeOf(process.argv[3] ?? "birchley-deepwood");
if (!place) throw new Error("no such place");
const RUNS = 60;
const T0 = Date.UTC(2026, 11, 10, 12);
const ctx = (now: number, seed: number): Ctx => ({
  now,
  player: { id: "cost", guest: false },
  seed,
  room: 0,
  awards: [],
  postcards: {},
});
const said = (ms: number[]): string => {
  const sorted = ms.toSorted((a, b) => a - b);
  return `median ${sorted[Math.floor(sorted.length / 2)]?.toFixed(3)} ms, worst ${sorted.at(-1)?.toFixed(3)} ms`;
};
const six = (seed: number): Fighter[] =>
  Array.from({ length: 6 }, (_, i) => ({ species: species[mix(seed, i) % species.length] ?? FERN, level }));

/** Runs a win rate is counted over: its two-sigma spread is under 2 points. */
const RATE_RUNS = 2500;
const dice = Number(process.argv[4] ?? 1);
const kit = kitOf(species);
const byMeeting = species.map((s) => NUMBERS.walk.met[s.rarity]);
function wins(partyLevel: number, places: readonly Place[], wildLevel: (p: Place) => number): number {
  let won = 0;
  for (let run = 0; run < RATE_RUNS; run++) {
    const r = { rng: mix(dice, run) };
    const at = places[below(r, places.length)] ?? PLACES[0];
    if (!at) throw new Error("no places");
    const party = Array.from({ length: 6 }, () => ({
      species: species[weighted(r, byMeeting)] ?? FERN,
      level: partyLevel,
    }));
    const wild = wildOf(kit, at, r).map((s) => ({ species: s, level: wildLevel(at) }));
    if (kit.fights.fight(kit.fights.setup(party, wild, draw32(r), T0)).result === "win") won++;
  }
  return won / RATE_RUNS;
}
const pct = (n: number): string => `${Math.round(n * 100)}%`.padStart(4);
console.log(`win rates, ${RATE_RUNS} fights each, dice ${dice}:`);
console.log(`  40 against every place at 30  ${pct(wins(40, PLACES, () => 30))}`);
console.log(`  40 against every place at 40  ${pct(wins(40, PLACES, () => 40))}`);
for (const p of PLACES)
  console.log(`  ${p.name.padEnd(28)} ${pct(wins(p.level, [p], (q) => q.level))}  (level ${p.level})`);

const fights = fightsOf(species);
const there = species.filter((s) => s.lives.includes(place.habitat));
for (let wild = 1; wild <= 3; wild++) {
  const ms: number[] = [];
  for (let run = -5; run < RUNS; run++) {
    const foes = Array.from({ length: wild }, (_, i) => ({
      species: there[mix(run, i + 9) % there.length] ?? FERN,
      level: place.level,
    }));
    const setup = fights.setup(six(run), foes, mix(run, 3), T0);
    const began = performance.now();
    fights.fight(setup);
    if (run >= 0) ms.push(performance.now() - began);
  }
  console.log(`one fight, 6 at level ${level} against ${wild} at level ${place.level}: ${said(ms)}`);
}

const game = critters(species);
const ms: number[] = [];
const met: number[] = [];
for (let run = -5; run < RUNS; run++) {
  const hollow = six(run).map((f, i) => ({
    n: i + 1,
    species: f.species.id,
    moonlit: false,
    xp: xpAt(level),
    met: { at: T0, place: "start", by: "cost", n: i + 1 },
  }));
  const fresh: State = {
    ...game.create(ctx(T0, run)),
    hollow,
    party: hollow.map((c) => c.n),
    bag: { clay: 0, glass: 0, amber: 0, sap: 10, honey: 0 },
  };
  const answer = game.apply(fresh, { do: "walk", place: place.id, minutes: 480, sap: 10 }, ctx(T0, run));
  if ("refused" in answer) throw new Error(answer.refused);
  const stored = game.decode(game.encode(answer.state));
  if (!stored) throw new Error("does not read");
  const began = performance.now();
  const back = game.advance(stored, ctx(T0 + 480 * 60_000, 0));
  if (run < 0) continue;
  ms.push(performance.now() - began);
  met.push(back.walk?.stretches.filter((x) => x.meeting).length ?? 0);
}
console.log(`a whole 8-hour walk worked out at once: ${said(ms)}; ${Math.min(...met)} to ${Math.max(...met)} fights`);

/**
 * A party of `size` drawn by meeting weight, its levels as even as can be and summing to `strength`; null where no
 * party of that size can have that strength.
 */
function ofStrength(r: { rng: number }, size: number, strength: number): Fighter[] | null {
  if (strength < size || strength > size * NUMBERS.levels.most) return null;
  return Array.from({ length: size }, (_, i) => ({
    species: species[weighted(r, byMeeting)] ?? FERN,
    level: Math.floor(strength / size) + (i < strength % size ? 1 : 0),
  }));
}
const BANDS = Math.floor((NUMBERS.party * NUMBERS.levels.most) / NUMBERS.match.band) + 1;
/** Side 0's share of matches between two parties of one band, each of a size `sizes` gives it, scoring a draw half. */
function bandWins(sizes: (r: { rng: number }) => readonly [number, number]): number {
  let score = 0;
  let runs = 0;
  for (let run = 0; runs < RATE_RUNS; run++) {
    const r = { rng: mix(dice ^ 0xba4d, run) };
    const band = below(r, BANDS);
    const [a, b] = sizes(r);
    const at = () => band * NUMBERS.match.band + below(r, NUMBERS.match.band);
    const ours = ofStrength(r, a, at());
    const theirs = ofStrength(r, b, at());
    if (ours === null || theirs === null) continue;
    const { result } = kit.fights.fight(kit.fights.versus(ours, theirs, draw32(r), T0));
    score += result === "win" ? 1 : result === "draw" ? 0.5 : 0;
    runs++;
  }
  return score / runs;
}
const size = (r: { rng: number }) => NUMBERS.match.least + below(r, NUMBERS.party - NUMBERS.match.least + 1);
console.log(`matches within one band (${NUMBERS.match.band} levels wide), ${RATE_RUNS} each, the first party's share:`);
console.log(`  any sizes, 3 to 6         ${pct(bandWins((r) => [size(r), size(r)]))}`);
console.log(`  6 against 6               ${pct(bandWins(() => [6, 6]))}`);
console.log(`  3 against 3               ${pct(bandWins(() => [3, 3]))}`);
console.log(`  3 against 6               ${pct(bandWins(() => [3, 6]))}`);

const stood = (party: readonly Fighter[]): Stood[] =>
  party.map((f) => ({ species: f.species.id, form: f.species.name, level: f.level, moonlit: false }));
const matchMs: number[] = [];
for (let run = -5; run < RUNS; run++) {
  const hollow = six(run).map((f, i) => ({
    n: i + 1,
    species: f.species.id,
    moonlit: false,
    xp: xpAt(level),
    met: { at: T0, place: "start", by: "cost", n: i + 1 },
  }));
  const mine: State = { ...game.create(ctx(T0, run)), hollow, party: hollow.map((c) => c.n) };
  const them = { player: "them", name: "Them", data: { party: stood(six(run + 1000)), rating: 1000 }, of: 1 };
  const began = performance.now();
  const answer = game.apply(mine, { do: "match" }, { ...ctx(T0, run), met: them });
  if (run >= 0) matchMs.push(performance.now() - began);
  if ("refused" in answer) throw new Error(answer.refused);
}
console.log(`one match as a command, 6 at level ${level} against 6 at level ${level}: ${said(matchMs)}`);
