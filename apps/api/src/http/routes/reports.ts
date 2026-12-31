import { type PageError, SLOW_BUCKETS } from "@sequoia-leaf/core/page-errors.ts";
import { Clock, Effect, Metric, Option, Redacted } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Allowance, Allowances } from "../../allowance.ts";
import { LeafApi, SessionCookie } from "../../api/api.ts";
import { BadOrigin } from "../../api/errors.ts";
import { frameDetail, type SlowFrame } from "../../api/schemas.ts";
import { Identities } from "../../auth/session.ts";
import { leafCookies, SignIns } from "../../auth/sign-ins.ts";
import { AppConfig, fromLeafPage } from "../../config.ts";
import {
  pageErrors,
  pageErrorsDropped,
  pageFrameDetailsDropped,
  pageFrames,
  pageFramesDropped,
  pageSlowFrames,
  pageWatchedSeconds,
  worldNowhere,
} from "../../metrics.ts";
import { cookieOf } from "../sign-in.ts";
import { sessionCookies } from "./middleware.ts";

/** How many reports of one sort a player's pages may make: ten a minute. Pages not signed in share one such allowance. */
const PER_PLAYER = { rate: 10 / 60, burst: 10 } as const;
/** How many reports of one sort Leaf keeps from everybody together: sixty a minute. */
const OVERALL = { rate: 1, burst: 60 } as const;
/** How many players' allowances are kept before those filled up again are let go. */
const KEPT = 1000;

/** Errors and frame tallies each have allowances of their own, so a page's tallies never cost it an error report. */
const allowances = (now: number) => ({
  overall: new Allowance(OVERALL, now),
  players: new Allowances([PER_PLAYER], KEPT),
});

/** Counts a report let go of past an allowance of its sort. */
const drop = (kind: string, limit: "player" | "overall") =>
  Metric.update((kind === "slow" || kind === "memory" ? pageFramesDropped : pageErrorsDropped)({ limit }), 1);

const logFrames = Effect.fnUntraced(function* ({ works, ...payload }: SlowFrame, player: string | null) {
  const labels = { page: payload.page, browser: payload.browser };
  for (const bucket of SLOW_BUCKETS) {
    yield* Metric.update(pageSlowFrames({ ...labels, bucket: String(bucket) }), payload.slow[bucket]);
  }
  yield* Metric.update(pageWatchedSeconds(labels), payload.watchedSeconds);
  yield* Metric.update(pageFrames(labels), payload.frames);
  const detail = frameDetail(payload, works);
  if (detail.detailDropped) yield* Metric.update(pageFrameDetailsDropped, 1);
  const log = payload.slow[250] > 0 ? Effect.logWarning : Effect.logInfo;
  yield* log("page_slow").pipe(Effect.annotateLogs({ player, ...payload, ...detail }));
});

/**
 * A page's report of a failure, as a warning (`page_error`); but how greeting Discord went in a call,
 * from before anyone signed in, as one of the call's steps (`call_trouble`, beside `call_entry`, `call_sign_in`).
 */
const logError = ({ kind, message, stack, ...page }: PageError, player: string | null) =>
  kind === "call"
    ? Effect.logInfo("call_trouble").pipe(Effect.annotateLogs({ player, ...page, trouble: message }))
    : Effect.logWarning("page_error").pipe(Effect.annotateLogs({ player, ...page, kind, message, stack }));

// Open tabs from before the field kind still send these measurements as
// errors. The floor's actual failure has the same prefix but no compile tally.
const oldMeasurement = (p: PageError): boolean =>
  p.page === "works" &&
  p.kind === "error" &&
  !p.stack &&
  /^(?:Works view (?:fine|art): |Works floor: [^;]+; parallel compile (?:yes|no); )/.test(p.message);

/** Reports from Leaf's own pages, capped by sort, whether the player has signed in or not. */
export const GameReportsHandlers = HttpApiBuilder.group(LeafApi, "gameReports", (handlers) =>
  Effect.gen(function* () {
    const identities = yield* Identities;
    const signIns = yield* SignIns;
    const settings = yield* AppConfig;
    const leafSession = leafCookies(settings.publicOrigin).session;
    const cookie = HttpApiBuilder.securityDecode(SessionCookie);
    const started = yield* Clock.currentTimeMillis;
    const limits = { errors: allowances(started), frames: allowances(started) };
    // Shown at 0 from the start: Prometheus' `increase` never counts a series' first sample, so one born at 1 reads 0.
    yield* Metric.update(worldNowhere({ page: "works" }), 0);
    yield* Metric.update(pageFrameDetailsDropped, 0);
    return handlers.handle("pageError", ({ payload }) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (!fromLeafPage(settings, request.headers["origin"])) {
          return yield* new BadOrigin({ code: "bad_origin", message: "Leaf takes this only from its own pages" });
        }
        // Counted against everybody's allowance before the session is asked about, so that reports
        // with made-up sessions ask the backend no more often than that.
        const now = yield* Clock.currentTimeMillis;
        const limit = payload.kind === "slow" || payload.kind === "memory" ? limits.frames : limits.errors;
        if (!limit.overall.take(now)) return yield* drop(payload.kind, "overall");
        // With two session cookies, neither is believed (`sessionChecks`): the report is nobody's.
        const token = sessionCookies(request.headers["cookie"]) === 1 ? Redacted.value(yield* cookie) : "";
        const who = token === "" ? null : yield* identities.identify(token);
        // Signed in with Discord alone, as in a call: Leaf's own session says who.
        const leaf = token === "" ? cookieOf(request.headers["cookie"], leafSession) : "";
        const signedIn = leaf === "" ? Option.none() : yield* signIns.identify(leaf, now);
        const player = who?.status === "ok" ? who.identity.playerId : (Option.getOrNull(signedIn)?.playerId ?? null);
        if (!limit.players.take(player ?? "", now, [1])) return yield* drop(payload.kind, "player");
        if (payload.kind === "call_open") return yield* Effect.logInfo("call_open").pipe(Effect.annotateLogs(payload));
        if (payload.kind === "slow") return yield* logFrames(payload, player);
        if (payload.kind === "memory")
          return yield* Effect.logInfo("page_memory").pipe(Effect.annotateLogs({ player, ...payload }));
        if (payload.kind === "nowhere") return yield* Metric.update(worldNowhere({ page: payload.page }), 1);
        if (payload.kind === "field" || (payload.kind === "error" && oldMeasurement(payload)))
          return yield* Effect.logInfo("page_report").pipe(Effect.annotateLogs({ player, ...payload }));
        yield* Metric.update(pageErrors({ page: payload.page, kind: payload.kind }), 1);
        if (payload.kind === "freeze")
          return yield* Effect.logWarning("page_freeze").pipe(Effect.annotateLogs(payload));
        yield* logError(payload, player);
      }),
    );
  }),
);
