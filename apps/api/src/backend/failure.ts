import { type Cause, type Duration, Effect, Match, Schema } from "effect";
import type { HttpClientError } from "effect/http";

export class Unreachable extends Schema.TaggedError<Unreachable>()("Unreachable", {}) {}

export class TimedOut extends Schema.TaggedError<TimedOut>()("TimedOut", {}) {}

export class UnexpectedStatus extends Schema.TaggedError<UnexpectedStatus>()("UnexpectedStatus", {
  status: Schema.Number,
}) {}

export class SchemaMismatch extends Schema.TaggedError<SchemaMismatch>()("SchemaMismatch", {}) {}

export class BackendFailure extends Schema.TaggedError<BackendFailure>()("BackendFailure", {
  route: Schema.String,
  reason: Schema.Union([Unreachable, TimedOut, UnexpectedStatus, SchemaMismatch]),
}) {}

export type Asked = HttpClientError.HttpClientError | Schema.SchemaError | Cause.TimeoutError | UnexpectedStatus;

const reasonOf = (error: Asked): BackendFailure["reason"] =>
  Match.valueTags(error, {
    HttpClientError: ({ reason }) =>
      Match.valueTags(reason, {
        TransportError: () => new Unreachable(),
        EncodeError: () => new Unreachable(),
        InvalidUrlError: () => new Unreachable(),
        StatusCodeError: ({ response }) => new UnexpectedStatus({ status: response.status }),
        DecodeError: () => new SchemaMismatch(),
        EmptyBodyError: () => new SchemaMismatch(),
      }),
    SchemaError: () => new SchemaMismatch(),
    TimeoutError: () => new TimedOut(),
    UnexpectedStatus: (unexpected) => unexpected,
  });

export const askBackend =
  (route: string, within: Duration.Input) =>
  <A, R>(ask: Effect.Effect<A, Asked, R>): Effect.Effect<A, BackendFailure, R> =>
    ask.pipe(
      Effect.timeout(within),
      Effect.mapError((error) => new BackendFailure({ route, reason: reasonOf(error) })),
    );

// Never the request, which carries a session.
export const logFailure = (message: string, failure: BackendFailure) =>
  Effect.logWarning(message).pipe(
    Effect.annotateLogs({
      route: failure.route,
      ...Match.valueTags(failure.reason, {
        Unreachable: () => ({ reason: "unreachable" }),
        TimedOut: () => ({ reason: "timeout" }),
        UnexpectedStatus: ({ status }) => ({ reason: "unexpected_status", status }),
        SchemaMismatch: () => ({ reason: "schema_mismatch" }),
      }),
    }),
  );
