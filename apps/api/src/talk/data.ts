import { MOST_UNITS, type TalkData } from "@sequoia-leaf/core";
import { Schema } from "effect";

const Positive = Schema.Finite.check(Schema.isGreaterThan(0));
const NotNegative = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0));
const Count = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));
/** A pace: so many a second, and so many at once. */
export const RateSchema = Schema.Struct({ rate: Positive, burst: Count(1, 1000) });

/** The `talk` tuning as staff write it (`PUT /v1/game/admin/tuning/talk`): the whole of it, every field. */
export const TalkSchema: Schema.Codec<TalkData> = Schema.Struct({
  open: Schema.Boolean,
  who: Schema.Literals(["everyone", "members"]),
  most: Count(1, MOST_UNITS),
  pace: RateSchema,
  same: Schema.Struct({ seconds: NotNegative }),
  room: RateSchema,
  hold_at: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  cache: Schema.Struct({ size: Count(0, 1_000_000), hours: NotNegative }),
  day: Schema.Struct({ calls: Count(0, 10_000_000), each: Count(0, 10_000_000) }),
  strikes: Schema.Struct({ count: Count(1, 100), minutes: Positive, mute_minutes: Positive }),
  history: Schema.Struct({ lines: Count(0, 100), minutes: NotNegative }),
  keep_days: Count(1, 3650),
  barred: Schema.Array(Schema.String.check(Schema.isBetweenLength(1, 64))).check(Schema.isMaxLength(1000)),
});
