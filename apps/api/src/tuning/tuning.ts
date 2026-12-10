import { type PlayerId, TALK_DEFAULT, type TalkData } from "@sequoia-leaf/core";
import { Cause, Clock, Context, Effect, Exit, Layer, Option, Schema, SchemaIssue } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { TalkSchema } from "../talk/data.ts";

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
  readonly check: (body: unknown) => Exit.Exit<string, NotTuned>;
  /** Holds a row as the name's value: false when it no longer reads as one, and the default stands. */
  readonly kept: (row: Row) => boolean;
}

/** One name: its Schema, its default, and what it is now, read from memory. */
function named<A>(name: string, schema: Schema.Codec<A>, byDefault: A): { readonly name: Name; readonly now: () => A } {
  const decode = Schema.decodeUnknownExit(schema);
  const decodeJson = Schema.decodeUnknownExit(Schema.fromJsonString(schema));
  const encode = Schema.encodeSync(schema);
  const state: { now: A; row: Row | null } = { now: byDefault, row: null };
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
          ? Exit.succeed(JSON.stringify(encode(read.value)))
          : Exit.fail({ why: "invalid", ...firstIssue(read.cause) });
      },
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
      const names: readonly Name[] = [talk.name];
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
      const write = (name: string, value: (n: Name) => Exit.Exit<string | null, NotTuned>, by: PlayerId) =>
        Effect.gen(function* () {
          const n = names.find((each) => each.name === name);
          if (n === undefined) return yield* Effect.fail<NotTuned>({ why: "no_such_name" });
          const json = yield* value(n);
          const row = yield* Effect.orDie(written({ name, value: json, at: yield* Clock.currentTimeMillis, by }));
          n.kept(row);
          yield* Effect.logInfo("tuning_written").pipe(Effect.annotateLogs({ name, rev: row.rev, by }));
          return n.shown();
        });
      return Tuning.of({
        talk: talk.now,
        all: () => names.map((n) => n.shown()),
        put: (name, body, by) => write(name, (n) => n.check(body), by),
        reset: (name, by) => write(name, () => Exit.succeed(null), by),
      });
    }),
  );
}
