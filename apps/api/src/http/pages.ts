import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { BunHttpServer } from "@effect/platform-bun";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerError, HttpServerRequest, HttpServerResponse, HttpStaticServer } from "effect/http";

import { AppConfig } from "../config.ts";

/** What every page may do, whoever frames it. */
const OWN = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "frame-src 'self'",
];
const REST = ["connect-src 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"];

/**
 * What the game's pages may do: load and frame only what Leaf serves, talk only
 * to Leaf, and be framed only by Leaf's own pages. Their styles are partly
 * inline, their pictures are partly drawn in the page, and their font is
 * built into their styles as a `data:` address. A `<base>` may point only at
 * Leaf, a form may be sent only to Leaf, and no plugin content loads: none of
 * these falls back to `default-src`.
 */
export const PAGE_POLICY = [...OWN, "frame-ancestors 'self'", ...REST].join("; ");

/**
 * A page of Leaf in a Discord call: as every page, but with no rule on who frames it. Discord's
 * phone apps frame an Activity from a page with no origin of its own (its SDK takes messages from
 * the origin `null`), which no `frame-ancestors` list can name: with one, the phone shows a grey
 * frame and the page never runs. Nothing is lost by it: a site that frames this page gets it signed
 * out (Leaf's own cookie is not sent to another site's frame, and the frame's own cookie is kept
 * per site), and only Discord's client can answer the sign-in it asks for. Inside Discord `'self'`
 * is Discord's proxy for Leaf (`<client id>.discordsays.com`), which every request of the page goes
 * through; the town frames a game there as it does at Leaf's own address.
 */
export const CALL_PAGE_POLICY = [...OWN, ...REST].join("; ");

/** Where the game's pages are: the town, and the games it shows in its frame. */
const PAGES = "/play/";

/**
 * Whether a request is a page opened as part of a Discord launch: its query names the frame and the
 * launch, as Discord's every launch does (and its SDK needs to start), and as Leaf's own pages
 * carry it from page to page inside the call (the kit's `withLaunch`).
 *
 * Anyone can write such a query, so any site can frame a page with one. That is #318's call, and it
 * gives a framing site nothing: the page there is signed out (Leaf's own cookie is `SameSite=Lax`,
 * not sent to another site's frame, and a call's cookie is partitioned by the site framing it), and
 * only Discord's client can answer the sign-in the page asks for. Discord's phone app frames from a
 * page with no origin, which no `frame-ancestors` list could name.
 */
const launchedByDiscord = (query: URLSearchParams): boolean =>
  (query.get("frame_id") ?? "") !== "" && (query.get("instance_id") ?? "") !== "";

/**
 * The policy a page is served with, chosen by its address alone: a page opened as part of a launch
 * gets `CALL_PAGE_POLICY`, every other page `PAGE_POLICY`, framed by Leaf's own pages alone.
 */
export function policyOf(url: string): string {
  const at = new URL(url, "http://leaf.invalid");
  return at.pathname.startsWith(PAGES) && launchedByDiscord(at.searchParams) ? CALL_PAGE_POLICY : PAGE_POLICY;
}

/**
 * A file whose name carries a hash of what it holds, as `bun build` names a page's script and styles,
 * each part of a page built in parts, and the font they take in: `index-meamkakx.js`,
 * `main-yxtpzszz.js`, `inter-variable-fxjyg8gv.woff2`. Of the pages' files, only each page's
 * `index.html` and the guard (`guard.js`) keep a name of their own. The kinds are named, so a file
 * whose own name ends in a dash and eight letters (`yard-settings.json`) is not kept a year by mistake.
 */
const HASHED = /\/[\w.-]+-[0-9a-z]{8}\.(?:js|css|woff2)$/;

/**
 * Hashed files never change under their name; anything else is asked about
 * again each time, decided by the path alone (a query names no other file).
 * A failure is never kept: while Leaf is updating, the Leaf going away has no
 * file the new pages name, and a browser keeping that 404 for a year would
 * open the page without it until then.
 */
function cacheControl(url: string, status: number): string {
  if (status >= 400) return "no-store";
  const [path = ""] = url.split("?", 1);
  return HASHED.test(path) ? "public, max-age=31536000, immutable" : "no-cache";
}

const notFound = HttpServerResponse.jsonUnsafe({ code: "not_found", message: "No such route" }, { status: 404 });
const failed = HttpServerResponse.jsonUnsafe(
  { code: "internal_error", message: "Something went wrong" },
  { status: 500 },
);

/** The town's page, where Leaf opens on the website and in a Discord call alike. */
const TOWN_PAGE = "/play/town/";

/** The words of Discord's launch query, by name: the log of a launch names which came, never what they said. */
const LAUNCH_WORDS = ["frame_id", "instance_id", "platform", "guild_id", "channel_id", "location_id", "launch_id"];

/** A version of Discord's app as a phone's launch names it (`250.17`), and nothing longer or odder. */
const APP_VERSION = /^[\w.() -]{1,32}$/;

/**
 * The log line for Discord opening `/` (`call_entry`): whether it was a whole launch, which of its
 * words came, the platform (`desktop` or `mobile`, else `other`), and the version of Discord's app a
 * phone launched from (`mobile_app_version`; `none` when not said, as from a desktop, `other` when
 * not a version). A phone's launch that goes no further shows how far it got from this and the lines
 * after it (`call_page`, `call_sign_in`, `call_seat`), and whether its Discord is an old one. Nothing
 * is logged for a `/` with none of Discord's words.
 */
const logEntry = (query: URLSearchParams) => {
  const came = LAUNCH_WORDS.filter((word) => query.has(word));
  if (came.length === 0) return Effect.void;
  const platform = query.get("platform");
  const app = query.get("mobile_app_version");
  return Effect.logInfo("call_entry").pipe(
    Effect.annotateLogs({
      launched: launchedByDiscord(query),
      words: came.join(","),
      platform: platform === "desktop" || platform === "mobile" ? platform : platform === null ? "none" : "other",
      discordVersion: app === null ? "none" : APP_VERSION.test(app) ? app : "other",
    }),
  );
};

/** The log line for a page of Leaf served as part of a launch (`call_page`): which page, and how it was answered. */
const logPage = (url: string, status: number) => {
  const { pathname, searchParams } = new URL(url, "http://leaf.invalid");
  if (!launchedByDiscord(searchParams) || !pathname.startsWith(PAGES) || HASHED.test(pathname)) return Effect.void;
  return Effect.logInfo("call_page").pipe(Effect.annotateLogs({ page: pathname, status }));
};

/** Text made safe to sit inside an HTML attribute. */
const attribute = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/**
 * What `/` answers Discord's launch with: a page that sends the browser on to the town itself, with
 * the query re-encoded. Not a redirect: Discord's proxy follows a redirect on its own server and serves
 * the town's page at `/`, where the page's own relative addresses (`./index-….js`, `../guard.js`) find
 * nothing, so the frame stays grey. A refresh is the browser's own step, so the town's page loads at
 * its own address. It needs no script (Discord's proxy allows none but its own).
 */
export const entryPage = (query: URLSearchParams): string => {
  const to = attribute(`${TOWN_PAGE}?${new URLSearchParams(query).toString()}`);
  // No referrer: Discord's SDK on the town answers the address the town came from, which must not be this one.
  return `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0; url=${to}"><title>Leaf</title><a href="${to}">Leaf</a>`;
};

/**
 * `GET /`: the town; opened by Discord in a call, a page that goes on to the town with Discord's query
 * (the page reads the frame and the launch from it, and carries them on). Discord maps its proxy's `/`
 * to Leaf's.
 */
const entry = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const { searchParams } = new URL(request.url, "http://leaf.invalid");
  yield* logEntry(searchParams);
  if (!launchedByDiscord(searchParams)) return HttpServerResponse.redirect(TOWN_PAGE, { status: 302 });
  return HttpServerResponse.text(entryPage(searchParams), {
    contentType: "text/html; charset=utf-8",
    headers: { "content-security-policy": CALL_PAGE_POLICY, "cache-control": "no-store" },
  });
});

/** A page's file a browser may be sent gzipped: its script, styles, page and maps, not a font or picture already packed. */
const PACKS = /(\.(js|css|html|json|svg|map|txt)|\/)$/;
/** Smaller than this, a file goes as it is, as production's proxy sends it (Traefik's `compress`, 1,024 bytes). */
const PACK_FROM = 1_024;
const zip = promisify(gzip);
/** Each page's file gzipped once (by its path and its tag): what a play server sends it as every time after. */
const PACKED = new Map<string, Uint8Array>();

/**
 * Whether a request's `Accept-Encoding` takes gzip: named (or `*`, where gzip is not named) with a q
 * above 0, a q unread counting as none; any case, spaces anywhere.
 */
const takesGzip = (accept: string): boolean => {
  const q = new Map(
    accept.split(",").map((token): [string, number] => {
      const [name = "", ...params] = token.split(";").map((p) => p.replace(/\s/g, "").toLowerCase());
      const given = params.find((p) => p.startsWith("q="));
      return [name, given === undefined ? 1 : Number(given.slice(2))];
    }),
  );
  return (q.get("gzip") ?? q.get("*") ?? 0) > 0;
};

/**
 * A page's file as production's proxy sends it (`gzipPages`, the play server's alone): gzipped to a
 * browser that takes gzip, where it is a file that packs and is at least `PACK_FROM` bytes; as it is
 * otherwise. Gzipped once a file and tag, off the serving thread (`zlib`'s pool).
 */
const packed = (request: HttpServerRequest.HttpServerRequest, response: HttpServerResponse.HttpServerResponse) =>
  Effect.gen(function* () {
    const path = new URL(request.url, "http://leaf.invalid").pathname;
    const sent = HttpServerResponse.toWeb(response);
    const size = Number(sent.headers.get("content-length") ?? Number.NaN);
    const takes = takesGzip(request.headers["accept-encoding"] ?? "");
    if (request.method !== "GET" || response.status !== 200 || !takes || !PACKS.test(path) || !(size >= PACK_FROM))
      return response;
    const key = `${path}|${sent.headers.get("etag") ?? sent.headers.get("last-modified") ?? size}`;
    const had = PACKED.get(key);
    const bytes = had ?? (yield* Effect.promise(async () => new Uint8Array(await zip(await sent.bytes()))));
    PACKED.set(key, bytes);
    const headers = Object.fromEntries(
      [...sent.headers].filter(([k]) => k !== "content-length" && k !== "content-type"),
    );
    return HttpServerResponse.uint8Array(bytes, {
      contentType: sent.headers.get("content-type") ?? undefined,
      headers: { ...headers, "content-encoding": "gzip", vary: "accept-encoding" },
    });
  });

/** The game's pages under `/play`, from the directory `root`, with `GET /` sent to the town (`entry`). */
const pagesFrom = (root: string, gzipPages: boolean) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const router = yield* HttpRouter.HttpRouter;
      const files = yield* HttpStaticServer.make({ root, index: "index.html" });
      const served = Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (request.method !== "GET" && request.method !== "HEAD") return notFound;
        const response = yield* files.pipe(
          Effect.catch((error) =>
            error.reason instanceof HttpServerError.RouteNotFound
              ? Effect.succeed(notFound)
              : Effect.logError("A page could not be served", error).pipe(Effect.as(failed)),
          ),
        );
        yield* logPage(request.originalUrl, response.status);
        return HttpServerResponse.setHeaders(gzipPages ? yield* packed(request, response) : response, {
          "content-security-policy": policyOf(request.originalUrl),
          "cache-control": cacheControl(request.url, response.status),
        });
      });
      // GET, and HEAD as GET with no body: a door in town asks whether its game's page is there before it opens it.
      yield* router.prefixed("/play").add("*", "/*", served);
      yield* router.add("GET", "/", entry);
    }),
  ).pipe(Layer.provide(BunHttpServer.layerHttpServices));

/** The game's pages, when `PUBLIC_DIR` names where they are; otherwise neither `/play` nor `/` exists. */
export const Pages = Layer.unwrap(
  Effect.gen(function* () {
    const { publicDir, gzipPages } = yield* AppConfig;
    return publicDir === undefined ? Layer.empty : pagesFrom(publicDir, gzipPages);
  }),
);
