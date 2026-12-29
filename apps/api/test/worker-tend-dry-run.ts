// bun worker-tend-dry-run.js --snapshot <db> > <private file>
// bun worker-tend-dry-run.js --replay <private file> [--hour]
// Snapshot output contains private saves. Only replay prints counts and masked diagnostics. A home
// stops at its first differing save. Rejection reasons can overlap. Default away time is ten minutes.
import { pipeline } from "node:stream/promises";
import { isatty } from "node:tty";

import { SqliteClient } from "@effect/sql-sqlite-bun";
import { NO_POSTCARDS, type PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { keptPieces } from "@sequoia-leaf/factory/cells.ts";
import { needsClocks } from "@sequoia-leaf/factory/named.ts";
import first from "@sequoia-leaf/world/data/world.json" with { type: "json" };
import { firstRegion, joinRegions, readRegion } from "@sequoia-leaf/world/regions";
import { Effect, Exit, Layer, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";

import playTables from "../migrations/0017_play.ts";
import earned from "../migrations/0018_earned.ts";
import standings from "../migrations/0019_standings.ts";
import homes from "../migrations/0059_world_homes.ts";
import worldOutposts from "../migrations/0073_world_outposts.ts";
import { Events } from "../src/events/store.ts";
import { CATCHUP_PACE, yardScope } from "../src/play/catching.ts";
import { Coins } from "../src/play/coins.ts";
import { yardEncoder } from "../src/play/copy.ts";
import { type Bodies, ctxOf, GAMES, type Given, played } from "../src/play/games.ts";
import { PlayStore } from "../src/play/store.ts";
import { type Left, left, rests, type SliceAsked, type Sliced, slicer, within } from "../src/play/tending.ts";
import { PlayerUuid } from "../src/wire.ts";
import { WorldClaims } from "../src/world/claims.ts";
import { landsOf } from "../src/world/land.ts";
import { WorldRegions } from "../src/world/regions.ts";
const Works = Schema.Literal("works");
const Header = Schema.Struct({
  format: Schema.Literal("worker-tend-v1"),
  regions: Schema.Array(Schema.Struct({ file: Schema.String })),
  tables: Schema.Struct({
    world_outposts: Schema.optionalKey(
      Schema.Array(Schema.Struct({ site: Schema.Int, player_id: PlayerUuid, taken_at: Schema.Int })),
    ),
    world_homes: Schema.Array(Schema.Struct({ site: Schema.Int, player_id: PlayerUuid, moved_at: Schema.Int })),
    play_state: Schema.NonEmptyArray(
      Schema.Struct({
        player_id: PlayerUuid,
        game: Works,
        rev: Schema.Int,
        state: Schema.Literal(""),
        updated_at: Schema.Int,
      }),
    ),
    standings: Schema.Array(
      Schema.Struct({
        player_id: PlayerUuid,
        game: Works,
        score: Schema.Int,
        also: Schema.String,
        guest: Schema.Int,
        updated_at: Schema.Int,
      }),
    ),
  }),
});
const Target = Schema.Struct({ at: Schema.Natural, awards: Schema.Array(Schema.String), room: Schema.Natural });
const Home = Schema.Struct({
  player: PlayerUuid,
  state: Schema.String,
  guest: Schema.Boolean,
  postcard: Schema.NullOr(Schema.String),
  bodies: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
  ten: Target,
  hour: Target,
});
type Home = typeof Home.Type;

// Inspect the saved moment without running the yard. The target starts LEAD ticks behind Leaf.
const shapeOf = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      at: Schema.optionalKey(Schema.Int),
      outposts: Schema.optionalKey(Schema.Array(Schema.Unknown)),
      routes: Schema.optionalKey(Schema.Array(Schema.Unknown)),
    }),
  ),
);
const startAt = (text: string) => Math.max(0, Option.getOrUndefined(shapeOf(text))?.at ?? 0) + F.LEAD * F.TICK_MS;
const TEN = 600_000;
const HOUR = 3_600_000;

const snapshot = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const store = yield* PlayStore;
  const coins = yield* Coins;
  const target = (player: PlayerId, at: number) =>
    Effect.gen(function* () {
      const { awards } = yield* store.given(player, false, at);
      return { at, awards, room: yield* coins.room(player, at) };
    });
  return yield* sql.withTransaction(
    Effect.gen(function* () {
      const regions = yield* sql`SELECT file FROM world_regions ORDER BY region`;
      const tables = {
        world_outposts: yield* sql`SELECT site, player_id, taken_at FROM world_outposts`,
        world_homes: yield* sql`SELECT site, player_id, moved_at FROM world_homes`,
        play_state:
          yield* sql`SELECT player_id, game, rev, '' AS state, updated_at FROM play_state WHERE game = 'works' ORDER BY player_id`,
        standings:
          yield* sql`SELECT player_id, game, score, also, guest, updated_at FROM standings WHERE game = 'works'`,
      };
      const header = Schema.decodeUnknownSync(Header)({ format: "worker-tend-v1", regions, tables });
      const yards = yield* Effect.forEach(header.tables.play_state, ({ player_id: player }) =>
        Effect.gen(function* () {
          const { state, guest, postcard } = Option.getOrThrow(yield* store.read(player, "works"));
          const bodies = yield* store.lands(GAMES.works.needs(state));
          const start = startAt(state);
          return {
            player,
            state,
            guest,
            postcard,
            bodies: Array.from(bodies),
            ten: yield* target(player, start + TEN),
            hour: yield* target(player, start + HOUR),
          } satisfies Home;
        }),
      );
      return { header, yards };
    }),
  );
});

// One JSON array, one record per line. Emit nothing until the transaction and the connection close.
function* linesOf({ header, yards }: Effect.Success<typeof snapshot>) {
  yield "[\n" + JSON.stringify(header);
  for (const home of yards) yield ",\n" + JSON.stringify(home);
  yield "\n]\n";
}

function readSnapshot(filename: string) {
  const source = SqliteClient.layer({ filename, readonly: true, disableWAL: true });
  return Effect.runPromise(
    snapshot.pipe(
      Effect.provide(
        Layer.merge(PlayStore.layer, Coins.layer).pipe(Layer.provide(Events.layer), Layer.provideMerge(source)),
      ),
    ),
  );
}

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
  differences: { text: 0, check: 0, dueAt: 0, awards: 0, standing: 0, postcard: 0, coins: 0 },
  diagnostics: new Array<ReturnType<typeof diagnostic>>(),
});
type Totals = ReturnType<typeof counts>;

interface Outcome {
  text: string;
  dueAt: number | null;
  standing: Left["standing"];
  postcard: string | null;
  awards: Set<string>;
}

function kept(out: Outcome, value: Left) {
  out.text = value.text;
  out.dueAt = value.dueAt;
  out.standing = value.standing ?? out.standing;
  for (const id of value.won) out.awards.add(id);
  if (value.postcard !== null) {
    out.postcard = value.postcard;
  }
}

function result(ask: SliceAsked): Outcome {
  return { text: ask.text, dueAt: null, standing: null, awards: new Set(), postcard: ask.postcard };
}

// A fresh worker may take any slice. Only the save, land records and explicit world context travel with it.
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
    // Drop the temporary decoder and its typed arrays even during a long synchronous run.
    if (slices % 8 === 0) Bun.gc(true);
    const previous = slices > 1 ? worker.text : null;
    const step = turn({ ...ask, text: worker.text, postcard: worker.postcard });
    if (step.status === "unreadable") throw new Error();
    if (step.status === "rests") worker.dueAt = null;
    if (step.status === "kept") kept(worker, step);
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
      kept(local, left(works, held, game, game.text(), { text }, given, player, guest, at));
    }
    return { worker, local, slices, previous };
  }
}

const finish = (lands: F.Lands, out: Outcome) => {
  const y = F.decode(out.text, lands);
  if (!y) throw new Error();
  const awards = [...out.awards].toSorted();
  const { text, dueAt, standing, postcard } = out;
  return {
    yard: y,
    saved: {
      text,
      check: F.check(y),
      dueAt,
      standing,
      awards,
      postcard,
      coins: y.till,
    },
  };
};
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
type Finished = ReturnType<typeof finish>;
function diagnostic(
  lands: F.Lands,
  start: string,
  clocked: boolean,
  a: Finished,
  b: Finished,
  previous: string | null,
) {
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
  const reread = previous === null ? null : F.decode(previous, lands);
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

const inspect = (home: Home, hour: boolean, totals: Totals, turn: Turn) =>
  Effect.gen(function* () {
    const { player, state: text, guest, postcard } = home;
    const { at, awards, room } = hour ? home.hour : home.ten;
    const given = { awards, postcards: NO_POSTCARDS };
    const ids = GAMES.works.needs(text);
    const bodies = new Map(home.bodies);
    const accepted = yardScope(text, ids);
    if (!accepted) {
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
    if (!accepted) return;
    const records = ids.map((id) => {
      const body = bodies.get(id);
      if (body === undefined) throw new Error();
      return { id, body };
    });
    const world = yield* (yield* WorldClaims).towns(player);
    const trading = accepted === "town";
    const told = world === null ? given : { ...given, world };
    const sent = trading
      ? world
      : ids.length > 1 && world?.between
        ? {
            names: [],
            ways: [],
            between: world.between,
          }
        : undefined;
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
      lands: records,
      ...(sent !== undefined && { world: sent }),
      awards: given.awards,
      room,
    };
    const { worker, local, slices, previous } = sideBySide(ask, bodies, told, turn);
    totals.slices += slices;
    const b = finish(lands, local);
    const a = finish(lands, worker);
    if (compare(totals.differences, a.saved, b.saved))
      totals.diagnostics.push(diagnostic(lands, text, clocked, a, b, previous));
    totals.compared++;
  });

function replay(
  { regions, tables }: typeof Header.Type,
  next: Effect.Effect<Home>,
  hour: boolean,
  totals: Totals,
  turn: Turn,
) {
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
      // Outposts held, read as each yard is told its roads between gates (`WorldClaims.towns`): none on a lone home.
      yield* worldOutposts;
      for (const [table, rows] of Object.entries(tables)) {
        for (const row of rows) yield* sql`INSERT INTO ${sql(table)} ${sql.insert(row)}`;
      }
    }),
  ).pipe(Layer.provideMerge(memory));
  const services = WorldClaims.layer.pipe(Layer.provide(country), Layer.provideMerge(setup));
  return Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const inspectNext = Effect.flatMap(next, (home) =>
      Effect.exit(sql.withTransaction(inspect(home, hour, totals, turn))),
    );
    for (let i = 0; i < totals.yards; i++) {
      if (Exit.isFailure(yield* inspectNext)) totals.unreadable++;
      Bun.gc(true);
    }
  }).pipe(Effect.provide(services));
}

// Pull from the file only as each yard is requested. Bound read-ahead even when one yard
// runs for a long time. A record can span many chunks, including inside a UTF-8 character.
async function* snapshotLines(filename: string) {
  const chunks = Bun.file(filename)
    .stream()
    .pipeThrough(new TextDecoderStream("utf-8", { fatal: true }));
  let rest = "";
  for await (const chunk of chunks) {
    let start = 0;
    for (let end = chunk.indexOf("\n"); end !== -1; end = chunk.indexOf("\n", start)) {
      yield rest + chunk.slice(start, end);
      rest = "";
      start = end + 1;
    }
    rest += chunk.slice(start);
  }
  if (rest) yield rest;
}

// Read exactly the framing written by linesOf. Truncation, duplicates, trailing records
// and a missing target all fail the gate.
async function offline(filename: string, hour: boolean, totals: Totals, turn: Turn) {
  const rows = snapshotLines(filename);
  try {
    const line = async () => {
      const row = await rows.next();
      if (row.done) throw new Error();
      return row.value;
    };
    const entry = async (comma: boolean) => {
      const row = await line();
      if (row.endsWith(",") !== comma) throw new Error();
      return comma ? row.slice(0, -1) : row;
    };
    if ((await line()) !== "[") throw new Error();
    const header = Schema.decodeUnknownSync(Schema.fromJsonString(Header))(await entry(true));
    totals.yards = header.tables.play_state.length;
    const remaining = new Set(header.tables.play_state.map((p) => p.player_id));
    if (remaining.size !== totals.yards) throw new Error();
    const read = Schema.decodeUnknownSync(Schema.fromJsonString(Home));
    const next = Effect.promise(async () => {
      const home = read(await entry(remaining.size > 1));
      const start = startAt(home.state);
      if (!remaining.delete(home.player) || home.ten.at !== start + TEN || home.hour.at !== start + HOUR)
        throw new Error();
      return home;
    });
    await Effect.runPromise(replay(header, next, hour, totals, turn));
    if (remaining.size || (await line()) !== "]" || !(await rows.next()).done) throw new Error();
  } finally {
    await rows.return();
  }
}

const failed = (totals: Totals) =>
  totals.errors ||
  totals.unreadable ||
  totals.accepted !== totals.compared ||
  Object.values(totals.differences).some(Boolean);

export async function workerHour(filename: string, part = 0, of = 1) {
  const totals = counts();
  try {
    const { header, yards: all } = await readSnapshot(filename);
    // Each reader has the same frozen roster, with equal lengths in player
    // order. Spread the expensive estates across readers, one turn per yard.
    const yards = all.toSorted((a, b) => b.state.length - a.state.length).filter((_, i) => i % of === part);
    totals.yards = yards.length;
    const next = Effect.sync(() => {
      const home = yards.shift();
      if (!home) throw new Error("Missing yard in the snapshot");
      return home;
    });
    await Effect.runPromise(replay(header, next, true, totals, cold));
  } catch {
    totals.errors++;
  }
  const { yards, accepted, compared, slices, unreadable, errors, differences } = totals;
  return {
    code: failed(totals) ? 1 : 0,
    report: { yards, accepted, compared, slices, unreadable, errors, ...differences },
  };
}

export async function dryRun(args: readonly string[], turn: Turn = cold) {
  const totals = counts();
  try {
    const [mode, filename, flag] = args;
    if (mode !== "--replay" || !filename || args.length > 3 || (flag !== undefined && flag !== "--hour"))
      throw new Error();
    await offline(filename, flag === "--hour", totals, turn);
  } catch {
    totals.errors++;
  }
  totals.rejected = totals.yards - totals.accepted;
  const { diagnostics, ...numbers } = totals;
  return { code: failed(totals) ? 1 : 0, report: diagnostics.length ? { ...numbers, diagnostics } : numbers };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args[0] === "--snapshot") {
    try {
      if (args.length !== 2 || !args[1] || isatty(1)) throw new Error();
      await pipeline(linesOf(await readSnapshot(args[1])), process.stdout);
    } catch {
      console.error(JSON.stringify({ errors: 1 }));
      process.exitCode = 1;
    }
  } else {
    const { code, report } = await dryRun(args);
    console.log(JSON.stringify(report));
    process.exitCode = code;
  }
}
