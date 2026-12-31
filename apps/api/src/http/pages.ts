import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { BunHttpServer } from "@effect/platform-bun";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerError, HttpServerRequest, HttpServerResponse, HttpStaticServer } from "effect/http";

import { AppConfig } from "../config.ts";

const OWN = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "frame-src 'self'",
];
const REST = ["connect-src 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"];

export const PAGE_POLICY = [...OWN, "frame-ancestors 'self'", ...REST].join("; ");

// Discord's phone apps frame an Activity from a page with no origin of its own, which no `frame-ancestors` list can name: with one, the phone shows a grey frame.
export const CALL_PAGE_POLICY = [...OWN, ...REST].join("; ");

const PAGES = "/play/";

const launchedByDiscord = (query: URLSearchParams): boolean =>
  (query.get("frame_id") ?? "") !== "" && (query.get("instance_id") ?? "") !== "";

export function policyOf(url: string): string {
  const at = new URL(url, "http://leaf.invalid");
  return at.pathname.startsWith(PAGES) && launchedByDiscord(at.searchParams) ? CALL_PAGE_POLICY : PAGE_POLICY;
}

const HASHED = /\/[\w.-]+-[0-9a-z]{8}\.(?:js|css|woff2|png)$/;

// A failure is never kept: mid-update the old Leaf has no file the new pages name, and a browser keeping that 404 for a year would open the page without it.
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

const TOWN_PAGE = "/play/town/";

// The words of Discord's launch query, by name: the log of a launch names which came, never what they said.
const LAUNCH_WORDS = ["frame_id", "instance_id", "platform", "guild_id", "channel_id", "location_id", "launch_id"];

const APP_VERSION = /^[\w.() -]{1,32}$/;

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

const logPage = (url: string, status: number) => {
  const { pathname, searchParams } = new URL(url, "http://leaf.invalid");
  if (!launchedByDiscord(searchParams) || !pathname.startsWith(PAGES) || HASHED.test(pathname)) return Effect.void;
  return Effect.logInfo("call_page").pipe(Effect.annotateLogs({ page: pathname, status }));
};

const attribute = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

export const entryPage = (query: URLSearchParams): string => {
  const to = attribute(`${TOWN_PAGE}?${new URLSearchParams(query).toString()}`);
  // Discord's SDK on the town answers the address the town came from, which must not be this one.
  return `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0; url=${to}"><title>Leaf</title><a href="${to}">Leaf</a>`;
};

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

const PACKS = /(\.(js|css|html|json|svg|map|txt)|\/)$/;
const PACK_FROM = 1_024;
const zip = promisify(gzip);
const PACKED = new Map<string, Uint8Array>();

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

export const pagesFrom = (root: string, gzipPages: boolean) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const router = yield* HttpRouter.HttpRouter;
      const files = yield* HttpStaticServer.make({ root, index: "index.html" });
      const call = yield* HttpStaticServer.make({ root, index: "call.html" });
      const served = Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (request.method !== "GET" && request.method !== "HEAD") return notFound;
        const at = new URL(request.originalUrl, "http://leaf.invalid");
        const town = at.pathname === TOWN_PAGE && launchedByDiscord(at.searchParams);
        const page = town
          ? call.pipe(
              Effect.catchIf(
                (e) => e.reason instanceof HttpServerError.RouteNotFound,
                () => files,
              ),
            )
          : files;
        const response = yield* page.pipe(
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
      yield* router.prefixed("/play").add("*", "/*", served);
      yield* router.add("GET", "/", entry);
    }),
  ).pipe(Layer.provide(BunHttpServer.layerHttpServices));

export const Pages = Layer.unwrap(
  Effect.gen(function* () {
    const { publicDir, gzipPages } = yield* AppConfig;
    return publicDir === undefined ? Layer.empty : pagesFrom(publicDir, gzipPages);
  }),
);
