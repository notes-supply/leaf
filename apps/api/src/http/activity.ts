import { Clock, Duration, Effect, Layer, Option, Redacted, Schema } from "effect";
import type { SecureRandom } from "effect/crypto";
import {
  HttpClient,
  type HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { SqlClient } from "effect/sql";

import { Identities } from "../auth/session.ts";
import { frameCookie, leafCookies, type SignedIn, SignIns } from "../auth/sign-ins.ts";
import { askBackend, logFailure } from "../backend/failure.ts";
import { type Activity, AppConfig, DISCORD_API, fromLeafPage } from "../config.ts";
import { discordPlayer } from "../players/link.ts";
import { Logins } from "../players/logins.ts";
import { DiscordId } from "../wire.ts";
import { cookieOf } from "./sign-in.ts";

const ASK_WITHIN = Duration.seconds(5);

const Body = Schema.Struct({
  code: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512)),
  discord_id: Schema.optionalKey(DiscordId),
});
const Token = Schema.Struct({ access_token: Schema.String });
const User = Schema.Struct({ id: DiscordId, username: Schema.String });

type Traded =
  | {
      readonly status: "signed";
      readonly token: string;
      readonly user: typeof User.Type;
      readonly tokenMs: number;
      readonly userMs: number;
    }
  | { readonly status: "refused" };

const answer = (status: number, code: string, message: string) =>
  HttpServerResponse.jsonUnsafe({ code, message }, { status, headers: { "cache-control": "no-store" } });
const notFound = answer(404, "not_found", "No such route");

const askDiscord = <A>(
  asked: string,
  request: HttpClientRequest.HttpClientRequest,
  refusedWith: readonly number[],
  read: (
    response: HttpClientResponse.HttpClientResponse,
  ) => Effect.Effect<A, HttpClientError.HttpClientError | Schema.SchemaError>,
) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    return yield* client.execute(HttpClientRequest.acceptJson(request)).pipe(
      Effect.flatMap((response) =>
        refusedWith.includes(response.status)
          ? Effect.succeed(Option.none<A>())
          : HttpClientResponse.filterStatusOk(response).pipe(Effect.flatMap(read), Effect.map(Option.some)),
      ),
      askBackend(`Discord ${asked}`, ASK_WITHIN),
    );
  });

const trade = (code: string, app: Activity, took: () => number) =>
  Effect.gen(function* () {
    const token = yield* askDiscord(
      "/oauth2/token",
      HttpClientRequest.post(`${DISCORD_API}/oauth2/token`).pipe(
        HttpClientRequest.bodyUrlParams({
          client_id: app.clientId,
          client_secret: Redacted.value(app.clientSecret),
          grant_type: "authorization_code",
          code,
        }),
      ),
      [400, 401],
      HttpClientResponse.schemaBodyJson(Token),
    );
    if (Option.isNone(token)) return { status: "refused" } satisfies Traded;
    const tokenMs = took();
    const accessToken = token.value.access_token;
    const user = yield* askDiscord(
      "/users/@me",
      HttpClientRequest.get(`${DISCORD_API}/users/@me`).pipe(HttpClientRequest.bearerToken(accessToken)),
      [401],
      HttpClientResponse.schemaBodyJson(User),
    );
    if (Option.isNone(user)) return { status: "refused" } satisfies Traded;
    return { status: "signed", token: accessToken, user: user.value, tokenMs, userMs: took() } satisfies Traded;
  });

const told = (outcome: string, response: HttpServerResponse.HttpServerResponse, player?: string) =>
  Effect.as(
    Effect.logInfo("call_sign_in").pipe(Effect.annotateLogs(player === undefined ? { outcome } : { outcome, player })),
    response,
  );

const callPlayer = Effect.fnUntraced(function* (discord: DiscordId, username: string, now: number) {
  const account = yield* (yield* Identities).discordAccount(discord);
  const sql = yield* SqlClient.SqlClient;
  const playerId = yield* sql.withTransaction(discordPlayer(discord, username, now)).pipe(Effect.orDie);
  const ofAccount = account === null ? null : yield* (yield* Logins).player(account.minecraft);
  const member = account?.member ?? (yield* (yield* SignIns).memberOf(discord));
  const name = account !== null && ofAccount === playerId ? account.username : username;
  return { playerId, discord, name, member } satisfies SignedIn;
});

const signIn = Effect.gen(function* () {
  const settings = yield* AppConfig;
  const app = settings.activity;
  if (app === undefined) return yield* told("not_found", notFound);
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (!fromLeafPage(settings, request.headers["origin"])) {
    return yield* told("bad_origin", answer(403, "bad_origin", "Leaf takes this only from its own pages"));
  }
  const body = yield* HttpServerRequest.schemaBodyJson(Body).pipe(Effect.option);
  if (Option.isNone(body))
    return yield* told("invalid_code", answer(400, "invalid_code", 'Send { "code": "<the code Discord gave>" }'));
  const clock = yield* Clock.Clock;
  let previousTime = clock.monotonicTimeNanosUnsafe();
  const took = () => {
    const next = clock.monotonicTimeNanosUnsafe();
    const ms = Math.round(Number(next - previousTime) / 1e6);
    previousTime = next;
    return ms;
  };
  const traded = yield* trade(body.value.code, app, took).pipe(
    // Logged with the route and why alone: never the request, which holds the secret.
    Effect.catchTag("BackendFailure", (failure) =>
      Effect.as(logFailure("Discord could not be asked about a sign-in", failure), null),
    ),
  );
  if (traded === null)
    return yield* told(
      "discord_unavailable",
      answer(503, "discord_unavailable", "Discord did not answer. Try again shortly"),
    );
  if (traded.status === "refused" || (body.value.discord_id !== undefined && body.value.discord_id !== traded.user.id))
    return yield* told("discord_refused", answer(401, "discord_refused", "Discord did not sign you in. Try again"));
  const { id, username } = traded.user;
  const now = yield* Clock.currentTimeMillis;
  const signedIn = yield* callPlayer(id, username, now);
  const identity = took();
  const signIns = yield* SignIns;
  const token = yield* signIns.begin({ ...signedIn, inCall: true }, now);
  const { name, options } = frameCookie(settings.publicOrigin);
  const previous = cookieOf(request.headers["cookie"], name);
  if (previous !== "") yield* signIns.end(previous);
  const answered = HttpServerResponse.jsonUnsafe(
    {
      access_token: traded.token,
      discord_id: id,
      ...(new URL(request.url, "http://leaf").searchParams.has("opening")
        ? { server_ms: { token: traded.tokenMs, user: traded.userMs, identity, session: took() } }
        : {}),
    },
    { headers: { "cache-control": "no-store" } },
  );
  return yield* told("ok", HttpServerResponse.setCookieUnsafe(answered, name, token, options), signedIn.playerId);
});

const hello = Effect.gen(function* () {
  const { activity, publicOrigin } = yield* AppConfig;
  if (activity === undefined) return notFound;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const token = cookieOf(request.headers["cookie"], leafCookies(publicOrigin).session);
  const signedIn =
    token === "" ? Option.none() : yield* (yield* SignIns).identify(token, yield* Clock.currentTimeMillis);
  return HttpServerResponse.jsonUnsafe(
    {
      client_id: activity.clientId,
      site: publicOrigin,
      discord_id: Option.isSome(signedIn) ? signedIn.value.discord : null,
      ...(new URL(request.url, "http://leaf").searchParams.has("opening") ? { cookie: token !== "" } : {}),
    },
    { headers: { "cache-control": "no-store" } },
  );
});

export const ActivityRoutes = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* HttpRouter.HttpRouter;
    const needs = yield* Effect.context<
      | AppConfig
      | SignIns
      | HttpClient.HttpClient
      | SecureRandom.SecureRandom
      | SqlClient.SqlClient
      | Logins
      | Identities
    >();
    yield* router.add("GET", "/v1/activity", Effect.provideContext(hello, needs));
    yield* router.add("POST", "/v1/activity/sign-in", Effect.provideContext(signIn, needs));
  }),
);
