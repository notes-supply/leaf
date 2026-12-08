import { type LeRate, type MinecraftId, type RequestKind, whole } from "@sequoia-leaf/core";
import { Duration, Effect, Redacted, Schema } from "effect";
import { type HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import type { DiscordId } from "../wire.ts";
import { askBackend, type Asked, BackendFailure, logFailure, UnexpectedStatus } from "./failure.ts";

// Leaf's own session is never sent: the backend did not issue it.
export type Asker =
  | { readonly by: "session"; readonly session: Redacted.Redacted }
  | { readonly by: "leaf"; readonly minecraft: MinecraftId; readonly discord: DiscordId };

// What the website sends as its mod version: the backend's version gate reads one on every `/api` route.
const MOD_VERSION = "1.6.8";

const LOOK_FOR = Duration.seconds(10);

const MAKE_FOR = Duration.seconds(30);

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

const Created = Schema.Struct({ position: Schema.Number, leaf_paid: Schema.Number });

const Said = Schema.Struct({ message: Schema.NonEmptyString, code: Schema.optionalKey(Schema.String) });

export type Looked =
  | {
      readonly status: "ok";
      readonly whyNot: string | null;
      readonly prices: { readonly aspect: number; readonly tome: number };
      readonly le: LeRate | null;
    }
  | { readonly status: "refused"; readonly message: string }
  | { readonly status: "unavailable" };

export type Wanted =
  | { readonly type: "aspect" }
  | { readonly type: "tome"; readonly reason: string }
  | { readonly type: "le"; readonly amount: number };

export type Made =
  | { readonly status: "made"; readonly position: number; readonly paid: number }
  | { readonly status: "refused"; readonly message: string }
  | { readonly status: "busy"; readonly message: string }
  // No answer that says: it may have been made, and must not be sent again.
  | { readonly status: "unknown" };

const NOT_A_MEMBER = "Paying Leaf for a request is for current Sequoia members.";
const NOT_LINKED = "This queue requires a linked Minecraft account. Use /link with your Minecraft username first.";
const SIGN_IN = "Your session has expired. Sign in again";
const BUSY = "The guild's server could not take the Leaf just now. No Leaf was taken. Try again in a minute.";
const UNREACHABLE = "The guild's requests could not be reached. Try again in a moment.";

export const notEnoughLeaf = (kind: "aspect" | "tome", price: number, balance: number): string =>
  `${kind === "aspect" ? "An aspect" : "A tome"} request costs ${whole(price)} Leaf. You have ${whole(balance)}.`;

const NAMED: Readonly<Record<RequestKind, string>> = { aspect: "aspect", tome: "tome", le: "LE" };

const reasonOf = (response: HttpClientResponse.HttpClientResponse, otherwise: string) =>
  response.json.pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Said)),
    Effect.map((said) =>
      said.code === undefined ? said.message.trim() || otherwise : response.status === 403 ? NOT_A_MEMBER : otherwise,
    ),
    Effect.orElseSucceed(() => otherwise),
  );

const refusedLeaf = (asker: Asker, status: number): boolean =>
  status === 426 || (status === 401 && asker.by === "leaf");

type Route = "eligibility" | "requests";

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

export function guildRequests(client: HttpClient.HttpClient, backendUrl: string, token: Redacted.Redacted | undefined) {
  const routeOf = (asker: Asker, route: Route) => routeAt(backendUrl, asker, route);

  const asMember = sendAs(client, token);

  return {
    look: (asker: Asker): Effect.Effect<Looked> => {
      const { url, named } = routeOf(asker, "eligibility");
      return asMember(HttpClientRequest.get(url), asker).pipe(
        Effect.flatMap((response): Effect.Effect<Looked, Asked> => {
          if (refusedLeaf(asker, response.status)) {
            return Effect.fail(new UnexpectedStatus({ status: response.status }));
          }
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
          if (response.status === 503) {
            return Effect.map(reasonOf(response, BUSY), (message) => ({ status: "busy", message }));
          }
          if (response.status === 401) {
            return Effect.succeed({ status: "refused", message: SIGN_IN });
          }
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
