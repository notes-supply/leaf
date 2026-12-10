// Three plain species for the tests, not the game's: each moves as a figure of the raid's base set, with its numbers.
// And the game run with them, a clock and the moves the tests make.
import { type Ctx, type Done, isRefused } from "@sequoia-leaf/core";

import { type Command, critters, type Note } from "./game.ts";
import { xpAt } from "./grow.ts";
import type { Critter, Species, State } from "./shapes.ts";

export const FERN: Species = {
  id: "fern",
  name: "Fern",
  rarity: "Leafkin",
  lives: ["woods", "fields", "town"],
  forms: [
    { name: "Fern", from: 1 },
    { name: "Bracken", from: 16 },
    { name: "Old Bracken", from: 32 },
  ],
  starter: true,
  moves: "emberkit",
  tier: 1,
  kin: "ember",
  calling: "fang",
  extra: [],
  hp: 270,
  attack: 30,
  speed: 0.75,
  range: 1,
  armour: 20,
  ward: 15,
  mana: [0, 50],
  ability: {
    name: "Spark",
    shape: "line",
    text: "{damage} magic damage to its target and the one behind.",
    n: { damage: [75, 130, 235] },
    short: "{damage} magic to target and the one behind.",
  },
  quip: "A test fern.",
};

export const PUFF: Species = {
  id: "puff",
  name: "Puff",
  rarity: "Sprite",
  lives: ["marsh", "pond", "town"],
  forms: [{ name: "Puff", from: 1 }],
  starter: true,
  moves: "mossmote",
  tier: 1,
  kin: "moss",
  calling: "mender",
  extra: [],
  hp: 250,
  attack: 20,
  speed: 0.65,
  range: 4,
  armour: 10,
  ward: 20,
  mana: [20, 60],
  ability: {
    name: "Cushion",
    shape: "ally",
    text: "A shield of {shield} for {lasts} seconds on the most hurt.",
    n: { shield: [110, 190, 340], lasts: [4, 4, 4] },
    short: "Shield {shield} on most hurt ally for {lasts}s.",
  },
  quip: "A test puff.",
};

export const DIGGER: Species = {
  id: "digger",
  name: "Digger",
  rarity: "Druid",
  lives: ["hills", "shore", "fields"],
  forms: [
    { name: "Digger", from: 1 },
    { name: "Delver", from: 20 },
  ],
  starter: true,
  moves: "worm",
  tier: 1,
  kin: "burrow",
  calling: "sneak",
  extra: [],
  hp: 260,
  attack: 28,
  speed: 0.8,
  range: 1,
  armour: 15,
  ward: 15,
  mana: [0, 50],
  ability: {
    name: "Under",
    shape: "leap",
    text: "Comes up by the furthest enemy for {damage} physical damage.",
    n: { damage: [90, 160, 285] },
    short: "Burrows to furthest enemy. {damage} physical.",
  },
  quip: "A test digger.",
};

export const FIXTURES: readonly Species[] = [FERN, PUFF, DIGGER];

export const GAME = critters(FIXTURES);

/** Thursday 10 December 2026, 12:00 UTC. */
export const T0 = Date.UTC(2026, 11, 10, 12);
export const MINUTE = 60_000;

export const ctxAt = (now: number, seed = 7, guest = false): Ctx => ({
  now,
  player: { id: "mossback", guest },
  seed,
  room: 20_000,
  awards: [],
  postcards: {},
});

/** A command done, or the test fails with why it was refused. */
export function did(state: State, command: Command, ctx: Ctx = ctxAt(T0)): Done<State, Note> {
  const answer = GAME.apply(state, command, ctx);
  if (isRefused(answer)) throw new Error(`refused: ${answer.refused}`);
  return answer;
}

/** Why a command was refused, or "done". */
export function refusal(state: State, command: Command, ctx: Ctx = ctxAt(T0)): string {
  const answer = GAME.apply(state, command, ctx);
  return isRefused(answer) ? answer.refused : "done";
}

/** A new player who has taken a starter at `now`. */
export const started = (species = "fern", now = T0): State =>
  did(GAME.create(ctxAt(now)), { do: "start", species }, ctxAt(now)).state;

/** The same hollow with every critter at `xp`. */
export function withXp(s: State, xp: number): State {
  const hollow: Critter[] = [];
  for (const c of s.hollow) hollow.push({ ...c, xp });
  return { ...s, hollow };
}

/** The same hollow with every critter at a level. */
export const atLevel = (s: State, level: number): State => withXp(s, xpAt(level));

export const advanced = (s: State, now: number): State => GAME.advance(s, ctxAt(now));

/** The state with one more critter: a copy of its first, numbered `n` and caught as `n`, of `species` if one is named. */
export function withCritter(s: State, n: number, species?: string): State {
  const [first] = s.hollow;
  if (!first) throw new Error("no critter to copy");
  const critter = { ...first, n, met: { ...first.met, n }, ...(species === undefined ? {} : { species }) };
  return { ...s, hollow: [...s.hollow, critter], next: Math.max(s.next, n + 1) };
}
