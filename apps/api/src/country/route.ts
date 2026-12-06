/**
 * `GET /plan/<mark>/<seed>/<part>`: a part of the country's plan (`plan.ts`), while the country is
 * open; while it is shut there is no such route. No sign-in: a part holds nothing of any player.
 *
 * - Kept: its bytes, kept by a browser for good (`immutable`, a year): under one mark and seed a part
 *   never changes. Not compressed, as none of Leaf's other files is.
 * - Not kept yet: `202`, with `Retry-After` saying in how many seconds to ask again, kept by nobody.
 *   The part is put at the front of the line, so the page is answered at once, never held while it
 *   is worked out (a town's part takes seconds, the base most of a minute).
 * - Any mark, seed or part not this Leaf's: `404`.
 */
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { CountryPlan } from "./plan.ts";

/** How long a browser keeps a part: a year, as one that never changes. */
const FOR_GOOD = "public, max-age=31536000, immutable";

/** The route, where the country's plan is; nothing where it is not. */
export const PlanRoute = Layer.unwrap(
  Effect.gen(function* () {
    const plan = yield* CountryPlan;
    if (plan === null) return Layer.empty;
    const answer = Effect.gen(function* () {
      const { mark = "", seed = "", part = "" } = yield* HttpRouter.params;
      const asked = yield* plan.ask(mark, seed, part);
      switch (asked.is) {
        case "kept":
          return HttpServerResponse.uint8Array(asked.bytes, {
            contentType: "application/octet-stream",
            headers: { "cache-control": FOR_GOOD },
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
