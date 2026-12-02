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
  /** The token is missing, expired, revoked or not a Sequoia session. */
  | { readonly status: "unauthorized" }
  /** The backend could not be asked. Nothing is known about the token. */
  | { readonly status: "unavailable" };

const TIMEOUT = Duration.seconds(3);
/** Sessions the backend confirmed this recently are not asked about again. */
const CONFIRMED_FOR = Duration.minutes(1);
/**
 * How long the backend's last word on a session, or on an account's standing, holds while the
 * backend cannot be asked (it is being deployed, or is down): a session revoked meanwhile works this
 * long into an outage, and a refusal is never held over. A word held over is remembered as a
 * confirmed one is (`CONFIRMED_FOR`), so that an outage is not asked about on every request: the
 * last one held over may answer for that minute more.
 */
export const HELD_THROUGH_OUTAGE = Duration.minutes(15);
/** How many confirmed sessions are remembered: enough that guests coming and going do not push members' out. */
const REMEMBERED = 2000;

/** Who a session belongs to, as sequoia-backend's `/auth/web/me` answers. */
const BackendIdentity = Schema.Struct({
  // Read loosely: a session is not refused for a Discord id Leaf cannot use, only not linked by it.
  discord_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  minecraft_uuid: MinecraftUuid,
  minecraft_username: Schema.String,
  guild_rank: Schema.optionalKey(Schema.NullOr(Schema.String)),
  website_admin: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  /** Whether the session's account is the member's primary one; the mod's may be an alternate's. */
  primary_account: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});

/** How a Minecraft account stands in the guild now, as the backend's `/internal/leaf/members/{uuid}` answers. */
const BackendStanding = Schema.Struct({
  guild_rank: Schema.optionalKey(Schema.NullOr(Schema.String)),
  website_admin: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});

/**
 * The Minecraft account a Discord account's member made their primary one, and how it stands, as the
 * backend's `/internal/leaf/discord-accounts/{discord_id}` answers.
 */
const BackendDiscordAccount = Schema.Struct({
  minecraft_uuid: MinecraftUuid,
  minecraft_username: Schema.String,
  ...BackendStanding.fields,
  sequoia_member: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});

/** How someone stands in the guild: their rank (null when they are not a member now), and whether they run the website. */
export interface Standing {
  readonly guildRank: string | null;
  readonly admin: boolean;
}

/** A guest's standing: what anyone has when the backend does not say otherwise. */
const GUEST: Standing = { guildRank: null, admin: false };

/** A standing as the backend says it: an empty rank is none. */
const standingFrom = (body: typeof BackendStanding.Type): Standing => ({
  guildRank: typeof body.guild_rank === "string" && body.guild_rank !== "" ? body.guild_rank : null,
  admin: body.website_admin === true,
});

/** The Minecraft account a Discord account's member plays on, as the backend names it. */
export interface LinkedAccount {
  readonly minecraft: MinecraftId;
  readonly username: string;
  readonly standing: Standing;
  /** Whether Sequoia's Discord gives the Discord account a member's role; null when the backend does not say. */
  readonly member: boolean | null;
}

/**
 * The backend's last good word on each of at most `most` keys (a session, an account), and when it
 * was said, the one said longest ago let go first: what a request is answered with while the backend
 * cannot be asked, for as long as `HELD_THROUGH_OUTAGE`.
 */
class LastWord<A> {
  readonly #said = new Map<string, { readonly value: A; readonly at: number }>();
  readonly #most: number;
  constructor(most: number) {
    this.#most = most;
  }
  /** Keeps what was said of `key` at `at`, over what was said before. */
  keep(key: string, value: A, at: number): void {
    this.#said.delete(key);
    this.#said.set(key, { value, at });
    for (const oldest of this.#said.keys()) {
      if (this.#said.size <= this.#most) break;
      this.#said.delete(oldest);
    }
  }
  /** Lets go of what was said of `key`: the backend said otherwise. */
  forget(key: string): void {
    this.#said.delete(key);
  }
  /** What was said of `key`, if no longer ago at `now` than `HELD_THROUGH_OUTAGE`. */
  held(key: string, now: number): A | undefined {
    const said = this.#said.get(key);
    return said !== undefined && now - said.at <= Duration.toMillis(HELD_THROUGH_OUTAGE) ? said.value : undefined;
  }
}

/**
 * Asks sequoia-backend who a session token belongs to. The backend issued the
 * token and is the only one that can tell whether it was revoked, so Leaf never
 * inspects the token itself. Sessions it confirmed in the last minute are
 * remembered, so a page that makes several requests asks once, and requests
 * that arrive together share one question; a revoked session stops working
 * within a minute. While the backend cannot be asked, a session it confirmed
 * within `HELD_THROUGH_OUTAGE` is taken as it said then, so a page goes on
 * through the backend's deploy; one it refused is not. Each confirmed session finds its player through `Logins`;
 * one on its member's primary account also makes the Discord account it came
 * with sign in as that player.
 *
 * It also asks how a player's linked Minecraft account stands in the guild (`standing`), for a Leaf
 * session, which the backend did not issue: the rank and the website's say a website session of that
 * account would have. Answers are remembered as confirmed sessions are; when the backend does not
 * answer, the player stands as it last said within `HELD_THROUGH_OUTAGE`, or as a guest for that
 * request, as they did before Leaf asked.
 *
 * And it asks which Minecraft account a Discord account's member plays on (`discordAccount`), for a
 * Leaf session, which names a Discord account alone. When the backend names one, the Discord account
 * signs in as that account's player from then on, as a website session of it would make it
 * (`accountPlayer`). Each answer is remembered for a minute, an outage's too: none named, Leaf goes
 * on as it did before it asked.
 */
export class Identities extends Context.Service<
  Identities,
  {
    readonly identify: (token: string) => Effect.Effect<IdentityResult>;
    readonly standing: (minecraft: MinecraftId, discord: DiscordId) => Effect.Effect<Standing>;
    /** The account the backend names for a Discord account, now its player's; null when it names none or cannot be asked. */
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

      /** The player a session the backend vouched for signs in as. */
      const admitted = (token: string, body: typeof BackendIdentity.Type) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const discord = discordOf(body);
          // A Discord account and its member's primary account sign in as one player (`accountPlayer`);
          // an alternate's session, as the mod's may be, is its own account's player and changes nothing.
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
        // Only a confirmed session is remembered; a refusal or an outage is asked about again.
        timeToLive: (exit) => (Exit.isSuccess(exit) && exit.value.status === "ok" ? CONFIRMED_FOR : Duration.zero),
      });
      const askStanding = standingOf(client, backendUrl, backendToken, new LastWord<Standing>(REMEMBERED));
      const standings = yield* Cache.makeWith(askStanding, {
        capacity: REMEMBERED,
        timeToLive: (exit) => (Exit.isSuccess(exit) && exit.value !== null ? CONFIRMED_FOR : Duration.zero),
      });

      const askAccount = linkedAccountOf(client, backendUrl, backendToken);
      /** The account the backend names for a Discord account, which it now signs in as, as a website session would. */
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
      // An answer of none, or an outage, is remembered too: a page's every request does not wait on the backend.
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

/**
 * Asks the backend how an account stands (`<minecraft> <discord>`), keeping its last word on it
 * (`said`); should it not answer, that word within `HELD_THROUGH_OUTAGE`, or else none.
 */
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

/**
 * Asks the backend which Minecraft account a Discord account's member made their primary one, and how
 * it stands. None when the backend says none is linked (404, as a backend from before the route says
 * too), when it cannot be asked, and without Leaf's token to ask with.
 */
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

/** The Discord account a session came with, when the backend names one Leaf can key on. */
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
