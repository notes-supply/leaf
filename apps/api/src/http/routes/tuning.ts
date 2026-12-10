import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { Invalid, Missing } from "../../api/errors.ts";
import { Live } from "../../live/live.ts";
import { type NotTuned, type Tuned, Tuning } from "../../tuning/tuning.ts";
import { staffOnly } from "./admin.ts";
import { iso } from "./shared.ts";

const shown = (t: Tuned) => ({
  name: t.name,
  default: t.byDefault,
  value: t.value,
  rev: t.rev,
  at: t.at === null ? null : iso(t.at),
  by: t.by,
});

const noSuchName = new Missing({ code: "no_such_tuning", message: "There is no data of that name" });

const refused = (no: NotTuned) =>
  no.why === "no_such_name"
    ? noSuchName
    : new Invalid({ code: "invalid_tuning", message: `${no.field}: ${no.message}` });

const staff = Effect.gen(function* () {
  const identity = yield* CurrentIdentity;
  if (!identity.admin) return yield* staffOnly;
  return identity.playerId;
});

export const GameTuningHandlers = HttpApiBuilder.group(LeafApi, "gameTuning", (handlers) =>
  Effect.gen(function* () {
    const tuning = yield* Tuning;
    const live = yield* Live;
    // Every page in a room is told the data changed, and reads it again.
    const told = (t: Tuned) => Effect.as(live.data(t.name, t.rev), shown(t));
    return handlers
      .handle("tunings", () => Effect.as(staff, { tuning: tuning.all().map(shown) }))
      .handle("tune", ({ params, payload }) =>
        Effect.flatMap(staff, (by) =>
          tuning.put(params.name, payload, by).pipe(Effect.mapError(refused), Effect.flatMap(told)),
        ),
      )
      .handle("untune", ({ params }) =>
        Effect.flatMap(staff, (by) =>
          tuning.reset(params.name, by).pipe(Effect.mapError(refused), Effect.flatMap(told)),
        ),
      );
  }),
);
