import type { MinecraftId, PlayerId } from "@sequoia-leaf/core";
import { Cache, Clock, Context, Duration, Effect, Exit, Layer, Redacted, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { SqlClient } from "effect/sql";

import type { Identity } from "../api/api.ts";
import { askBackend, logFailure } from "../backend/failure.ts";
import { AppConfig } from "../config.ts";
import { accountPlayer } from "../players/link.ts";
import { Logins } from "../players/logins.ts";
import { DiscordId, MinecraftUuid } from "../wire.ts";

export type IdentityResult =
  | { readonly status: "ok"; readonly identity: Identity }
  | { readonly status: "unauthorized" }
  | { readonly status: "unavailable" };

const TIMEOUT = Duration.seconds(3);
const CONFIRMED_FOR = Duration.minutes(1);
export const HELD_THROUGH_OUTAGE = Duration.minutes(15);
const REMEMBERED = 2000;

const BackendIdentity = Schema.Struct({
  discord_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  minecraft_uuid: MinecraftUuid,
  minecraft_username: Schema.String,
  guild_rank: Schema.optionalKey(Schema.NullOr(Schema.String)),
  website_admin: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  primary_account: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});

const BackendStanding = Schema.Struct({
  guild_rank: Schema.optionalKey(Schema.NullOr(Schema.String)),
  website_admin: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});

const BackendDiscordAccount = Schema.Struct({
  minecraft_uuid: MinecraftUuid,
  minecraft_username: Schema.String,
  ...BackendStanding.fields,
  sequoia_member: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});

export interface Standing {
  readonly guildRank: string | null;
  readonly admin: boolean;
}

const GUEST: Standing = { guildRank: null, admin: false };

const standingFrom = (body: typeof BackendStanding.Type): Standing => ({
  guildRank: typeof body.guild_rank === "string" && body.guild_rank !== "" ? body.guild_rank : null,
  admin: body.website_admin === true,
});

export interface LinkedAccount {
  readonly minecraft: MinecraftId;
  readonly username: string;
  readonly standing: Standing;
  readonly member: boolean | null;
}

class LastWord<A> {
  readonly #said = new Map<string, { readonly value: A; readonly at: number }>();
  readonly #most: number;
  constructor(most: number) {
    this.#most = most;
  }
  keep(key: string, value: A, at: number): void {
    this.#said.delete(key);
    this.#said.set(key, { value, at });
    for (const oldest of this.#said.keys()) {
      if (this.#said.size <= this.#most) break;
      this.#said.delete(oldest);
    }
  }
  forget(key: string): void {
    this.#said.delete(key);
  }
  held(key: string, now: number): A | undefined {
    const said = this.#said.get(key);
    return said !== undefined && now - said.at <= Duration.toMillis(HELD_THROUGH_OUTAGE) ? said.value : undefined;
  }
}

// The backend issued the token and is the only one that can tell whether it was revoked, so Leaf never inspects the token itself.
export class Identities extends Context.Service<
  Identities,
  {
    readonly identify: (token: string) => Effect.Effect<IdentityResult>;
    readonly standing: (minecraft: MinecraftId, discord: DiscordId) => Effect.Effect<Standing>;
    readonly discordAccount: (discord: DiscordId) => Effect.Effect<LinkedAccount | null>;
  }
>()("leaf/Identities") {
  static readonly layer = Layer.effect(
    Identities,
    Effect.gen(function* () {
      const { backendUrl, backendToken } = yield* AppConfig;
      const client = yield* HttpClient.HttpClient;
      const logins = yield* Logins;
      const sql = yield* SqlClient.SqlClient;
      const random = yield* SecureRandom.SecureRandom;

      const admitted = (token: string, body: typeof BackendIdentity.Type) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const discord = discordOf(body);
          const playerId =
            discord !== null && body.primary_account === true
              ? yield* sql
                  .withTransaction(accountPlayer(discord, body.minecraft_uuid, body.minecraft_username, now))
                  .pipe(Effect.provideService(SecureRandom.SecureRandom, random), Effect.orDie)
              : yield* logins.player(body.minecraft_uuid);
          return toResult(token, body, playerId);
        });

      const sessions = new LastWord<IdentityResult>(REMEMBERED);
      const ask = (token: string) =>
        client
          .execute(
            HttpClientRequest.get(new URL("/auth/web/me", backendUrl)).pipe(
              HttpClientRequest.bearerToken(token),
              HttpClientRequest.acceptJson,
            ),
          )
          .pipe(
            Effect.flatMap((response) =>
              response.status === 401
                ? Effect.succeed<IdentityResult>({ status: "unauthorized" })
                : HttpClientResponse.filterStatusOk(response).pipe(
                    Effect.flatMap(HttpClientResponse.schemaBodyJson(BackendIdentity)),
                    Effect.flatMap((body) => admitted(token, body)),
                  ),
            ),
            askBackend("/auth/web/me", TIMEOUT),
            Effect.tap((said) =>
              Effect.map(Clock.currentTimeMillis, (now) =>
                said.status === "ok" ? sessions.keep(token, said, now) : sessions.forget(token),
              ),
            ),
            Effect.catchTag("BackendFailure", (failure) =>
              logFailure("The backend could not say whose a session is", failure).pipe(
                Effect.andThen(Clock.currentTimeMillis),
                Effect.map((now): IdentityResult => sessions.held(token, now) ?? { status: "unavailable" }),
              ),
            ),
          );

      const confirmed = yield* Cache.makeWith(ask, {
        capacity: REMEMBERED,
        timeToLive: (exit) => (Exit.isSuccess(exit) && exit.value.status === "ok" ? CONFIRMED_FOR : Duration.zero),
      });
      const askStanding = standingOf(client, backendUrl, backendToken, new LastWord<Standing>(REMEMBERED));
      const standings = yield* Cache.makeWith(askStanding, {
        capacity: REMEMBERED,
        timeToLive: (exit) => (Exit.isSuccess(exit) && exit.value !== null ? CONFIRMED_FOR : Duration.zero),
      });

      const askAccount = linkedAccountOf(client, backendUrl, backendToken);
      const linked = (discord: DiscordId) =>
        Effect.gen(function* () {
          const account = yield* askAccount(discord);
          if (account === null) return null;
          const now = yield* Clock.currentTimeMillis;
          yield* sql
            .withTransaction(accountPlayer(discord, account.minecraft, account.username, now))
            .pipe(Effect.provideService(SecureRandom.SecureRandom, random), Effect.orDie);
          return account;
        });
      const accounts = yield* Cache.makeWith(linked, {
        capacity: REMEMBERED,
        timeToLive: (exit) => (Exit.isSuccess(exit) ? CONFIRMED_FOR : Duration.zero),
      });
      return Identities.of({
        identify: (token) => Cache.get(confirmed, token),
        standing: (minecraft, discord) =>
          Effect.map(Cache.get(standings, `${minecraft} ${discord}`), (said) => said ?? GUEST),
        discordAccount: (discord) => Cache.get(accounts, discord),
      });
    }),
  );
}

const standingOf =
  (client: HttpClient.HttpClient, backendUrl: string, token: Redacted.Redacted | undefined, said: LastWord<Standing>) =>
  (key: string): Effect.Effect<Standing | null> => {
    const [minecraft = "", discord = ""] = key.split(" ");
    const url = new URL(`/internal/leaf/members/${encodeURIComponent(minecraft)}`, backendUrl);
    url.searchParams.set("discord_id", discord);
    return client
      .execute(
        HttpClientRequest.get(url).pipe(
          HttpClientRequest.bearerToken(token === undefined ? "" : Redacted.value(token)),
          HttpClientRequest.acceptJson,
        ),
      )
      .pipe(
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(BackendStanding)),
        Effect.map(standingFrom),
        askBackend("/internal/leaf/members", TIMEOUT),
        Effect.tap((standing) => Effect.map(Clock.currentTimeMillis, (now) => said.keep(key, standing, now))),
        Effect.catchTag("BackendFailure", (failure) =>
          logFailure("The backend could not say how an account stands", failure).pipe(
            Effect.andThen(Clock.currentTimeMillis),
            Effect.map((now): Standing | null => said.held(key, now) ?? null),
          ),
        ),
      );
  };

const linkedAccountOf =
  (client: HttpClient.HttpClient, backendUrl: string, token: Redacted.Redacted | undefined) =>
  (discord: DiscordId): Effect.Effect<LinkedAccount | null> => {
    if (token === undefined) return Effect.succeed(null);
    const url = new URL(`/internal/leaf/discord-accounts/${encodeURIComponent(discord)}`, backendUrl);
    return client
      .execute(
        HttpClientRequest.get(url).pipe(
          HttpClientRequest.bearerToken(Redacted.value(token)),
          HttpClientRequest.acceptJson,
        ),
      )
      .pipe(
        Effect.flatMap((response) =>
          response.status === 404
            ? Effect.succeed(null)
            : HttpClientResponse.filterStatusOk(response).pipe(
                Effect.flatMap(HttpClientResponse.schemaBodyJson(BackendDiscordAccount)),
                Effect.map((body): LinkedAccount => ({
                  minecraft: body.minecraft_uuid,
                  username: body.minecraft_username,
                  standing: standingFrom(body),
                  member: body.sequoia_member ?? null,
                })),
              ),
        ),
        askBackend("/internal/leaf/discord-accounts", TIMEOUT),
        Effect.catchTag("BackendFailure", (failure) =>
          Effect.as(logFailure("The backend could not say which account a Discord account plays on", failure), null),
        ),
      );
  };

const isDiscordId = Schema.is(DiscordId);

function discordOf(body: typeof BackendIdentity.Type): DiscordId | null {
  return isDiscordId(body.discord_id) ? body.discord_id : null;
}

function toResult(token: string, body: typeof BackendIdentity.Type, playerId: PlayerId): IdentityResult {
  const rank = body.guild_rank;
  return {
    status: "ok",
    identity: {
      playerId,
      minecraft: body.minecraft_uuid,
      discord: discordOf(body),
      via: "sequoia",
      linked: true,
      askLink: false,
      username: body.minecraft_username,
      guildRank: typeof rank === "string" && rank !== "" ? rank : null,
      admin: body.website_admin === true,
      asker: { by: "session", session: Redacted.make(token) },
    },
  };
}
