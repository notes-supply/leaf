/**
 * `GET /land/<id>`: a land record (`lands.ts`), its text as Leaf keeps it, for a page to read a yard
 * that stands on it (`docs/COUNTRY.md` 7.4). No sign-in: a land holds nothing of any player.
 *
 * - Kept: its text, kept by a browser for good (`immutable`, a year), as it is named by its own hash
 *   and never changes.
 * - Any id Leaf does not have: `404`, kept by nobody. While the country is shut the table is empty,
 *   so every id is one.
 */
import { landPath } from "@sequoia-leaf/core";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { LandRecords } from "./lands.ts";

/** How long a browser keeps a record: a year, as one that never changes. */
const FOR_GOOD = "public, max-age=31536000, immutable";

export const LandRoute = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* HttpRouter.HttpRouter;
    const lands = yield* LandRecords;
    const answer = Effect.gen(function* () {
      const { id = "" } = yield* HttpRouter.params;
      const named = yield* lands.named([id]);
      const text = "records" in named ? named.records.get(id) : undefined;
      if (text === undefined)
        return HttpServerResponse.jsonUnsafe(
          { code: "not_found", message: "No such land" },
          { status: 404, headers: { "cache-control": "no-store" } },
        );
      return HttpServerResponse.text(text, {
        contentType: "application/json",
        headers: { "cache-control": FOR_GOOD },
      });
    });
    yield* router.add("GET", landPath(":id"), answer);
  }),
);
