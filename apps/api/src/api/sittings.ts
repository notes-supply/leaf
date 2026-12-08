import { Schema } from "effect";

import { Purse } from "./schemas.ts";

const Time = Schema.String;

const Member = Schema.Struct({ id: Schema.String, name: Schema.String });

export const SittingsListed = Schema.Struct({
  now: Time,
  open: Schema.Array(
    Schema.Struct({ id: Schema.String, by: Member, sat: Schema.Number, closes: Time, starts: Schema.NullOr(Time) }),
  ),
  yours: Schema.NullOr(Schema.String),
});

export const SittingShown = Schema.Struct({
  id: Schema.String,
  rev: Schema.Number,
  now: Time,
  state: Schema.Unknown,
  purse: Purse,
});

const SittingUnchanged = Schema.Struct({
  id: Schema.String,
  rev: Schema.Number,
  now: Time,
  unchanged: Schema.Literal(true),
});

export const SittingRead = Schema.Union([SittingUnchanged, SittingShown]);

const SittingResult = Schema.Union([
  Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
  Schema.Struct({ id: Schema.String, refused: Schema.String, why: Schema.String }),
]);

export const SittingPlayed = Schema.Struct({ ...SittingShown.fields, results: Schema.Array(SittingResult) });

export const SittingRecord = Schema.Struct({ played: Schema.Number, won: Schema.Number, top_four: Schema.Number });

export const OpenBody = Schema.Struct({ player: Schema.String });

export const CallBody = Schema.Struct({
  player: Schema.String,
  instance: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.:-]{1,128}$/)),
});

const answer = <const Codes extends readonly [string, ...string[]]>(...codes: Codes) => ({
  code: Schema.Literals(codes),
  message: Schema.String,
});

export class SittingMissing extends Schema.Error<SittingMissing>("SittingMissing")(answer("no_such_sitting"), {
  httpApiStatus: 404,
}) {}

export class CallUnchecked extends Schema.Error<CallUnchecked>("CallUnchecked")(answer("call_unchecked"), {
  httpApiStatus: 503,
}) {}

// A sitting a newer Leaf stored, as one runs beside this one in a deploy: nothing was done, and it is left as it is.
export class SittingUpdating extends Schema.Error<SittingUpdating>("SittingUpdating")(answer("sitting_updating"), {
  httpApiStatus: 503,
}) {}

export class SittingRefused extends Schema.Error<SittingRefused>("SittingRefused")(
  answer("seated_elsewhere", "sittings_full", "table_started", "not_in_call"),
  { httpApiStatus: 409 },
) {}
