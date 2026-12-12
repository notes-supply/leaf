// bun apps/api/test/worker-tend-dry-run.ts <db>
// One hour of background tending per eligible home. The source is opened read-only and closed before
// simulation. Only counts leave the process, even on failure. Rejection reasons can overlap.
import { SqliteClient } from "@effect/sql-sqlite-bun";
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { needsClocks } from "@sequoia-leaf/factory/named.ts";
import first from "@sequoia-leaf/world/data/world.json" with { type: "json" };
import { firstRegion, joinRegions, readRegion } from "@sequoia-leaf/world/regions";
import { Effect, Exit, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import playTables from "../migrations/0017_play.ts";
import earned from "../migrations/0018_earned.ts";
import standings from "../migrations/0019_standings.ts";
import homes from "../migrations/0059_world_homes.ts";
import orders from "../migrations/0065_town_orders.ts";
import { CATCHUP_PACE, homeAlone } from "../src/play/catching.ts";
import { Coins } from "../src/play/coins.ts";
import { yardEncoder } from "../src/play/copy.ts";
import { ctxOf, GAMES, type Given, played } from "../src/play/games.ts";
import { PlayStore } from "../src/play/store.ts";
import { type Left, left, rests, type SliceAsked, slicer, within } from "../src/play/tending.ts";
import { PlayerUuid } from "../src/wire.ts";
import { WorldClaims } from "../src/world/claims.ts";
import { landsOf } from "../src/world/land.ts";
import { TownOrders } from "../src/world/orders.ts";
import { WorldRegions } from "../src/world/regions.ts";

// Inspect the saved moment without decoding the yard under the source transaction. The target is
// an hour past the point from which a tend runs (LEAD ticks behind Leaf), subject to the usual away cap.
const shapeOf = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      at: Schema.optionalKey(Schema.Int),
      outposts: Schema.optionalKey(Schema.Array(Schema.Unknown)),
      routes: Schema.optionalKey(Schema.Array(Schema.Unknown)),
    }),
  ),
);

const snapshot = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const store = yield* PlayStore;
  const coins = yield* Coins;
  return yield* sql.withTransaction(
    Effect.gen(function* () {
      const players = yield* SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ player: PlayerUuid }),
        execute: () => sql`SELECT player_id AS player FROM play_state WHERE game = 'works' ORDER BY player_id`,
      })(undefined);
      const yards = yield* Effect.forEach(players, ({ player }) =>
        Effect.gen(function* () {
          const row = Option.getOrThrow(yield* store.read(player, "works"));
          const ids = GAMES.works.needs(row.state);
          const bodies = yield* store.lands(ids);
          const shape = Option.getOrUndefined(shapeOf(row.state));
          const at = Math.max(0, shape?.at ?? 0) + F.LEAD * F.TICK_MS + 3_600_000;
          const given = yield* store.given(player, false, at);
          return { player, row, ids, bodies, at, given, room: yield* coins.room(player, at) };
        }),
      );
      const regions = yield* sql<{ file: string }>`SELECT file FROM world_regions ORDER BY region`;
      // Only the columns needed to draw orders, account for earlier gifts and deduplicate payments.
      const tables = {
        world_homes: yield* sql`SELECT site, player_id, moved_at FROM world_homes`,
        play_state:
          yield* sql`SELECT player_id, game, rev, '' AS state, updated_at FROM play_state WHERE game = 'works'`,
        standings:
          yield* sql`SELECT player_id, game, score, also, guest, updated_at FROM standings WHERE game = 'works'`,
        town_orders: yield* sql`SELECT town, n, want, pay, givers, posted_at, filled_at FROM town_orders`,
        town_gifts: yield* sql`SELECT town, n, player_id, given, counted, paid, late, at FROM town_gifts`,
        coins:
          yield* sql`SELECT player_id, 0 AS balance FROM coins WHERE player_id IN (SELECT player_id FROM play_state WHERE game = 'works')`,
        coin_entries:
          yield* sql`SELECT player_id, amount, reason, game, key, at, earned FROM coin_entries WHERE game = 'works' AND key LIKE 'works:town%'`,
      };
      return { yards, regions, tables };
    }),
  );
});
type Snapshot = Effect.Success<typeof snapshot>;
type Home = Snapshot["yards"][number];

const differences = { text: 0, check: 0, dueAt: 0, awards: 0, standing: 0, postcard: 0, gifts: 0, coins: 0 };
const totals = {
  yards: 0,
  accepted: 0,
  rejected: 0,
  routes: 0,
  outposts: 0,
  multipleLands: 0,
  noLand: 0,
  noBody: 0,
  clocked: 0,
  clockedFormat: 0,
  clockedAccepted: 0,
  compared: 0,
  slices: 0,
  unreadable: 0,
  errors: 0,
  differences,
};

interface Outcome {
  text: string;
  dueAt: number | null;
  standing: Left["standing"];
  postcard: string | null;
  awards: Set<string>;
  cards: { postcard: string; at: number }[];
}

function kept(out: Outcome, value: Left, at: number) {
  out.text = value.text;
  out.dueAt = value.dueAt;
  out.standing = value.standing ?? out.standing;
  for (const id of value.won) out.awards.add(id);
  if (value.postcard !== null) {
    out.postcard = value.postcard;
    if (value.postcard.includes('"gifts":')) out.cards.push({ postcard: value.postcard, at });
  }
}

function result(ask: SliceAsked): Outcome {
  return { text: ask.text, dueAt: null, standing: null, awards: new Set(), postcard: ask.postcard, cards: [] };
}

function worker(ask: SliceAsked) {
  const out = result(ask);
  for (;;) {
    // Every slice may arrive at a different worker. Give it a cold decoder and only the one body.
    const slice = slicer(() => played({ ...F.FACTORY, encode: yardEncoder(F.encode) }));
    const step = slice({ ...ask, text: out.text, postcard: out.postcard });
    totals.slices++;
    if (step.status === "unreadable") throw new Error();
    if (step.status === "rests") out.dueAt = null;
    if (step.status !== "kept") return out;
    kept(out, step, step.at);
    if (!step.further) return out;
    if (!step.changed) throw new Error();
  }
}

function serving(ask: SliceAsked, home: Home, given: Given) {
  const { text, postcard, player, guest, at, room, ms } = ask;
  const out = result(ask);
  const held = GAMES.works.read(text, postcard, home.bodies);
  if (held === null) throw new Error();
  if (rests(held, player, guest)) return out;
  const who = { playerId: player, guest };
  const ctx = ctxOf(who, at, 0, 0, given);
  // A local tend holds its decoded copy through every yield and settles once.
  const ran = held.run(ctx, () => false);
  if (!ran && held.unposted() === null) return out;
  for (let more = ran; more;) more = held.run(ctx, within(ms));
  const game = held.open(ctxOf(who, at, 0, room, given));
  kept(out, left(GAMES.works, held, game, game.text(), text, given, player, guest, at), at);
  return out;
}

// Replay every keep's gifts, including late payments. Roll back so both sides start at the same orders.
const finish = (player: PlayerId, lands: F.Lands, run: Effect.Effect<Outcome, never, WorldClaims | TownOrders>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const towns = yield* TownOrders;
    yield* sql`SAVEPOINT payments`;
    const out = yield* run;
    // Compare the saved yards. A live local copy also knows unsaved town orders until it goes cold.
    const y = F.decode(out.text, lands);
    if (!y) throw new Error();
    const awards = [...out.awards].toSorted();
    const { text, dueAt, standing, postcard } = out;
    const [{ before } = { before: 0 }] = yield* sql<{
      before: number;
    }>`SELECT coalesce(max(id), 0) AS before FROM coin_entries`;
    for (const card of out.cards) yield* towns.keep(player, card.postcard, card.at);
    const gifts = yield* sql`SELECT town, n, player_id, given, counted, paid, late FROM town_gifts
      WHERE (town, n) IN (SELECT town, n FROM town_gifts WHERE player_id = ${player})
      ORDER BY town, n, player_id`;
    const entries = yield* sql`SELECT player_id, key, amount FROM coin_entries WHERE id > ${before} ORDER BY key`;
    yield* sql`ROLLBACK TO payments`;
    yield* sql`RELEASE payments`;
    return { text, check: F.check(y), dueAt, standing, awards, postcard, gifts, coins: { till: y.till, entries } };
  });

function compare<T extends object>(counts: Record<keyof T, number>, a: T, b: T) {
  for (const key in a) if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) counts[key]++;
}

const inspect = (home: Home) =>
  Effect.gen(function* () {
    const { player, row, ids, bodies, at, given, room } = home;
    const { state: text, guest, postcard } = row;
    const id = homeAlone(text, ids);
    if (id === undefined) {
      const shape = Option.getOrUndefined(shapeOf(text));
      if (shape?.routes?.length) totals.routes++;
      if (shape?.outposts?.length) totals.outposts++;
      if (ids.length > 1) totals.multipleLands++;
      if (shape && ids.length === 0) totals.noLand++;
    }
    if (ids.some((key) => !bodies.has(key))) {
      totals.noBody++;
      throw new Error();
    }
    const lands = landsOf(text, bodies);
    const y = F.decode(text, lands);
    if (!y || ids.some((key) => !lands.has(key))) throw new Error();
    if (needsClocks(y)) totals.clockedFormat++;
    const clocked = [y, ...y.outposts].some(({ holders }) =>
      holders.den.subarray(0, holders.size).some((d) => d !== 0),
    );
    if (clocked) totals.clocked++;
    if (id === undefined) return;
    const body = bodies.get(id);
    if (body === undefined) throw new Error();
    totals.accepted++;
    if (clocked) totals.clockedAccepted++;

    const ask: SliceAsked = {
      id: 1,
      game: "works",
      player,
      guest,
      text,
      postcard,
      at,
      due: true,
      ms: CATCHUP_PACE.sliceMs,
      land: { id, body },
      awards: given.awards,
      room,
    };
    const a = yield* finish(
      player,
      lands,
      Effect.sync(() => worker(ask)),
    );
    const b = yield* finish(
      player,
      lands,
      Effect.gen(function* () {
        const world = yield* (yield* WorldClaims).towns(player);
        const told =
          world === null ? given : { ...given, world: { ...world, orders: yield* (yield* TownOrders).told(at) } };
        return serving(ask, home, told);
      }),
    );
    compare(differences, a, b);
    totals.compared++;
  });

// No connection to the source remains here. Even asking for open orders can post missing ones.
function replay({ yards, regions, tables }: Snapshot) {
  const world = joinRegions([firstRegion(JSON.stringify(first)), ...regions.map((r) => readRegion(r.file))]);
  const country = Layer.succeed(WorldRegions, {
    now: () => ({ world, regions: [] }),
    site: (id) => {
      const site = world.sites.find((s) => s.id === id);
      return site && { site, region: 0, place: 0 };
    },
    ground: () => {
      throw new Error();
    },
    add: () => Effect.die(new Error()),
  });
  const memory = SqliteClient.layer({ filename: ":memory:" });
  const setup = Layer.effectDiscard(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* playTables;
      yield* earned;
      yield* standings;
      yield* homes;
      yield* orders;
      for (const [table, rows] of Object.entries(tables)) {
        for (const row of rows) yield* sql`INSERT INTO ${sql(table)} ${sql.insert(row)}`;
      }
    }),
  ).pipe(Layer.provideMerge(memory));
  const services = Layer.merge(WorldClaims.layer, TownOrders.layer).pipe(
    Layer.provide(Layer.merge(country, Coins.layer)),
    Layer.provideMerge(setup),
  );
  return Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const home of yards) {
      const done = yield* Effect.exit(sql.withTransaction(inspect(home)));
      if (Exit.isFailure(done)) totals.unreadable++;
    }
  }).pipe(Effect.provide(services));
}

if (import.meta.main) {
  try {
    const filename = process.argv[2];
    if (!filename) throw new Error();
    const source = SqliteClient.layer({ filename, readonly: true, disableWAL: true });
    const data = await Effect.runPromise(
      snapshot.pipe(Effect.provide(Layer.merge(PlayStore.layer, Coins.layer).pipe(Layer.provideMerge(source)))),
    );
    totals.yards = data.yards.length;
    await Effect.runPromise(replay(data));
  } catch {
    totals.errors++;
  }
  totals.rejected = totals.yards - totals.accepted;
  console.log(JSON.stringify(totals));
  if (
    totals.errors ||
    totals.unreadable ||
    totals.accepted !== totals.compared ||
    Object.values(differences).some(Boolean)
  )
    process.exitCode = 1;
}
