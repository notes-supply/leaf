/**
 * `GET /plan/<mark>/<seed>/<part>`: a part of the country's plan (`plan.ts`), while the country is
 * open; while it is shut there is no such route. No sign-in: a part holds nothing of any player.
 *
 * - Kept: its bytes, kept by a browser for good (`immutable`, a year): under one mark and seed a part
 *   never changes. Gzipped for a browser that takes gzip (the country's far map, 16 MB as it is,
 *   comes as about 2), each part zipped once off the serving thread and kept so.
 * - Not kept yet: `202`, with `Retry-After` saying in how many seconds to ask again, kept by nobody.
 *   The part is put at the front of the line, so the page is answered at once, never held while it
 *   is worked out (a town's part takes seconds, the base most of a minute).
 * - Any mark, seed or part not this Leaf's: `404`.
 */
import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { CountryPlan } from "./plan.ts";

/** How long a browser keeps a part: a year, as one that never changes. */
const FOR_GOOD = "public, max-age=31536000, immutable";

const zip = promisify(gzip);

/**
 * Whether a browser's `Accept-Encoding` takes gzip: gzip named at a weight above none, or not named
 * and anything (`*`) taken so (RFC 9110, 12.5.3). `gzip;q=0` says "not gzip".
 */
export function takesGzip(header: string): boolean {
  const weights = new Map<string, number>();
  for (const part of header.split(",")) {
    const [name = "", ...params] = part.toLowerCase().split(";");
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    weights.set(name.trim(), q === undefined ? 1 : Number(q.slice(2)));
  }
  const weight = weights.get("gzip") ?? weights.get("x-gzip") ?? weights.get("*") ?? 0;
  return weight > 0;
}

/** The route, where the country's plan is; nothing where it is not. */
export const PlanRoute = Layer.unwrap(
  Effect.gen(function* () {
    const plan = yield* CountryPlan;
    if (plan === null) return Layer.empty;
    /** Each part gzipped, by its path, once asked for so: a part never changes. */
    const zipped = new Map<string, Uint8Array>();
    const gzipped = (key: string, bytes: Uint8Array) =>
      Effect.gen(function* () {
        const kept = zipped.get(key);
        if (kept !== undefined) return kept;
        const made = new Uint8Array(yield* Effect.promise(() => zip(bytes)));
        zipped.set(key, made);
        return made;
      });
    const answer = Effect.gen(function* () {
      const { mark = "", seed = "", part = "" } = yield* HttpRouter.params;
      const takes = (yield* HttpServerRequest.HttpServerRequest).headers["accept-encoding"] ?? "";
      const asked = yield* plan.ask(mark, seed, part);
      switch (asked.is) {
        case "kept":
          return takesGzip(takes)
            ? HttpServerResponse.uint8Array(yield* gzipped(`${mark}/${seed}/${part}`, asked.bytes), {
                contentType: "application/octet-stream",
                headers: { "cache-control": FOR_GOOD, "content-encoding": "gzip", vary: "accept-encoding" },
              })
            : HttpServerResponse.uint8Array(asked.bytes, {
                contentType: "application/octet-stream",
                headers: { "cache-control": FOR_GOOD, vary: "accept-encoding" },
              });
        case "coming":
          return HttpServerResponse.jsonUnsafe(
            {
              code: "plan_part_coming",
              message: `This part of the country is being drawn up. Ask again in ${asked.seconds} seconds.`,
            },
            { status: 202, headers: { "retry-after": String(asked.seconds), "cache-control": "no-store" } },
          );
        case "none":
          return HttpServerResponse.jsonUnsafe(
            { code: "not_found", message: "No such part of the country's plan" },
            { status: 404, headers: { "cache-control": "no-store" } },
          );
      }
    });
    return Layer.effectDiscard(
      Effect.flatMap(HttpRouter.HttpRouter, (router) => router.add("GET", "/plan/:mark/:seed/:part", answer)),
    );
  }),
);
