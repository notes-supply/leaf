import { advance } from "@sequoia-leaf/raid/sitting/clock.ts";
import { decodeSitting } from "@sequoia-leaf/raid/sitting/keep.ts";
import type { Sitting } from "@sequoia-leaf/raid/sitting/sitting.ts";
import { Clock, Data, Effect, Option } from "effect";

import type { CallMembers } from "./members.ts";
import type { Batch, Caller, Create, Jobs, Opening, Parts } from "./service.ts";
import { Lost } from "./writes.ts";

export type Joining =
  | Exclude<Opening, { readonly status: "taken" }>
  | { readonly status: "started" }
  | { readonly status: "updating" }
  | { readonly status: "not_in_call" }
  | { readonly status: "unchecked" };

export type Barred = "not_in_call" | "unchecked";

const TRIES = 3;

class Undone extends Data.TaggedError("Undone")<{ readonly joining: Joining | { readonly status: "taken" } }> {}

interface Plan {
  readonly status: "go";
  readonly to: string | null;
  readonly leaving: string | null;
}

const isAt = (t: Sitting, player: string): boolean =>
  t.stage.at === "open"
    ? t.stage.sat.some((m) => m.id === player)
    : t.seats.some((seat) => seat.who.is === "member" && seat.who.id === player);

const hex = (n: number): string => n.toString(16).padStart(8, "0");

export const afterRefusedSit = (code: string): "taken" | "seated_elsewhere" | "started" =>
  code === "table_over" || code === "seated" ? "taken" : code === "seated_elsewhere" ? "seated_elsewhere" : "started";
const isId = (id: string | null): id is string => id !== null;

// Whether a caller may sit at a launch's sitting: only someone Discord has in the call, never on the page's word.
export const admitOf =
  (members: CallMembers["Service"]) =>
  (caller: Caller, instance: string): Effect.Effect<Barred | null> =>
    caller.discord === null
      ? Effect.succeed("not_in_call")
      : Effect.map(members.check(instance, { playerId: caller.playerId, discord: caller.discord }), (said) =>
          said === "in" ? null : said === "out" ? "not_in_call" : "unchecked",
        );

interface Steps {
  readonly batch: Batch;
  readonly create: Create;
  readonly admit: ReturnType<typeof admitOf>;
  readonly tooSoon: (caller: Caller, now: number) => Effect.Effect<boolean>;
}

const stageAt = (store: Parts["store"], id: string, now: number) =>
  Effect.map(store.read(id), (row) => {
    const t = Option.isSome(row) ? decodeSitting(row.value.state) : null;
    return t === null ? null : advance(t, now).stage.at;
  });

function plansOf({ store }: Parts, { bring, shown, freeUp }: Jobs, { tooSoon }: Steps) {
  const toward = (caller: Caller, instance: string) =>
    Effect.gen(function* () {
      const at = Option.getOrNull(yield* store.callAt(instance));
      if (at === null) return null;
      const brought = yield* bring(at);
      if (brought === "updating") return { status: "updating" } satisfies Joining;
      if (typeof brought === "string" || brought.sitting.stage.at === "over") return null;
      if (isAt(brought.sitting, caller.playerId)) {
        const seen = yield* shown(at, brought.rev, brought.now, brought.sitting, caller.playerId);
        return { status: "shown", ...seen } satisfies Joining;
      }
      return brought.sitting.stage.at === "open" ? at : ({ status: "started" } satisfies Joining);
    });

  return (caller: Caller, instance: string) =>
    Effect.gen(function* () {
      const to = yield* toward(caller, instance);
      if (to !== null && typeof to !== "string") return to;
      yield* freeUp(caller.playerId, to);
      const now = yield* Clock.currentTimeMillis;
      const seat = Option.getOrNull(yield* store.seatOf(caller.playerId));
      const leaving = seat !== null && seat !== to ? seat : null;
      const leavable =
        leaving === null ||
        (Option.isSome(yield* store.callOf(leaving)) && (yield* stageAt(store, leaving, now)) === "open");
      if (!leavable) return { status: "seated_elsewhere" } satisfies Joining;
      if (to === null && (yield* tooSoon(caller, now))) return { status: "too_soon" } satisfies Joining;
      return { status: "go", to, leaving } satisfies Plan;
    });
}

function movesOf({ store, dice, inLane, sql }: Parts, { nameOf }: Jobs, { batch, create }: Steps) {
  const fresh = (what: string) => Effect.map(Effect.all([dice, dice]), ([a, b]) => `call-${what}-${hex(a)}${hex(b)}`);
  // `effect` in the lanes of every sitting in `ids`, always taken in one order, so that two steps never wait on each other.
  const inLanes = <A, E, R>(ids: readonly string[], effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    ids.toSorted().reduceRight<Effect.Effect<A, E, R>>((inner, id) => inLane(id, inner), effect);

  const leave = (caller: Caller, name: string, id: string, now: number) =>
    Effect.gen(function* () {
      const stage = yield* stageAt(store, id, now);
      if (stage !== "open" && stage !== "over") return yield* new Undone({ joining: { status: "seated_elsewhere" } });
      const left = yield* batch(id, caller, name, [{ id: yield* fresh("leave"), command: { do: "leave" } }], now);
      if (left.status !== "done") return yield* new Undone({ joining: { status: "seated_elsewhere" } });
    });

  const sit = (caller: Caller, name: string, id: string, now: number) =>
    Effect.gen(function* () {
      const sat = yield* batch(id, caller, name, [{ id: yield* fresh("sit"), command: { do: "sit" } }], now);
      if (sat.status === "updating") return yield* new Undone({ joining: { status: "updating" } });
      if (sat.status !== "done") return yield* new Undone({ joining: { status: "taken" } });
      const { results, ...seen } = sat;
      const refused = results.find((r) => "refused" in r);
      if (refused === undefined) return { ...seen, status: "shown" } satisfies Joining;
      return yield* new Undone({ joining: { status: afterRefusedSit("refused" in refused ? refused.refused : "") } });
    });

  return (caller: Caller, instance: string, { to, leaving }: Plan) =>
    Effect.gen(function* () {
      const name = yield* nameOf(caller);
      const step = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        if (leaving !== null) yield* leave(caller, name, leaving, now);
        if (to !== null) return yield* sit(caller, name, to, now);
        const opened = yield* create(caller, name, now, instance);
        return opened.status === "shown" ? opened : yield* new Undone({ joining: opened });
      });
      return yield* inLanes([to, leaving].filter(isId), sql.withTransaction(step)).pipe(
        Effect.retry({ while: (error) => error instanceof Lost, times: TRIES - 1 }),
        Effect.catchTag("Undone", ({ joining }) => Effect.succeed(joining)),
        Effect.orDie,
      );
    });
}

export function joinOf(parts: Parts, jobs: Jobs, steps: Steps) {
  const planOf = plansOf(parts, jobs, steps);
  const move = movesOf(parts, jobs, steps);
  return (caller: Caller, instance: string) =>
    Effect.gen(function* () {
      const barred = yield* steps.admit(caller, instance);
      if (barred !== null) return { status: barred } satisfies Joining;
      if (!parts.pace.take(caller.playerId, yield* Clock.currentTimeMillis, [1, 1]))
        return { status: "slow" } satisfies Joining;
      return yield* parts.inLane(
        `call:${instance}`,
        Effect.gen(function* () {
          for (let tries = 0; tries < TRIES; tries++) {
            const plan = yield* planOf(caller, instance);
            if (plan.status !== "go") return plan;
            const moved = yield* move(caller, instance, plan);
            if (moved.status !== "taken") return moved;
          }
          return { status: "slow" } satisfies Joining;
        }),
      );
    });
}
