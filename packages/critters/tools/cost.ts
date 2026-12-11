// How Critters' fights come out, and what Critters costs Leaf's serving thread. Win rates on fixed dice: a party of
// six drawn by meeting weight from every species, against foes as a place meets them (`wildOf`), at a level-40 party
// against every place's foes at 30 and at 40, and at each place at its own level. Then one fight of a party of six
// against one to three, and a whole 8-hour walk worked out at once (`advance`), as a player coming back to a state
// stored when it set off. Then how matches come out between parties of every size in one band of strength, and what
// one match costs as a command. Run with the game's species, or the tests' three while the table is empty:
//   bun tools/cost.ts [party level] [place] [dice]
import { below, type Ctx, draw32, mix, weighted } from "@sequoia-leaf/core";

import { type Fighter, fightsOf } from "../src/fight.ts";
import { critters } from "../src/game.ts";
import { xpAt } from "../src/grow.ts";
import { bandOf, strengthAt } from "../src/match.ts";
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

/** A party of `size` drawn by meeting weight, its levels as even as can be and its strength as near `target` as they come. */
function partyOf(r: { rng: number }, size: number, target: number): { fighters: Fighter[]; stood: Stood[] } {
  const most = NUMBERS.levels.most;
  let low = 1;
  while (low < most && strengthAt(low + 1) * size <= target) low++;
  let levels: number[] = [];
  let gap = Infinity;
  for (let up = 0; up <= size; up++) {
    const some = Array.from({ length: size }, (_, i) => Math.min(most, low + (i < up ? 1 : 0)));
    const off = Math.abs(some.reduce((sum, l) => sum + strengthAt(l), 0) - target);
    if (off < gap) [gap, levels] = [off, some];
  }
  const fighters = levels.map((l) => ({ species: species[weighted(r, byMeeting)] ?? FERN, level: l }));
  return { fighters, stood: stood(fighters) };
}
const stood = (party: readonly Fighter[]): Stood[] =>
  party.map((f) => ({ species: f.species.id, form: f.species.name, level: f.level, moonlit: false }));
/** Runs a cell of the size table is counted over: its two-sigma spread is about 3 points. */
const BAND_RUNS = 1000;
/** Side 0's share of matches between a party of `a` and one of `b`, both of strength in `band`, a draw half; null where none can be. */
function bandWins(a: number, b: number, band: number): number | null {
  let score = 0;
  let runs = 0;
  for (let run = 0; runs < BAND_RUNS && run < 20 * BAND_RUNS; run++) {
    const r = { rng: mix(dice ^ 0xba4d, run) };
    const at = () => (band + below(r, 1000) / 1000) * NUMBERS.match.band;
    const ours = partyOf(r, a, at());
    const theirs = partyOf(r, b, at());
    if (bandOf(ours.stood) !== band || bandOf(theirs.stood) !== band) continue;
    const { result } = kit.fights.fight(kit.fights.versus(ours.fighters, theirs.fighters, draw32(r), T0));
    score += result === "win" ? 1 : result === "draw" ? 0.5 : 0;
    runs++;
  }
  return runs === 0 ? null : score / runs;
}
const SIZES = [3, 4, 5, 6];
const { band } = NUMBERS.match;
console.log(
  `every size against every size in one band (${band} of strength wide), ${BAND_RUNS} each, the first's share:`,
);
console.log(`  (a match meets its own size: the floor and the cap of a size fall inside bands)`);
for (const n of [1, 3, 5, 7]) {
  const cells = SIZES.flatMap((a, i) =>
    SIZES.slice(i).flatMap((b) => {
      const won = bandWins(a, b, n);
      return won === null ? [] : [`${a}v${b} ${pct(won)}`];
    }),
  );
  console.log(`  band ${n} (${n * band}-${(n + 1) * band - 1}) `.padEnd(22) + cells.join("  "));
}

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
