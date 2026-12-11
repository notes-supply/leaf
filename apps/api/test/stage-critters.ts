import { chance, mix, type PlayerId } from "@sequoia-leaf/core";
import { CRITTERS, type State } from "@sequoia-leaf/critters";
import { xpAt } from "@sequoia-leaf/critters/grow.ts";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { type Critter, ITEMS, type Sighting } from "@sequoia-leaf/critters/shapes.ts";
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { keepStaged } from "./stage-kept.ts";

const MINUTE = 60_000;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;
const text = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

/**
 * One step of staging a player's critters for a tour:
 * `hollow` critters to add (`species`, `level`, and `moonlit`, `name`, `party`, `xp` short of the level's as `short`);
 * `sightings` to add (`species`, `level`, `place`, `moonlit`, `throws`); `bag` counts; `seen` and `caught` species;
 * `walk` a walk set off `ago` minutes ago (`place`, `minutes`, `sap`, `seed`), which Leaf works out as it is read;
 * or, with `meetsIn`, set off so that its first meeting falls that many seconds from now, to watch it happen.
 */
function step(s: State, op: Record<string, unknown>, now: number, player: PlayerId): State {
  let next = s.next;
  const hollow: Critter[] = [...s.hollow];
  const party = [...s.party];
  const seen = new Set(s.seen);
  const caught = new Set(s.caught);
  for (const c of Array.isArray(op.hollow) ? op.hollow : []) {
    const species = isRecord(c) ? text(c.species) : null;
    if (!isRecord(c) || species === null) continue;
    const level = whole(c.level, 40) ?? 1;
    const n = next++;
    const name = text(c.name);
    hollow.push({
      n,
      species,
      moonlit: c.moonlit === true,
      xp: Math.max(0, xpAt(level) - (whole(c.short, 1e6) ?? 0)),
      met: { at: now - (whole(c.ago, 1e6) ?? 60) * MINUTE, place: text(c.place) ?? "birchley-copse", by: player, n },
      ...(name === null ? {} : { name }),
    });
    if (c.party === true && party.length < 6) party.push(n);
    seen.add(species);
    caught.add(species);
  }
  const sightings: Sighting[] = [...s.sightings];
  for (const x of Array.isArray(op.sightings) ? op.sightings : []) {
    const species = isRecord(x) ? text(x.species) : null;
    if (!isRecord(x) || species === null) continue;
    sightings.push({
      n: next++,
      species,
      moonlit: x.moonlit === true,
      level: whole(x.level, 40) ?? 1,
      at: now - 5 * MINUTE,
      place: text(x.place) ?? "birchley-copse",
      throws: whole(x.throws, 2) ?? 0,
    });
    seen.add(species);
  }
  for (const id of Array.isArray(op.seen) ? op.seen : []) if (typeof id === "string") seen.add(id);
  for (const id of Array.isArray(op.caught) ? op.caught : [])
    if (typeof id === "string") [seen, caught].forEach((set) => set.add(id));
  const bag = { ...s.bag };
  if (isRecord(op.bag)) for (const item of ITEMS) bag[item] = whole(op.bag[item], 999) ?? bag[item];
  const w = isRecord(op.walk) ? op.walk : null;
  const walk =
    w === null
      ? s.walk
      : {
          n: next++,
          place: text(w.place) ?? "guild-lanes",
          from: fromOf(w, now),
          minutes: whole(w.minutes, 480) ?? 60,
          sap: whole(w.sap, 10) ?? 0,
          seed: whole(w.seed, 0xffffffff) ?? 1,
          stretches: [],
          coins: 0,
          home: null,
          setOff: party.flatMap((n) => hollow.filter((c) => c.n === n).map((c) => ({ n, xp: c.xp }))),
        };
  return { ...s, hollow, party, sightings, seen: [...seen], caught: [...caught], bag, walk, next };
}

/** When a staged walk set off: so long ago, or so that its first stretch (which its dice place) falls `meetsIn` seconds from now. */
function fromOf(w: Record<string, unknown>, now: number): number {
  const meetsIn = whole(w.meetsIn, 600);
  if (meetsIn === null) return now - (whole(w.ago, 1e5) ?? 0) * MINUTE;
  const first = Math.floor(chance({ rng: mix(whole(w.seed, 0xffffffff) ?? 1, 0) }) * NUMBERS.walk.stretch);
  return now + meetsIn * 1000 - first;
}

/** Stages the asking player's critters: `fresh` starts from a new player's state, every other step adds to what is kept. */
export const stageCritters = (playerId: PlayerId, ops: readonly unknown[], now: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const stored = yield* SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ state: Schema.String }),
      execute: (player) => sql`SELECT state FROM play_state WHERE player_id = ${player} AND game = 'critters'`,
    })(playerId);
    const ctx = { now, player: { id: playerId, guest: false }, seed: 1, room: 0, awards: [], postcards: {} };
    let s = (Option.isSome(stored) ? CRITTERS.decode(stored.value.state) : null) ?? CRITTERS.create(ctx);
    for (const op of ops) {
      if (!isRecord(op)) continue;
      if (op.fresh === true) s = CRITTERS.create(ctx);
      s = step(s, op, now, playerId);
    }
    yield* keepStaged(playerId, "critters", CRITTERS.encode(s), undefined, now);
    return { hollow: s.hollow.length, party: s.party, sightings: s.sightings.length, walk: s.walk?.place ?? null };
  });
