/**
 * The play server's routes for the Works' page in the country: the site a member's yard was last
 * placed on (`stage-site.ts`). A town's sites' lands are Leaf's own route (`country/natural.ts`).
 */
import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { lastPlaced } from "./stage-site.ts";

/** The country's routes: `asking` says who a request is from. */
export const countryRoutes = (asking: (request: HttpServerRequest.HttpServerRequest) => { readonly id: string }) =>
  HttpRouter.add(
    "GET",
    "/test/play/works/site",
    Effect.gen(function* () {
      const site = lastPlaced.get(asking(yield* HttpServerRequest.HttpServerRequest).id);
      return site === undefined ? HttpServerResponse.empty({ status: 404 }) : HttpServerResponse.jsonUnsafe(site);
    }),
  );
