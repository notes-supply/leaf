import { appendFileSync } from "node:fs";

import { Cause, Effect, Exit } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";

import { landWorkers } from "../src/workers/land.ts";
import type { LogLine } from "./support.ts";

const routes = new Set([
  "/v1/game/world/outposts",
  "/v1/game/play/works",
  "/v1/game/world",
  "/v1/game/live",
  "/play/town/",
  "/test/play/works",
  "/test/play/world",
  "/test/play/orders",
  "/test/play/town",
  "/test/play/company",
]);

// Keep the evidence even if the driver kills the server mid-request. Never
// copy the play server's sign-in links, credentials, raw URLs or request data.
export function journeyLog(path: string) {
  const write = (event: string, fields: object) =>
    appendFileSync(path, JSON.stringify({ at: Date.now(), event, ...fields }) + "\n");
  function record({ message, annotations }: LogLine) {
    if (message === "http_slow" || message === "http_error") {
      // Observed logs the route template, never the member or site in the URL.
      const { method, route, status, ms, code, landMs, landWorkerMs } = annotations;
      write(message, { method, route, status, ms, code, landMs, landWorkerMs });
    } else if (typeof message === "string" && message.startsWith("A land worker was ended")) {
      write("worker_close_missing", landWorkers.status());
    }
  }
  // An interrupted request emits no http_slow. Record the start as well
  // as the outcome, so a missing request and a missing reply look different.
  const requests = HttpRouter.middleware(
    (serve) =>
      Effect.gen(function* () {
        const { method, url } = yield* HttpServerRequest.HttpServerRequest;
        const endpoint = url.split("?", 1)[0] ?? "";
        if (!url.startsWith("/v1/") && !routes.has(endpoint)) return yield* serve;
        const route = routes.has(endpoint) ? endpoint : "other";
        const start = performance.now();
        write("request", { method, route });
        return yield* serve.pipe(
          Effect.onExit((exit) =>
            Effect.sync(() => {
              const status = Exit.isSuccess(exit)
                ? exit.value.status
                : Cause.hasInterruptsOnly(exit.cause)
                  ? "interrupted"
                  : "failed";
              write("reply", {
                method,
                route,
                status,
                ms: Math.round(performance.now() - start),
                ...landWorkers.status(),
              });
            }),
          ),
        );
      }),
    { global: true },
  );
  return { record, requests };
}
