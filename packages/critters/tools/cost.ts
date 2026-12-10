// What Critters costs Leaf's serving thread: one fight of a party of six against one to three, and a whole
// 8-hour walk worked out at once (`advance`), as a player coming back to a state stored when it set off.
// Run with the game's species, or the tests' three while the table is empty:
//   bun tools/cost.ts [party level] [place]
import { type Ctx, mix } from "@sequoia-leaf/core";

import { type Fighter, fightsOf } from "../src/fight.ts";
import { critters } from "../src/game.ts";
import { xpAt } from "../src/grow.ts";
import { placeOf } from "../src/places.ts";
import type { State } from "../src/shapes.ts";
import { SPECIES } from "../src/species.ts";
import { FERN, FIXTURES } from "../src/testkit.ts";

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
