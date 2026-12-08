import { Clock, Duration, Effect, Layer, Option, Redacted, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import {
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { SqlClient } from "effect/sql";

import { Identities } from "../auth/session.ts";
import { frameCookie, leafCookies, SIGN_IN_MS, SignIns } from "../auth/sign-ins.ts";
import { askBackend, logFailure } from "../backend/failure.ts";
import { AppConfig, fromCall, fromLeafPage } from "../config.ts";
import { LeafRole } from "../discord/roles.ts";
import { discordPlayer } from "../players/link.ts";
import type { Logins } from "../players/logins.ts";
import { DiscordId } from "../wire.ts";

const NONCE_SECONDS = 600;
const REDEEM_WITHIN = Duration.seconds(3);
const PAGE = /^\/play\/[A-Za-z0-9/_-]*$/;
const HOME = "/play/town/";

const Proof = Schema.Struct({
  discord_id: DiscordId,
  username: Schema.String,
  display_name: Schema.String,
  avatar: Schema.NullOr(Schema.String),
  return_to: Schema.String,
  sequoia_member: Schema.NullOr(Schema.Boolean),
});

export function cookieOf(header: string | undefined, name: string): string {
  for (const pair of (header ?? "").split(";")) {
    const at = pair.indexOf("=");
    if (at > 0 && pair.slice(0, at).trim() === name) return pair.slice(at + 1).trim();
  }
  return "";
}

export function cookiesOf(header: string | undefined, name: string): string[] {
  const out: string[] = [];
  for (const pair of (header ?? "").split(/[;,]/)) {
    const at = pair.indexOf("=");
    if (at > 0 && pair.slice(0, at).trim() === name) out.push(pair.slice(at + 1).trim());
  }
  return out;
}

export function cookieCount(header: string | undefined, name: string): number {
  return (header ?? "").split(/[;,]/).filter((pair) => pair.split("=", 1)[0]?.trim() === name).length;
}

const pageOf = (to: string | null, origin: string): string => {
  const page = to === null || !to.startsWith("/") ? null : URL.parse(to, origin);
  return page !== null && page.origin === origin && PAGE.test(page.pathname) && !page.pathname.includes("//")
    ? `${page.pathname}${page.search}`
    : HOME;
};

type Cookie = readonly [name: string, value: string, seconds: number];

const back = (to: string, cookies: readonly Cookie[], secure: boolean) =>
  cookies.reduce(
    (response, [name, value, seconds]) =>
      seconds > 0
        ? HttpServerResponse.setCookieUnsafe(response, name, value, {
            path: "/",
            httpOnly: true,
            sameSite: "lax",
            secure,
            maxAge: Duration.seconds(seconds),
          })
        : HttpServerResponse.expireCookieUnsafe(response, name, { path: "/", secure }),
    HttpServerResponse.redirect(to, { status: 302, headers: { "cache-control": "no-store" } }),
  );

const redeem = Effect.fnUntraced(function* (code: string) {
  const { backendUrl, backendToken } = yield* AppConfig;
  const client = yield* HttpClient.HttpClient;
  return yield* client
    .execute(
      HttpClientRequest.get(new URL(`/internal/leaf/discord-proofs/${encodeURIComponent(code)}`, backendUrl)).pipe(
        HttpClientRequest.bearerToken(backendToken === undefined ? "" : Redacted.value(backendToken)),
        HttpClientRequest.acceptJson,
      ),
    )
    .pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Proof)),
      askBackend("/internal/leaf/discord-proofs", REDEEM_WITHIN),
      Effect.map(Option.some),
      Effect.catchTag("BackendFailure", (failure) =>
        Effect.as(logFailure("A Discord sign-in could not be redeemed", failure), Option.none()),
      ),
    );
});

const begin = Effect.gen(function* () {
  const { gameSignInUrl, publicOrigin } = yield* AppConfig;
  const cookies = leafCookies(publicOrigin);
  const request = yield* HttpServerRequest.HttpServerRequest;
  const query = new URL(request.url, publicOrigin).searchParams;
  const to = pageOf(query.get("to"), publicOrigin);
  const nonce = Buffer.from(yield* (yield* SecureRandom.SecureRandom).randomBytes(18)).toString("base64url");
  const sameOrigin = request.headers["sec-fetch-site"] === "same-origin";
  const role = sameOrigin && query.get("role") === "0" ? "&role=0" : "";
  const returnTo = `${publicOrigin}/v1/game/sign-in/back?to=${encodeURIComponent(to)}&n=${nonce}${role}`;
  return back(
    `${gameSignInUrl}${encodeURIComponent(returnTo)}&allow_unlinked=true`,
    [[cookies.nonce, nonce, NONCE_SECONDS]],
    cookies.secure,
  );
});

const cameBackWebsite = (
  request: HttpServerRequest.HttpServerRequest,
  query: URLSearchParams,
  publicOrigin: string,
  to: string,
  nonceCookie: string,
  secure: boolean,
) =>
  Effect.gen(function* () {
    const forgetNonce: Cookie = [nonceCookie, "", 0];
    // Only a sign-in this browser began says anything, as with a proof: never mutate roles or cookies otherwise.
    const began = cookieOf(request.headers["cookie"], nonceCookie);
    if (began === "" || query.get("n") !== began) return back(to, [forgetNonce], secure);
    const count = cookieCount(request.headers["cookie"], "seq_session");
    // Two `seq_session` cookies mean a stale host-only cookie sits alongside `.seqwawa.com`; never trust either
    // Two `seq_session` cookies mean a stale host-only cookie sits alongside `.seqwawa.com`; never trust either for the role switch.
    if (count > 1) {
      if (query.get("cleaned") !== "1") {
        const retry = new URL(request.url, publicOrigin);
        retry.searchParams.set("cleaned", "1");
        return back(`${retry.pathname}${retry.search}`, [["seq_session", "", 0]], secure);
      }
      return back(to, [forgetNonce], secure);
    }
    const website = count === 1 ? cookieOf(request.headers["cookie"], "seq_session") : "";
    const said = website === "" ? null : yield* (yield* Identities).identify(website);
    if (said?.status === "ok" && said.identity.discord !== null)
      yield* (yield* LeafRole).signedIn(said.identity.discord, query.get("role") !== "0");
    return back(to, [forgetNonce], secure);
  });

const safeToClearDuplicateSeq = (header: string | undefined, discordId: string) =>
  Effect.gen(function* () {
    const seqCookies = cookiesOf(header, "seq_session");
    if (seqCookies.length <= 1) return false;
    const ids = yield* Identities;
    for (const tok of seqCookies) {
      if (tok === "") continue;
      const res = yield* ids.identify(tok);
      if (res.status === "unavailable" || (res.status === "ok" && res.identity.discord !== discordId)) return false;
    }
    return true;
  });

const cameBack = Effect.gen(function* () {
  const { publicOrigin } = yield* AppConfig;
  const { secure, session, nonce: nonceCookie } = leafCookies(publicOrigin);
  const request = yield* HttpServerRequest.HttpServerRequest;
  const query = new URL(request.url, publicOrigin).searchParams;
  const to = pageOf(query.get("to"), publicOrigin);
  const forgetNonce: Cookie = [nonceCookie, "", 0];
  const code = query.get("leaf_discord");
  if (code === null) return yield* cameBackWebsite(request, query, publicOrigin, to, nonceCookie, secure);
  const nonce = cookieOf(request.headers["cookie"], nonceCookie);
  const proof = Option.getOrUndefined(yield* redeem(code));
  const returned = proof === undefined ? null : URL.parse(proof.return_to);
  // The proof must have been asked for by this browser, for this page, from Leaf.
  if (
    proof === undefined ||
    nonce === "" ||
    query.get("n") !== nonce ||
    returned?.origin !== publicOrigin ||
    returned.searchParams.get("n") !== nonce
  ) {
    return back(to, [forgetNonce], secure);
  }
  const now = yield* Clock.currentTimeMillis;
  const sql = yield* SqlClient.SqlClient;
  const playerId = yield* sql.withTransaction(discordPlayer(proof.discord_id, proof.username, now)).pipe(Effect.orDie);
  yield* (yield* LeafRole).signedIn(proof.discord_id, returned.searchParams.get("role") !== "0");
  const token = yield* (yield* SignIns).begin(
    { playerId, discord: proof.discord_id, name: proof.username, member: proof.sequoia_member, inCall: false },
    now,
  );
  const cookies: Cookie[] = [forgetNonce, [session, token, SIGN_IN_MS / 1000]];
  // Clear a duplicate host-only `seq_session` only if none is a live session for another account, or unmasking `.seqwawa.com` would open as that account.
  if (yield* safeToClearDuplicateSeq(request.headers["cookie"], proof.discord_id)) cookies.push(["seq_session", "", 0]);
  return back(to, cookies, secure);
});

const signOut = Effect.gen(function* () {
  const settings = yield* AppConfig;
  const { publicOrigin } = settings;
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (!fromLeafPage(settings, request.headers["origin"])) {
    return HttpServerResponse.jsonUnsafe(
      { code: "bad_origin", message: "Leaf takes this only from its own pages" },
      { status: 403 },
    );
  }
  const { secure, session } = leafCookies(publicOrigin);
  const token = cookieOf(request.headers["cookie"], session);
  if (token !== "") yield* (yield* SignIns).end(token);
  return HttpServerResponse.expireCookieUnsafe(
    HttpServerResponse.empty({ status: 204 }),
    session,
    fromCall(settings, request.headers["origin"]) ? frameCookie(publicOrigin).gone : { path: "/", secure },
  );
});

export const SignInRoutes = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* HttpRouter.HttpRouter;
    const needs = yield* Effect.context<
      | AppConfig
      | SignIns
      | HttpClient.HttpClient
      | SecureRandom.SecureRandom
      | SqlClient.SqlClient
      | Logins
      | LeafRole
      | Identities
    >();
    yield* router.add("GET", "/v1/game/sign-in", Effect.provideContext(begin, needs));
    yield* router.add("GET", "/v1/game/sign-in/back", Effect.provideContext(cameBack, needs));
    yield* router.add("POST", "/v1/game/sign-out", Effect.provideContext(signOut, needs));
  }),
);
