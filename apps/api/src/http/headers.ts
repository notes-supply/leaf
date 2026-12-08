import { Effect } from "effect";
import { HttpEffect, HttpRouter, HttpServerResponse } from "effect/http";

export const API_POLICY = "default-src 'none'; frame-ancestors 'none'";

export const SafetyHeaders = HttpRouter.middleware(
  (httpEffect) =>
    HttpEffect.withPreResponseHandler(httpEffect, (_request, response) =>
      Effect.succeed(
        HttpServerResponse.setHeaders(response, {
          "x-content-type-options": "nosniff",
          "content-security-policy": response.headers["content-security-policy"] ?? API_POLICY,
        }),
      ),
    ),
  { global: true },
);
