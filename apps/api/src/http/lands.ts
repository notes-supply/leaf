/**
 * `GET /land/<id>`: a Works land record (`works_lands`) as Leaf keeps it. The page fetches every record a yard names
 * before it reads the yard (`apps/works/src/lands.ts`), its own and each neighbour's still. No sign-in: a land holds
 * nothing of any player. A record is named by the SHA-256 of its text and never changes, so a browser keeps it for good.
 */
import { landPath } from "@sequoia-leaf/core";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { PlayStore } from "../play/store.ts";

const FOR_GOOD = "public, max-age=31536000, immutable";
const ID = /^[0-9a-f]{64}$/;

export const LandRoute = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* HttpRouter.HttpRouter;
    const store = yield* PlayStore;
    const answer = Effect.gen(function* () {
      const { id = "" } = yield* HttpRouter.params;
      const body = ID.test(id) ? (yield* store.lands([id])).get(id) : undefined;
      if (body === undefined)
        return HttpServerResponse.jsonUnsafe(
          { code: "not_found", message: "No such land" },
          { status: 404, headers: { "cache-control": "no-store" } },
        );
      return HttpServerResponse.text(body, { contentType: "application/json", headers: { "cache-control": FOR_GOOD } });
    });
    yield* router.add("GET", landPath(":id"), answer);
  }),
);
