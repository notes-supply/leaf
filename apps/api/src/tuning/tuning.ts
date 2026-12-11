import { ITEMS_DEFAULT, type ItemsData, type PlayerId, TALK_DEFAULT, type TalkData } from "@sequoia-leaf/core";
import { Cause, Clock, Context, Effect, Exit, Layer, Option, Schema, SchemaIssue } from "effect";
import { SqlClient, SqlError, SqlSchema } from "effect/sql";

import { DISCORD_DEFAULT, type DiscordData, DiscordSchema } from "../discord/tuned.ts";
import { ItemsSchema, keepsHeld } from "../items/data.ts";
import { TalkSchema } from "../talk/data.ts";
import { TRADE_DEFAULT, type TradeData, TradeSchema } from "../trade/data.ts";
import { THANKS_DEFAULT, type ThanksData, ThanksSchema } from "../world/thanks.ts";

/** A name's data as staff read it: its default, and the row that replaces it, if any. */
export interface Tuned {
  readonly name: string;
  readonly byDefault: unknown;
  readonly value: unknown;
  readonly rev: number;
  readonly at: number | null;
  readonly by: string | null;
}

export type NotTuned =
  { readonly why: "no_such_name" } | { readonly why: "invalid"; readonly field: string; readonly message: string };

const Row = Schema.Struct({
  name: Schema.String,
  value: Schema.NullOr(Schema.String),
  rev: Schema.Int,
  at: Schema.Int,
  by: Schema.String,
});
type Row = typeof Row.Type;

const formatter = SchemaIssue.makeFormatterStandardSchemaV1();

/** The first thing wrong with a body, as the field it is at and what was wrong. */
function firstIssue(cause: Cause.Cause<Schema.SchemaError>): { readonly field: string; readonly message: string } {
  const error = Cause.findErrorOption(cause);
  const issue = Option.isSome(error) ? formatter(error.value.issue).issues[0] : undefined;
  const path = issue?.path ?? [];
  const field = path.length === 0 ? "body" : path.map(String).join(".");
  return { field, message: issue?.message ?? "Expected the name's whole data" };
}

interface Name {
  readonly name: string;
  readonly shown: () => Tuned;
  /** The JSON a body is kept as, once it reads as the name's data and its guard lets it in. */
  readonly check: (body: unknown) => Effect.Effect<string, NotTuned>;
  /** Null, the default, once the guard lets it back in. */
  readonly reset: () => Effect.Effect<null, NotTuned>;
  /** Holds a row as the name's value: false when it no longer reads as one, and the default stands. */
  readonly kept: (row: Row) => boolean;
  /** The writes made to it: 0 for none. */
  readonly rev: () => number;
}

/** What may not change about a name's data whatever its Schema says, given what it is now: run in the write's transaction. */
type Guard<A> = (next: A, was: A) => Effect.Effect<void, { readonly field: string; readonly message: string }>;

/** One name: its Schema, its default, and what it is now, read from memory. */
function named<A, E>(
  name: string,
  schema: Schema.Codec<A, E>,
  byDefault: A,
  guard?: Guard<A>,
): { readonly name: Name; readonly now: () => A } {
  const decode = Schema.decodeUnknownExit(schema);
  const decodeJson = Schema.decodeUnknownExit(Schema.fromJsonString(schema));
  const encode = Schema.encodeSync(schema);
  const state: { now: A; row: Row | null } = { now: byDefault, row: null };
  const guarded = (next: A): Effect.Effect<void, NotTuned> =>
    guard === undefined ? Effect.void : Effect.mapError(guard(next, state.now), (no) => ({ why: "invalid", ...no }));
  return {
    now: () => state.now,
    name: {
      name,
      shown: () => ({
        name,
        byDefault: encode(byDefault),
        value: state.row === null || state.row.value === null ? null : encode(state.now),
        rev: state.row?.rev ?? 0,
        at: state.row?.at ?? null,
        by: state.row?.by ?? null,
      }),
      check: (body) => {
        const read = decode(body, { onExcessProperty: "error" });
        return Exit.isSuccess(read)
          ? Effect.as(guarded(read.value), JSON.stringify(encode(read.value)))
          : Effect.fail({ why: "invalid", ...firstIssue(read.cause) });
      },
      reset: () => Effect.as(guarded(byDefault), null),
      rev: () => state.row?.rev ?? 0,
      kept: (row) => {
        const read = row.value === null ? null : decodeJson(row.value);
        state.row = row;
        state.now = read !== null && Exit.isSuccess(read) ? read.value : byDefault;
        return read === null || Exit.isSuccess(read);
      },
    },
  };
}

/**
 * Runtime data: numbers and lists staff change without a deploy or a restart. Each name has a Schema
 * and a default in code; a row in `tuning` replaces the default whole. Read from memory, loaded as
 * Leaf starts and replaced on each write (Leaf is one process). A new name is a Schema, a default
 * and one line here.
 */
export class Tuning extends Context.Service<
  Tuning,
  {
    readonly talk: () => TalkData;
    readonly items: () => ItemsData;
    readonly discord: () => DiscordData;
    readonly trade: () => TradeData;
    readonly thanks: () => ThanksData;
    /** The writes made to a name's data: 0 for none, or no such name. */
    readonly rev: (name: string) => number;
    readonly all: () => readonly Tuned[];
    readonly put: (name: string, body: unknown, by: PlayerId) => Effect.Effect<Tuned, NotTuned>;
    readonly reset: (name: string, by: PlayerId) => Effect.Effect<Tuned, NotTuned>;
  }
>()("leaf/Tuning") {
  static readonly layer = Layer.effect(
    Tuning,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const talk = named("talk", TalkSchema, TALK_DEFAULT);
      const items = named("items", ItemsSchema, ITEMS_DEFAULT, keepsHeld(sql));
      const discord = named("discord", DiscordSchema, DISCORD_DEFAULT);
      const trade = named("trade", TradeSchema, TRADE_DEFAULT);
      const thanks = named("thanks", ThanksSchema, THANKS_DEFAULT);
      const names: readonly Name[] = [talk.name, items.name, discord.name, trade.name, thanks.name];
      const rows = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Row,
        execute: () => sql`SELECT name, value, rev, at, by FROM tuning`,
      });
      const written = SqlSchema.findOne({
        Request: Schema.Struct({
          name: Schema.String,
          value: Schema.NullOr(Schema.String),
          at: Schema.Int,
          by: Schema.String,
        }),
        Result: Row,
        execute: ({ name, value, at, by }) => sql`
          INSERT INTO tuning (name, value, rev, at, by) VALUES (${name}, ${value}, 1, ${at}, ${by})
          ON CONFLICT (name) DO UPDATE SET value = excluded.value, rev = tuning.rev + 1, at = excluded.at, by = excluded.by
          RETURNING name, value, rev, at, by
        `,
      });
      for (const row of yield* Effect.orDie(rows(undefined))) {
        // A row this code does not read (a name gone, or a Schema changed since it was written) leaves the default.
        const name = names.find((n) => n.name === row.name);
        if (name === undefined || !name.kept(row))
          yield* Effect.logWarning("tuning_unread").pipe(Effect.annotateLogs({ name: row.name, rev: row.rev }));
      }
      // The check, the write and the value in memory are one step: a write that reads the database (a guard) sees
      // nothing land between, and whatever writes next in a transaction of its own reads the new value.
      const write = (name: string, value: (n: Name) => Effect.Effect<string | null, NotTuned>, by: PlayerId) =>
        Effect.gen(function* () {
          const n = names.find((each) => each.name === name);
          if (n === undefined) return yield* Effect.fail<NotTuned>({ why: "no_such_name" });
          const at = yield* Clock.currentTimeMillis;
          const row = yield* sql.withTransaction(
            Effect.gen(function* () {
              const kept = yield* Effect.orDie(written({ name, value: yield* value(n), at, by }));
              n.kept(kept);
              return kept;
            }),
          );
          yield* Effect.logInfo("tuning_written").pipe(Effect.annotateLogs({ name, rev: row.rev, by }));
          return n.shown();
        }).pipe(Effect.catchIf(SqlError.isSqlError, Effect.die));
      return Tuning.of({
        talk: talk.now,
        items: items.now,
        discord: discord.now,
        trade: trade.now,
        thanks: thanks.now,
        rev: (name) => names.find((n) => n.name === name)?.rev() ?? 0,
        all: () => names.map((n) => n.shown()),
        put: (name, body, by) => write(name, (n) => n.check(body), by),
        reset: (name, by) => write(name, (n) => n.reset(), by),
      });
    }),
  );
}
