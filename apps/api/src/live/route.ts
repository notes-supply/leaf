import { LIVE_OLDEST, LIVE_PATH, LIVE_VERSION, readDevice, roomKind } from "@sequoia-leaf/core";
import { Clock, Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { BadOrigin, Unauthorized } from "../api/errors.ts";
import { countRequest, since } from "../http/observe.ts";
import { sessionChecks } from "../http/routes/middleware.ts";
import { Live } from "./live.ts";

const answer = (status: number, code: string, message: string) =>
  HttpServerResponse.jsonUnsafe({ code, message }, { status, headers: { "cache-control": "no-store" } });

export const LiveRoute = Layer.unwrap(
  Effect.gen(function* () {
    const checks = yield* sessionChecks;
    const live = yield* Live;
    const handler = Effect.gen(function* () {
      const began = yield* Clock.clockWith((clock) => clock.monotonicTimeNanos);
      const counted = (status: number, bytes: number | null = 0) =>
        Effect.flatMap(since(began), (seconds) => countRequest("GET", LIVE_PATH, status, seconds, bytes));
      let player: string | null = null;
      const refuse = (status: number, code: string, message: string) =>
        Effect.gen(function* () {
          yield* live.refused(code);
          const response = answer(status, code, message);
          yield* counted(status, "contentLength" in response.body ? (response.body.contentLength ?? null) : null);
          yield* Effect.logWarning("live_refused").pipe(Effect.annotateLogs({ code, status, player }));
          return response;
        });
      return yield* Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const query = new URL(request.url, "http://leaf").searchParams;
        const speaks = Number(query.get("v"));
        if (!Number.isInteger(speaks) || speaks < LIVE_OLDEST || speaks > LIVE_VERSION) {
          return yield* refuse(
            400,
            "unsupported_version",
            `Leaf speaks versions ${LIVE_OLDEST} to ${LIVE_VERSION} of the live connection`,
          );
        }
        const kindName = query.get("room") ?? "";
        if (roomKind(kindName) === undefined) return yield* refuse(400, "unknown_room", "There is no such room");
        if (request.headers["upgrade"]?.toLowerCase() !== "websocket") {
          return yield* refuse(400, "not_websocket", "Open this as a WebSocket");
        }
        const identity = yield* checks.upgrade;
        player = identity.playerId;
        const expectedPlayer = query.get("player");
        if (expectedPlayer !== null && expectedPlayer !== "" && identity.playerId !== expectedPlayer) {
          return yield* refuse(401, "unauthorized", "Your session belongs to another player. Sign in again");
        }
        const asked = yield* Effect.context<
          HttpServerRequest.HttpServerRequest | HttpServerRequest.ParsedSearchParams
        >();
        const session = checks.upgrade.pipe(
          Effect.map((again) => again.playerId === identity.playerId),
          Effect.catch((e) => Effect.succeed(!(e instanceof Unauthorized))),
          Effect.provideContext(asked),
        );
        const upgrade = Effect.tap(request.upgrade, () => counted(101));
        const opened = yield* live.open(identity, kindName, upgrade, session, {
          device: readDevice(query.get("device")),
          speaks,
        });
        if (opened === "full") return yield* refuse(503, "live_full", "Live is full just now. Try again shortly");
        if (opened === "busy") return yield* refuse(429, "slow_down", "Opened too often. Try again in a little while");
        if (opened === "stopping") return yield* refuse(503, "restarting", "Leaf is restarting. Try again in a moment");
        return HttpServerResponse.empty();
      }).pipe(
        Effect.catch((e) =>
          refuse(e instanceof Unauthorized ? 401 : e instanceof BadOrigin ? 403 : 503, e.code, e.message),
        ),
      );
    });
    return HttpRouter.add("GET", LIVE_PATH, handler);
  }),
);
