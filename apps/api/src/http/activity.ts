/**
 * Leaf in a Discord call. Discord frames Leaf's town at `https://<client id>.discordsays.com` and
 * proxies every request it makes to Leaf. The page asks Discord to sign the player in
 * (`authorize`) and sends the code it gets to `POST /v1/activity/sign-in`. Leaf trades the code with
 * Discord, with the application's secret, for the player's token, reads who they are (`/users/@me`),
 * and asks the backend which Minecraft account their member plays on (`callPlayer`). With one, they
 * sign in as its player, as a website session of it would; with none, as Discord sign-in does
 * (`discordPlayer`): a Discord account Leaf knows is its player, one it does not is a new one, a
 * guest with no skin until they link an account. The Leaf session's cookie is set for Discord's
 * frame alone (`frameCookie`). The answer is the token, which the page hands back to Discord
 * (`authenticate`).
 * `GET /v1/activity` tells the page the application's client id, which `authorize` needs, and Leaf's
 * own address outside Discord, which the page links to for what is only there.
 */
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

/** How long Discord has to answer each question. */
const ASK_WITHIN = Duration.seconds(5);

/** What the page sends: the code Discord's `authorize` gave it. */
const Body = Schema.Struct({ code: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512)) });
/** What Discord answers a code with, of what Leaf reads. */
const Token = Schema.Struct({ access_token: Schema.String });
/** Who the token is, of what Leaf reads. */
const User = Schema.Struct({ id: DiscordId, username: Schema.String });

/** What a code came to: who signed in, with their token; a code Discord would not take; or no answer. */
type Traded =
  | { readonly status: "signed"; readonly token: string; readonly user: typeof User.Type }
  | { readonly status: "refused" };

const answer = (status: number, code: string, message: string) =>
  HttpServerResponse.jsonUnsafe({ code, message }, { status, headers: { "cache-control": "no-store" } });
const notFound = answer(404, "not_found", "No such route");

/**
 * Asks Discord one question within `ASK_WITHIN`: what `read` makes of a 2xx answer, none for one of
 * `refusedWith`'s statuses (Discord saying no), and a failure of the route `Discord <asked>` for
 * anything else, as a question to another of the guild's services fails (`askBackend`).
 */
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

/** Trades a code from the page for the player's token with Discord, and asks Discord who they are. */
const trade = (code: string, app: Activity) =>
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
      // A code that is wrong, used, or another application's.
      [400, 401],
      HttpClientResponse.schemaBodyJson(Token),
    );
    if (Option.isNone(token)) return { status: "refused" } satisfies Traded;
    const accessToken = token.value.access_token;
    const user = yield* askDiscord(
      "/users/@me",
      HttpClientRequest.get(`${DISCORD_API}/users/@me`).pipe(HttpClientRequest.bearerToken(accessToken)),
      [401],
      HttpClientResponse.schemaBodyJson(User),
    );
    if (Option.isNone(user)) return { status: "refused" } satisfies Traded;
    return { status: "signed", token: accessToken, user: user.value } satisfies Traded;
  });

/**
 * A sign-in's answer, with its log line (`call_sign_in`): how it went, by the code of its answer (or
 * `ok`, with who signed in), never the code Discord gave or a token.
 */
const told = (outcome: string, response: HttpServerResponse.HttpServerResponse, player?: string) =>
  Effect.as(
    Effect.logInfo("call_sign_in").pipe(Effect.annotateLogs(player === undefined ? { outcome } : { outcome, player })),
    response,
  );

/**
 * Who a Discord account signed in with in a call is. When the backend names the Minecraft account its
 * member plays on (`discordAccount`), the account's player, by the account's name, as a website
 * session of it would be. Otherwise as Discord sign-in makes them (`discordPlayer`), by their Discord
 * username: so too while a live raid table holds back taking their first player in.
 */
const callPlayer = Effect.fnUntraced(function* (discord: DiscordId, username: string, now: number) {
  const account = yield* (yield* Identities).discordAccount(discord);
  const sql = yield* SqlClient.SqlClient;
  const playerId = yield* sql.withTransaction(discordPlayer(discord, username, now)).pipe(Effect.orDie);
  const ofAccount = account === null ? null : yield* (yield* Logins).player(account.minecraft);
  // Whether Sequoia's Discord calls them a member is the backend's to say; Leaf keeps what it said last.
  const member = account?.member ?? (yield* (yield* SignIns).memberOf(discord));
  const name = account !== null && ofAccount === playerId ? account.username : username;
  return { playerId, discord, name, member } satisfies SignedIn;
});

/** `POST /v1/activity/sign-in`, from the page Discord frames in a call. */
const signIn = Effect.gen(function* () {
  const settings = yield* AppConfig;
  const app = settings.activity;
  if (app === undefined) return yield* told("not_found", notFound);
  const request = yield* HttpServerRequest.HttpServerRequest;
  // Another site's page may not sign a browser in as someone it chose.
  if (!fromLeafPage(settings, request.headers["origin"])) {
    return yield* told("bad_origin", answer(403, "bad_origin", "Leaf takes this only from its own pages"));
  }
  const body = yield* HttpServerRequest.schemaBodyJson(Body).pipe(Effect.option);
  if (Option.isNone(body))
    return yield* told("invalid_code", answer(400, "invalid_code", 'Send { "code": "<the code Discord gave>" }'));
  const traded = yield* trade(body.value.code, app).pipe(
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
  if (traded.status === "refused")
    return yield* told("discord_refused", answer(401, "discord_refused", "Discord did not sign you in. Try again"));
  const { id, username } = traded.user;
  const now = yield* Clock.currentTimeMillis;
  const signedIn = yield* callPlayer(id, username, now);
  const signIns = yield* SignIns;
  const token = yield* signIns.begin({ ...signedIn, inCall: true }, now);
  const { name, options } = frameCookie(settings.publicOrigin);
  // Drop any prior Leaf session cookie this frame sent so renewals and account switches leave no orphaned session behind.
  const previous = cookieOf(request.headers["cookie"], name);
  if (previous !== "") yield* signIns.end(previous);
  const answered = HttpServerResponse.jsonUnsafe(
    { access_token: traded.token, discord_id: id },
    { headers: { "cache-control": "no-store" } },
  );
  return yield* told("ok", HttpServerResponse.setCookieUnsafe(answered, name, token, options), signedIn.playerId);
});

/**
 * `GET /v1/activity`: the Discord application's client id, for the page's `authorize`, Leaf's own
 * address (`site`), where what is not in a call is, and the Discord account already signed in by
 * the frame's cookie (`discord_id`), or null when there is none, so returning launches keep their
 * session without asking Discord to authorize again.
 */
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
