import { createHash } from "node:crypto";

import { DAY_MS, type PlayerId } from "@sequoia-leaf/core";
import { Context, Duration, Effect, Layer, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient, SqlSchema } from "effect/sql";

import { DiscordId, PlayerUuid } from "../wire.ts";

export const SIGN_IN_MS = 30 * DAY_MS;
export const leafCookies = (publicOrigin: string) => {
  const secure = publicOrigin.startsWith("https:");
  const prefix = secure ? "__Host-" : "";
  return { secure, session: `${prefix}leaf_session`, nonce: `${prefix}leaf_signin` };
};

export const frameCookie = (publicOrigin: string) => {
  const kept = { path: "/", httpOnly: true, secure: true, sameSite: "none", partitioned: true } as const;
  return {
    name: leafCookies(publicOrigin).session,
    options: { ...kept, maxAge: Duration.millis(SIGN_IN_MS) },
    gone: kept,
  };
};

export interface SignedIn {
  readonly playerId: PlayerId;
  readonly discord: DiscordId;
  readonly name: string;
  readonly member: boolean | null;
}

export interface Begun extends SignedIn {
  readonly inCall: boolean;
}

const Row = Schema.Struct({
  playerId: PlayerUuid,
  discord: DiscordId,
  name: Schema.String,
  member: Schema.NullOr(Schema.BooleanFromBit),
});

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

export class SignIns extends Context.Service<
  SignIns,
  {
    readonly begin: (signedIn: Begun, now: number) => Effect.Effect<string>;
    readonly identify: (token: string, now: number) => Effect.Effect<Option.Option<SignedIn>>;
    readonly end: (token: string) => Effect.Effect<void>;
    readonly memberOf: (discord: DiscordId) => Effect.Effect<boolean | null>;
    readonly rename: (discord: DiscordId, name: string) => Effect.Effect<void>;
  }
>()("leaf/SignIns") {
  static readonly layer = Layer.effect(
    SignIns,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const random = yield* SecureRandom.SecureRandom;
      const find = SqlSchema.findOneOption({
        Request: Schema.Struct({ hash: Schema.String, now: Schema.Int }),
        Result: Row,
        execute: ({ hash, now }) => sql`
          SELECT player_id AS playerId, discord_id AS discord, name, member FROM sign_ins
          WHERE token_hash = ${hash} AND expires_at > ${now}
        `,
      });
      const lastSaid = SqlSchema.findOneOption({
        Request: DiscordId,
        Result: Schema.Struct({ member: Row.fields.member }),
        execute: (discord) => sql`
          SELECT member FROM sign_ins WHERE discord_id = ${discord} ORDER BY created_at DESC LIMIT 1
        `,
      });
      return SignIns.of({
        begin: (signedIn, now) =>
          Effect.gen(function* () {
            const token = Buffer.from(yield* random.randomBytes(32)).toString("base64url");
            const member = signedIn.member === null ? null : signedIn.member ? 1 : 0;
            yield* sql`
              INSERT INTO sign_ins (token_hash, player_id, discord_id, name, member, in_call, created_at, expires_at)
              VALUES (${hashOf(token)}, ${signedIn.playerId}, ${signedIn.discord}, ${signedIn.name}, ${member},
                      ${signedIn.inCall ? 1 : 0}, ${now}, ${now + SIGN_IN_MS})
            `;
            yield* sql`DELETE FROM sign_ins WHERE expires_at <= ${now}`;
            return token;
          }).pipe(Effect.orDie),
        identify: (token, now) => find({ hash: hashOf(token), now }).pipe(Effect.orDie),
        end: (token) => sql`DELETE FROM sign_ins WHERE token_hash = ${hashOf(token)}`.pipe(Effect.asVoid, Effect.orDie),
        memberOf: (discord) =>
          lastSaid(discord).pipe(
            Effect.map(Option.match({ onNone: () => null, onSome: (row) => row.member })),
            Effect.orDie,
          ),
        rename: (discord, name) =>
          sql`UPDATE sign_ins SET name = ${name} WHERE discord_id = ${discord} AND name IS NOT ${name}`.pipe(
            Effect.asVoid,
            Effect.orDie,
          ),
      });
    }),
  );
}
