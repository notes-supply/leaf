import {
  type Account,
  draftEntry,
  EARN_SOURCES,
  type EarnSource,
  ENTRY_KINDS,
  type EntryDraft,
  type LedgerEntry,
  type PlayerId,
  type Posting,
  sameDraft,
  SPEND_SINKS,
} from "@sequoia-leaf/core";
import { Context, Effect, Layer, Option, Predicate, Schema } from "effect";
import { SqlClient, type SqlError, SqlSchema } from "effect/sql";

import { PlayerUuid } from "../wire.ts";

export type PostRejection = "insufficient_leaf" | "idempotency_conflict" | "already_reversed";

export type PostResult =
  | { readonly status: "posted"; readonly entry: LedgerEntry }
  | { readonly status: "duplicate"; readonly entry: LedgerEntry }
  | { readonly status: "rejected"; readonly reason: PostRejection };

export interface Earn {
  readonly entry: LedgerEntry;
  readonly reversed: boolean;
}

const Entry = Schema.Struct({
  id: Schema.Int,
  playerId: PlayerUuid,
  kind: Schema.Literals(ENTRY_KINDS),
  balanceDelta: Schema.Int,
  xpDelta: Schema.Int,
  origin: Schema.Literals([...EARN_SOURCES, ...SPEND_SINKS]),
  idempotencyKey: Schema.String,
  reversesId: Schema.NullOr(Schema.Int),
  actor: Schema.NullOr(Schema.String),
  memo: Schema.NullOr(Schema.String),
  createdAt: Schema.Int,
});

const ENTRY_COLUMNS = `id, player_id AS playerId, kind, balance_delta AS balanceDelta, xp_delta AS xpDelta, origin,
  idempotency_key AS idempotencyKey, reverses_id AS reversesId, actor, memo, created_at AS createdAt`;

const Totals = Schema.Struct({ balance: Schema.Int, xp: Schema.Int });

function refusal(error: SqlError.SqlError): "insufficient_leaf" | "unique" | undefined {
  const { reason } = error;
  if (Predicate.isTagged(reason, "UniqueViolation")) {
    return "unique";
  }
  const message = Predicate.hasProperty(reason.cause, "message") ? String(reason.cause.message) : "";
  return Predicate.isTagged(reason, "ConstraintError") && message.includes("insufficient_leaf")
    ? "insufficient_leaf"
    : undefined;
}

export class Ledger extends Context.Service<
  Ledger,
  {
    readonly insert: (draft: EntryDraft, now: number) => Effect.Effect<LedgerEntry>;
    readonly post: (posting: Posting, now: number) => Effect.Effect<PostResult>;
    readonly account: (playerId: PlayerId) => Effect.Effect<Account>;
    readonly earns: (playerId: PlayerId, source: EarnSource) => Effect.Effect<readonly Earn[]>;
    readonly recordedKeys: (keys: readonly string[]) => Effect.Effect<ReadonlySet<string>>;
    readonly isRecorded: (idempotencyKey: string) => Effect.Effect<boolean>;
    readonly entry: (idempotencyKey: string) => Effect.Effect<Option.Option<LedgerEntry>>;
  }
>()("leaf/Ledger") {
  static readonly layer = Layer.effect(
    Ledger,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const decodeEntry = Schema.decodeUnknownEffect(Entry);
      const byKey = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Entry,
        execute: (key) => sql`SELECT ${sql.literal(ENTRY_COLUMNS)} FROM ledger_entries WHERE idempotency_key = ${key}`,
      });
      const recordedKeys = SqlSchema.findAll({
        Request: Schema.Array(Schema.String),
        Result: Schema.Struct({ key: Schema.String }),
        execute: (keys) => sql`
          SELECT idempotency_key AS key FROM ledger_entries
          WHERE idempotency_key IN (SELECT value FROM json_each(${JSON.stringify(keys)}))
        `,
      });
      const totals = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Totals,
        execute: (playerId) => sql`SELECT balance, xp FROM accounts WHERE player_id = ${playerId}`,
      });
      const earnRows = SqlSchema.findAll({
        Request: Schema.Struct({ playerId: Schema.String, source: Schema.String }),
        Result: Schema.Struct({ ...Entry.fields, reversed: Schema.Literals([0, 1]) }),
        execute: ({ playerId, source }) => sql`
          SELECT ${sql.literal(ENTRY_COLUMNS)},
                 EXISTS (SELECT 1 FROM ledger_entries AS reversal WHERE reversal.reverses_id = earn.id) AS reversed
          FROM ledger_entries AS earn
          WHERE player_id = ${playerId} AND kind = 'earn' AND origin = ${source}
          ORDER BY id
        `,
      });

      const insert = (draft: EntryDraft, now: number) =>
        sql`INSERT INTO ledger_entries ${sql.insert({ ...draft, createdAt: now })} RETURNING ${sql.literal(ENTRY_COLUMNS)}`.pipe(
          Effect.flatMap(([row]) => decodeEntry(row)),
        );

      const post = Effect.fn("Ledger.post")(function* (posting: Posting, now: number) {
        const draft = draftEntry(posting);
        return yield* insert(draft, now).pipe(
          Effect.map((entry): PostResult => ({ status: "posted", entry })),
          Effect.catchTag("SqlError", (error) => {
            const why = refusal(error);
            if (why === undefined) {
              return Effect.fail(error);
            }
            if (why === "insufficient_leaf") {
              return Effect.succeed<PostResult>({ status: "rejected", reason: why });
            }
            return byKey(draft.idempotencyKey).pipe(
              Effect.map(
                Option.match({
                  onNone: (): PostResult => ({ status: "rejected", reason: "already_reversed" }),
                  onSome: (existing): PostResult =>
                    sameDraft(existing, draft)
                      ? { status: "duplicate", entry: existing }
                      : { status: "rejected", reason: "idempotency_conflict" },
                }),
              ),
            );
          }),
          Effect.orDie,
        );
      });

      return Ledger.of({
        insert: (draft, now) => insert(draft, now).pipe(Effect.orDie),
        post,
        account: (playerId) =>
          totals(playerId).pipe(
            Effect.map((row) => ({ playerId, ...Option.getOrElse(row, () => ({ balance: 0, xp: 0 })) })),
            Effect.orDie,
          ),
        earns: (playerId, source) =>
          earnRows({ playerId, source }).pipe(
            Effect.map((rows) => rows.map(({ reversed, ...entry }) => ({ entry, reversed: reversed === 1 }))),
            Effect.orDie,
          ),
        recordedKeys: (keys) =>
          recordedKeys(keys).pipe(
            Effect.map((rows) => new Set(rows.map((row) => row.key))),
            Effect.orDie,
          ),
        isRecorded: (idempotencyKey) => byKey(idempotencyKey).pipe(Effect.map(Option.isSome), Effect.orDie),
        entry: (idempotencyKey) => byKey(idempotencyKey).pipe(Effect.orDie),
      });
    }),
  );
}
