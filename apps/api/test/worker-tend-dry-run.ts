// bun apps/api/test/worker-tend-dry-run.ts <db> [--hour]
// Ten minutes per home by default. Close the read-only source before simulation. Rejection reasons
// can overlap. A differing home stops at its first differing save. Only fixed field names, the
// stored version, an installed clock flag and a rounded size may accompany the counts.
import { SqliteClient } from "@effect/sql-sqlite-bun";
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { keptPieces } from "@sequoia-leaf/factory/cells.ts";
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
import { type Bodies, ctxOf, GAMES, type Given, played } from "../src/play/games.ts";
import { PlayStore } from "../src/play/store.ts";
import { type Left, left, rests, type SliceAsked, type Sliced, slicer, within } from "../src/play/tending.ts";
import { PlayerUuid } from "../src/wire.ts";
import { WorldClaims } from "../src/world/claims.ts";
import { landsOf } from "../src/world/land.ts";
import { TownOrders } from "../src/world/orders.ts";
import { WorldRegions } from "../src/world/regions.ts";

// Inspect the saved moment without decoding the yard under the source transaction. The target is
// measured from the point from which a tend runs (LEAD ticks behind Leaf), subject to the usual away cap.
const shapeOf = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      at: Schema.optionalKey(Schema.Int),
      outposts: Schema.optionalKey(Schema.Array(Schema.Unknown)),
      routes: Schema.optionalKey(Schema.Array(Schema.Unknown)),
    }),
  ),
);

const snapshot = (away: number) =>
  Effect.gen(function* () {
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
            const at = Math.max(0, shape?.at ?? 0) + F.LEAD * F.TICK_MS + away;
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
type Snapshot = Effect.Success<ReturnType<typeof snapshot>>;
type Home = Snapshot["yards"][number];

const counts = () => ({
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
  differences: { text: 0, check: 0, dueAt: 0, awards: 0, standing: 0, postcard: 0, gifts: 0, coins: 0 },
  diagnostics: new Array<ReturnType<typeof diagnostic>>(),
});
type Totals = ReturnType<typeof counts>;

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

// A fresh worker may take any slice. No town context or record cache crosses the cut.
const cold = (ask: SliceAsked) => slicer(() => played({ ...F.FACTORY, encode: yardEncoder(F.encode) }))(ask);
type Turn = (ask: SliceAsked) => Sliced;

function sideBySide(ask: SliceAsked, bodies: Bodies, given: Given, turn: Turn) {
  const { text, postcard, player, guest, room, ms } = ask;
  const worker = result(ask);
  const local = result(ask);
  // Observe the serving copy without opening, settling or reloading it at a worker cut.
  const live: { yard?: F.Yard } = {};
  const works = played({
    ...F.FACTORY,
    encode: yardEncoder(F.encode),
    decode: (save, records) => {
      const y = F.FACTORY.decode(save, records);
      if (y) live.yard = y;
      return y;
    },
  });
  const held = works.read(text, postcard, bodies);
  if (!held || !live.yard) throw new Error();
  const who = { playerId: player, guest };
  const still = rests(held, player, guest);
  let ran = false;
  for (let slices = 1; ; slices++) {
    const previous = slices > 1 ? worker.text : null;
    const step = turn({ ...ask, text: worker.text, postcard: worker.postcard });
    if (step.status === "unreadable") throw new Error();
    if (step.status === "rests") worker.dueAt = null;
    if (step.status === "kept") kept(worker, step, step.at);
    const further = step.status === "kept" && step.further;
    const at = further ? step.at : ask.at;
    const ctx = ctxOf(who, at, 0, 0, given);
    if (!still && held.run(ctx, () => false)) {
      ran = true;
      for (let more = true; more;) more = held.run(ctx, within(ms));
    }
    if (further) {
      if (!step.changed) throw new Error();
      if (F.encode(live.yard) === worker.text) continue;
    }
    // Settle both sides at the same moment, including when a partial save already differs.
    if (ran || held.unposted() !== null) {
      const game = held.open(ctxOf(who, at, 0, room, given));
      kept(local, left(works, held, game, game.text(), text, given, player, guest, at), at);
    }
    return { worker, local, slices, previous };
  }
}

const finish = (player: PlayerId, lands: F.Lands, out: Outcome) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const towns = yield* TownOrders;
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
    return {
      yard: y,
      saved: { text, check: F.check(y), dueAt, standing, awards, postcard, gifts, coins: { till: y.till, entries } },
    };
  });

// Never derive a label from the input. In particular, never enumerate player-provided JSON keys.
const fields = [
  "v",
  "land",
  "seed",
  "tick",
  "charge",
  "at",
  "till",
  "bank",
  "told",
  "away",
  "seen",
  "plots",
  "felled",
  "clearing",
  "cleared",
  "begun",
  "launches",
  "done",
  "hand",
  "queue",
  "line",
  "got",
  "board",
  "serial",
  "handed",
  "swapAt",
  "boardBack",
  "depot",
  "sold",
  "paid",
  "cells",
  "blueprints",
  "names",
  "history",
  "stamp",
  "outposts",
  "routesMade",
  "routes",
  "towns",
  "gifts",
];
const arrays = [
  "tile",
  "out",
  "also",
  "more",
  "making",
  "last",
  "work",
  "mix",
  "idle",
  "open",
  "fuel",
  "kinds",
  "count",
  "stock",
  "num",
  "den",
  "carry",
] as const;
const lines = ["item", "prog", "via", "turn"] as const;
const tunnels = ["under", "along"] as const;
function transport(a: F.Yard, b: F.Yard) {
  const changed: string[] = lines.filter((key) => a[key].some((v, i) => v !== b[key][i]));
  for (const key of tunnels) {
    const row = a.tunnels[key].subarray(0, a.tunnels.size * F.SPAN_MOST);
    if (a.tunnels.size !== b.tunnels.size || row.some((v, i) => v !== b.tunnels[key][i]))
      changed.push(`tunnels.${key}`);
  }
  return changed;
}

const record = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)));
type Finished = Effect.Success<ReturnType<typeof finish>>;
function diagnostic(start: string, clocked: boolean, a: Finished, b: Finished, previous: string | null) {
  const version = Schema.decodeUnknownSync(Schema.Int)(record(start).v);
  const pieces = Math.round(keptPieces(a.yard).length / 100) * 100;
  const x = record(a.saved.text);
  const y = record(b.saved.text);
  const keys = fields.filter((key) => JSON.stringify(x[key]) !== JSON.stringify(y[key]));
  const holders = arrays.filter((key) => {
    const xh = a.yard.holders;
    const yh = b.yard.holders;
    const n = xh.size * (key === "stock" ? F.ITEM_COUNT : 1);
    return xh.size !== yh.size || xh[key].subarray(0, n).some((v, i) => v !== yh[key][i]);
  });
  // Only a matching cut can tell us whether the discrepancy was visible before the next tick.
  const reread = previous === null ? null : F.decode(previous, a.yard.land);
  return {
    clocked: Number(clocked),
    version,
    pieces,
    keys,
    holders,
    ...(keys.includes("cells") && { transport: transport(a.yard, b.yard) }),
    ...(previous !== null && { reloadChanged: Number(!reread || F.encode(reread) !== previous) }),
  };
}

function compare<T extends object>(differences: Record<keyof T, number>, a: T, b: T) {
  let differs = false;
  for (const key in a) {
    if (JSON.stringify(a[key]) === JSON.stringify(b[key])) continue;
    differences[key]++;
    differs = true;
  }
  return differs;
}

const inspect = (home: Home, totals: Totals, turn: Turn) =>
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
    // Telling a yard about towns can post missing orders. Roll those and every payment back
    // before assessing the worker's gifts, then leave the same snapshot for the next home.
    const sql = yield* SqlClient.SqlClient;
    yield* sql`SAVEPOINT home`;
    const world = yield* (yield* WorldClaims).towns(player);
    const told =
      world === null ? given : { ...given, world: { ...world, orders: yield* (yield* TownOrders).told(at) } };
    const { worker, local, slices, previous } = sideBySide(ask, bodies, told, turn);
    totals.slices += slices;
    const b = yield* finish(player, lands, local);
    yield* sql`ROLLBACK TO home`;
    const a = yield* finish(player, lands, worker);
    yield* sql`ROLLBACK TO home`;
    yield* sql`RELEASE home`;
    if (compare(totals.differences, a.saved, b.saved))
      totals.diagnostics.push(diagnostic(text, clocked, a, b, previous));
    totals.compared++;
  });

// No connection to the source remains here. Even asking for open orders can post missing ones.
function replay({ yards, regions, tables }: Snapshot, totals: Totals, turn: Turn) {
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
      const done = yield* Effect.exit(sql.withTransaction(inspect(home, totals, turn)));
      if (Exit.isFailure(done)) totals.unreadable++;
    }
  }).pipe(Effect.provide(services));
}

export async function dryRun(args: readonly string[], turn: Turn = cold) {
  const totals = counts();
  try {
    const [filename, flag] = args;
    if (!filename || args.length > 2 || (flag !== undefined && flag !== "--hour")) throw new Error();
    const away = (flag === "--hour" ? 60 : 10) * 60_000;
    const source = SqliteClient.layer({ filename, readonly: true, disableWAL: true });
    const data = await Effect.runPromise(
      snapshot(away).pipe(Effect.provide(Layer.merge(PlayStore.layer, Coins.layer).pipe(Layer.provideMerge(source)))),
    );
    totals.yards = data.yards.length;
    await Effect.runPromise(replay(data, totals, turn));
  } catch {
    totals.errors++;
  }
  totals.rejected = totals.yards - totals.accepted;
  const { diagnostics, ...numbers } = totals;
  const failed =
    totals.errors ||
    totals.unreadable ||
    totals.accepted !== totals.compared ||
    Object.values(totals.differences).some(Boolean);
  return { code: failed ? 1 : 0, report: diagnostics.length ? { ...numbers, diagnostics } : numbers };
}

if (import.meta.main) {
  const { code, report } = await dryRun(process.argv.slice(2));
  console.log(JSON.stringify(report));
  process.exitCode = code;
}
