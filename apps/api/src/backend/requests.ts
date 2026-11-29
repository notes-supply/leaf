import { type LeRate, type MinecraftId, type RequestKind, whole } from "@sequoia-leaf/core";
import { Duration, Effect, Redacted, Schema } from "effect";
import { type HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import type { DiscordId } from "../wire.ts";
import { askBackend, type Asked, BackendFailure, logFailure, UnexpectedStatus } from "./failure.ts";

/**
 * The guild's requests (an aspect, a tome or LE), as the backend's reward queue answers the member:
 * whether they may pay Leaf for one, and making one. It is asked as the member (`Asker`): with their
 * website session (`/api/reward-queue`), or, for a player Leaf signed in itself, for their linked
 * account with Leaf's own token (`/internal/leaf/members/<uuid>/requests`), which the backend answers
 * as it would that account's session. The backend decides and charges, by buying the request from Leaf's own
 * `/internal/v1/purchases`; here Leaf only asks and passes the answer on. Nothing here touches
 * Leaf's database, so nothing of it is held open while the backend answers and calls back.
 */

/**
 * Who the reward queue is asked as: a website session, which the backend issued and takes as the
 * member; or, for a player Leaf signed in itself with Discord, their linked Minecraft account and the
 * Discord account they signed in with, which Leaf vouches for with its own token. Leaf's own session
 * is never sent: the backend did not issue it.
 */
export type Asker =
  | { readonly by: "session"; readonly session: Redacted.Redacted }
  | { readonly by: "leaf"; readonly minecraft: MinecraftId; readonly discord: DiscordId };

/** What the website sends as its mod version: the backend's version gate reads one on every `/api` route. */
const MOD_VERSION = "1.6.8";

/** How long Leaf waits for whether the member may pay: the backend asks Discord (up to 3 seconds) and Leaf (1.5). */
const LOOK_FOR = Duration.seconds(10);

/**
 * How long Leaf waits for a request to be made. The backend waits up to 7 seconds for Leaf to charge
 * it (2 to connect, 5 for the answer), as long again to cancel a charge it could not keep, and then
 * posts the request in Discord. Leaf waits longer than all of that, so that the backend's answer, not
 * Leaf's patience, says what happened.
 */
const MAKE_FOR = Duration.seconds(30);

/**
 * The parts of the backend's eligibility answer about paying Leaf. A backend from before LE sends no
 * `prices.le`: then the Treasury sells aspects and tomes, and no LE.
 */
const Eligibility = Schema.Struct({
  leaf_eligible: Schema.Boolean,
  in_guild: Schema.Boolean,
  in_guild_time_in_days: Schema.Number,
  required_days: Schema.Number,
  prices: Schema.Struct({
    aspect: Schema.Number,
    tome: Schema.Number,
    le: Schema.optionalKey(Schema.Struct({ leaf_per_le: Schema.Number, minimum: Schema.Number })),
  }),
});

/** The parts of the backend's answer to a request made that the member is told. */
const Created = Schema.Struct({ position: Schema.Number, leaf_paid: Schema.Number });

/**
 * The backend's words for a refusal, where its answer has them. The reward queue's own refusals are
 * written for members; its session gate's carry a `code` and words that are not ("Invalid token").
 */
const Said = Schema.Struct({ message: Schema.NonEmptyString, code: Schema.optionalKey(Schema.String) });

export type Looked =
  | {
      readonly status: "ok";
      /** Why the member may not pay for any of them now, or null when they may. */
      readonly whyNot: string | null;
      readonly prices: { readonly aspect: number; readonly tome: number };
      /** Null when the backend does not sell LE. */
      readonly le: LeRate | null;
    }
  | { readonly status: "refused"; readonly message: string }
  | { readonly status: "unavailable" };

/** A request to make, as the backend takes it: a tome with what it is for, or so many LE. */
export type Wanted =
  | { readonly type: "aspect" }
  | { readonly type: "tome"; readonly reason: string }
  | { readonly type: "le"; readonly amount: number };

export type Made =
  | { readonly status: "made"; readonly position: number; readonly paid: number }
  /** Not made, and nothing taken. */
  | { readonly status: "refused"; readonly message: string }
  /** Not made, and nothing taken, for a reason that passes (the backend could not reach Leaf or Discord): it may be tried again. */
  | { readonly status: "busy"; readonly message: string }
  /** No answer that says: it may have been made, and must not be sent again. */
  | { readonly status: "unknown" };

/** The backend's own words where it says why it will not take a member's Leaf. */
const NOT_A_MEMBER = "Paying Leaf for a request is for current Sequoia members.";
const NOT_LINKED = "This queue requires a linked Minecraft account. Use /link with your Minecraft username first.";
const SIGN_IN = "Your session has expired. Sign in again";
const BUSY = "The guild's server could not take the Leaf just now. No Leaf was taken. Try again in a minute.";
/** What a member is told when the backend refused Leaf itself, not them: nothing was made. */
const UNREACHABLE = "The guild's requests could not be reached. Try again in a moment.";

/** Why a member with `balance` Leaf cannot pay `price` for an aspect or a tome request, in the backend's words. */
export const notEnoughLeaf = (kind: "aspect" | "tome", price: number, balance: number): string =>
  `${kind === "aspect" ? "An aspect" : "A tome"} request costs ${whole(price)} Leaf. You have ${whole(balance)}.`;

/** A request's kind as the backend's words name it: "a pending LE request". */
const NAMED: Readonly<Record<RequestKind, string>> = { aspect: "aspect", tome: "tome", le: "LE" };

/**
 * The member's words for the backend's refusal: the reward queue's own. Its errors' bodies may come
 * without words (Spring leaves them out unless told otherwise), and its session gate's words are not
 * for members, so `otherwise` stands in for both, but for the gate's 403 (not in the guild, or
 * banned), which is `NOT_A_MEMBER`.
 */
const reasonOf = (response: HttpClientResponse.HttpClientResponse, otherwise: string) =>
  response.json.pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Said)),
    Effect.map((said) =>
      said.code === undefined ? said.message.trim() || otherwise : response.status === 403 ? NOT_A_MEMBER : otherwise,
    ),
    Effect.orElseSucceed(() => otherwise),
  );

/**
 * Whether the backend refused Leaf itself, not the member: Leaf's own token (401 to Leaf's route), or
 * the mod version Leaf says it is (426). Nothing was made; it is Leaf's to fix, not the member's.
 */
const refusedLeaf = (asker: Asker, status: number): boolean =>
  status === 426 || (status === 401 && asker.by === "leaf");

type Route = "eligibility" | "requests";

/** Where `route` (the eligibility, or the requests) is asked as `asker` at `backendUrl`, and how logs name it. */
function routeAt(backendUrl: string, asker: Asker, route: Route): { readonly url: URL; readonly named: string } {
  if (asker.by === "session") {
    const path = `/api/reward-queue/${route}`;
    return { url: new URL(path, backendUrl), named: path };
  }
  const tail = route === "eligibility" ? "/requests/eligibility" : "/requests";
  const url = new URL(`/internal/leaf/members/${encodeURIComponent(asker.minecraft)}${tail}`, backendUrl);
  url.searchParams.set("discord_id", asker.discord);
  return { url, named: `/internal/leaf/members${tail}` };
}

/** Sends `request` as `asker`: with their session, or with Leaf's `token` for a player Leaf signed in itself. */
const sendAs =
  (client: HttpClient.HttpClient, token: Redacted.Redacted | undefined) =>
  (request: HttpClientRequest.HttpClientRequest, asker: Asker) =>
    client.execute(
      asker.by === "session"
        ? request.pipe(
            HttpClientRequest.bearerToken(asker.session),
            HttpClientRequest.setHeader("x-sequoia-mod-version", MOD_VERSION),
            HttpClientRequest.acceptJson,
          )
        : request.pipe(HttpClientRequest.bearerToken(token ?? Redacted.make("")), HttpClientRequest.acceptJson),
    );

/**
 * The backend's reward queue, asked by `client` at `backendUrl` as the member: with their session, or
 * with Leaf's `token` for a player Leaf signed in itself.
 */
export function guildRequests(client: HttpClient.HttpClient, backendUrl: string, token: Redacted.Redacted | undefined) {
  const routeOf = (asker: Asker, route: Route) => routeAt(backendUrl, asker, route);

  const asMember = sendAs(client, token);

  return {
    /** Whether the member may pay Leaf for a request now, and what each costs. */
    look: (asker: Asker): Effect.Effect<Looked> => {
      const { url, named } = routeOf(asker, "eligibility");
      return asMember(HttpClientRequest.get(url), asker).pipe(
        Effect.flatMap((response): Effect.Effect<Looked, Asked> => {
          if (refusedLeaf(asker, response.status)) {
            return Effect.fail(new UnexpectedStatus({ status: response.status }));
          }
          // Their session ended since Leaf asked whose it is: whatever the backend says of it.
          if (response.status === 401) {
            return Effect.succeed({ status: "refused", message: SIGN_IN });
          }
          if (response.status >= 400 && response.status < 500) {
            return Effect.map(reasonOf(response, NOT_LINKED), (message) => ({ status: "refused", message }));
          }
          if (response.status !== 200) {
            return Effect.fail(new UnexpectedStatus({ status: response.status }));
          }
          return HttpClientResponse.schemaBodyJson(Eligibility)(response).pipe(
            Effect.map((e) => ({
              status: "ok",
              whyNot: e.leaf_eligible
                ? null
                : e.in_guild
                  ? `You need ${e.required_days} days in the guild. You have ${e.in_guild_time_in_days}.`
                  : NOT_A_MEMBER,
              prices: { aspect: e.prices.aspect, tome: e.prices.tome },
              le:
                e.prices.le === undefined ? null : { leafPerLe: e.prices.le.leaf_per_le, minimum: e.prices.le.minimum },
            })),
          );
        }),
        askBackend(named, LOOK_FOR),
        Effect.catchTag("BackendFailure", (failure) =>
          logFailure("The backend could not be asked about the guild's requests", failure).pipe(
            Effect.as<Looked>({ status: "unavailable" }),
          ),
        ),
      );
    },

    /** Makes a request paid with Leaf: the backend charges the member, or says why not. */
    make: (asker: Asker, wanted: Wanted): Effect.Effect<Made> => {
      const { url, named } = routeOf(asker, "requests");
      return asMember(
        HttpClientRequest.post(url).pipe(HttpClientRequest.bodyJsonUnsafe({ ...wanted, pay_with_leaf: true })),
        asker,
      ).pipe(
        Effect.flatMap((response): Effect.Effect<Made, Asked> => {
          if (refusedLeaf(asker, response.status)) {
            const failure = new BackendFailure({
              route: named,
              reason: new UnexpectedStatus({ status: response.status }),
            });
            return logFailure("The backend refused Leaf a request", failure).pipe(
              Effect.annotateLogs({ kind: wanted.type }),
              Effect.as<Made>({ status: "busy", message: UNREACHABLE }),
            );
          }
          // Nothing there to make it just now (503): nothing was made or taken, and it may be tried again.
          if (response.status === 503) {
            return Effect.map(reasonOf(response, BUSY), (message) => ({ status: "busy", message }));
          }
          // Their session ended since Leaf asked whose it is: nothing was made or taken.
          if (response.status === 401) {
            return Effect.succeed({ status: "refused", message: SIGN_IN });
          }
          // A refusal: nothing was made or taken.
          if (response.status >= 400 && response.status < 500) {
            const otherwise =
              response.status === 409
                ? `You already have a pending ${NAMED[wanted.type]} request in the queue.`
                : "The request was not made. No Leaf was taken.";
            return Effect.map(reasonOf(response, otherwise), (message) => ({ status: "refused", message }));
          }
          if (response.status !== 201) {
            return Effect.fail(new UnexpectedStatus({ status: response.status }));
          }
          return HttpClientResponse.schemaBodyJson(Created)(response).pipe(
            Effect.map((created) => ({ status: "made", position: created.position, paid: created.leaf_paid })),
          );
        }),
        askBackend(named, MAKE_FOR),
        Effect.catchTag("BackendFailure", (failure) =>
          logFailure("Whether a request was made is not known", failure).pipe(
            Effect.annotateLogs({ kind: wanted.type }),
            Effect.as<Made>({ status: "unknown" }),
          ),
        ),
      );
    },
  };
}
