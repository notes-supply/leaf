import { Cause, Clock, Context, Effect, Exit, Metric, Option, Schema } from "effect";
import { HttpBody, HttpRouter, HttpServerRequest, type HttpServerResponse } from "effect/http";

import { MemoryWatch } from "../memory.ts";
import { httpDuration, httpRequests } from "../metrics.ts";
import { PlayTimes, RequestPlay } from "../play/timing.ts";
import type { OutpostTime } from "../workers/relaying.ts";
import { writerWatch, WriterWindow } from "../writer-watch.ts";

export interface RequestNote {
  land?: OutpostTime;
  defect: Option.Option<unknown>;
}
export const RequestNote = Context.Reference<RequestNote | null>("leaf/RequestNote", { defaultValue: () => null });

const METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"]);
const SLOW_MS = 1000;

export const since = (began: bigint) =>
  Clock.clockWith((clock) => Effect.sync(() => Number(clock.monotonicTimeNanosUnsafe() - began) / 1e9));

export const countRequest = (method: string, route: string, status: number, seconds: number, bytes: number | null) => {
  const labels = { method: METHODS.has(method) ? method : "OTHER", route, status: String(status) };
  return Effect.gen(function* () {
    (yield* MemoryWatch)?.answered(route, bytes);
    yield* Metric.update(httpRequests(labels), 1);
    yield* Metric.update(httpDuration(labels), seconds);
  });
};

const readCode = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ code: Schema.String })));
const codeOf = ({ body }: HttpServerResponse.HttpServerResponse): string | null =>
  "body" in body && body.body instanceof Uint8Array
    ? Option.match(readCode(new TextDecoder().decode(body.body)), {
        onNone: () => null,
        onSome: (said) => (/^[a-z_]{1,64}$/.test(said.code) ? said.code : null),
      })
    : null;

// The lines say the method, route, status, error code and time, never a body, a cookie or a header.
export const Observed = HttpRouter.middleware((httpEffect) =>
  Effect.gen(function* () {
    const clock = yield* Clock.Clock;
    const began = clock.monotonicTimeNanosUnsafe();
    const { method } = yield* HttpServerRequest.HttpServerRequest;
    const { route: matched } = yield* HttpRouter.RouteContext;
    const route = matched.path === "/*" ? "unmatched" : matched.path;
    const note: RequestNote = { defect: Option.none() };
    const play = new PlayTimes(began);
    const writer = new WriterWindow(clock, began);
    const exit = yield* Effect.exit(
      Effect.acquireUseRelease(
        Effect.sync(() => writerWatch.start(writer)),
        () => httpEffect.pipe(Effect.provideService(RequestNote, note), Effect.provideService(RequestPlay, play)),
        () => Effect.sync(() => writerWatch.stop(writer)),
      ),
    );
    if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) return yield* exit;
    const status = Exit.isSuccess(exit) ? exit.value.status : 500;
    const body = Exit.isSuccess(exit) ? exit.value.body : null;
    const bytes =
      method === "HEAD" || body === HttpBody.empty
        ? 0
        : body && "contentLength" in body
          ? (body.contentLength ?? null)
          : null;
    const ended = clock.monotonicTimeNanosUnsafe();
    const seconds = Number(ended - began) / 1e9;
    const slow = seconds * 1000 > SLOW_MS;
    const work = slow ? play.report(ended) : undefined;
    yield* countRequest(method, route, status, seconds, bytes);
    const said = { method, route, status, ms: Math.round(seconds * 1000) };
    if (status >= 500) {
      const code = Exit.isSuccess(exit) ? codeOf(exit.value) : null;
      const why = Exit.isFailure(exit)
        ? exit.cause
        : Option.match(note.defect, { onNone: () => Cause.empty, onSome: Cause.die });
      yield* (status === 500 ? Effect.logError("http_error", why) : Effect.logWarning("http_error", why)).pipe(
        Effect.annotateLogs({ ...said, code }),
      );
    } else if (slow) {
      // Synchronous codec calls and local slices have exact timings, even
      // when the pulse only caught part of the interval. Worker time is separate.
      const writerMaxMs = Math.max(writer.delayMs, work?.codecMaxMs ?? 0, work?.sliceMaxMs ?? 0);
      const writerPartsMs = writer.partsMs;
      yield* Effect.logWarning("http_slow").pipe(
        Effect.annotateLogs({ ...said, writerMaxMs, ...(writerPartsMs && { writerPartsMs }), ...work, ...note.land }),
      );
    }
    return yield* exit;
  }),
);
