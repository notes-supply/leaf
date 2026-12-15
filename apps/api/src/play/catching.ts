import { catchingSaid, type PlayerId, type WorldGiven } from "@sequoia-leaf/core";
import { deckAt } from "@sequoia-leaf/factory/content/projects.ts";
import { Context, Deferred, Effect, Exit, Metric, Option, Schema } from "effect";

import { playSliceSeconds } from "../metrics.ts";
import { catchupDropped, type Catchups, type Turn } from "./catchup.ts";
import type { Coins } from "./coins.ts";
import { type Bodies, unread } from "./games.ts";
import { failedAway, type Job, type jobTimes, type Lane, onWorkers, type Progress } from "./lanes.ts";
import type { Weighed } from "./slices.ts";
import type { PlayStore, Stored, StoredAt } from "./store.ts";
import type { SliceAsked, Sliced } from "./tending.ts";
import { during } from "./timing.ts";
import { inTurns } from "./turns.ts";
import { NOTHING_DONE, type writer } from "./write.ts";

export interface CatchupPace {
  readonly sliceMs: number;
  readonly answerMs: number;
  readonly waitingMs: number;
}

export const CATCHUP_PACE: CatchupPace = { sliceMs: 250, answerMs: 5000, waitingMs: 10_000 };

export const CatchupPace = Context.Reference<CatchupPace>("leaf/CatchupPace", { defaultValue: () => CATCHUP_PACE });

export interface Behind {
  readonly status: "catching";
  readonly done: number;
  readonly of: number;
  readonly ahead: number;
}

export const waitedOn = (lane: Lane, now: number, waitingMs: number): boolean =>
  now - lane.wanted < waitingMs || lane.jobs.some((job) => job.kind !== "tend" && !job.gone);

const leftOf = (p: Progress): number => {
  const ran = p.at - (p.from ?? p.at);
  return ran <= 0 ? p.worked : ((p.until - p.at) * p.worked) / ran;
};

export interface Means {
  readonly catchups: Catchups | null;
  readonly store: PlayStore["Service"];
  readonly worldFor: (player: PlayerId, at: number, trading: boolean) => Effect.Effect<WorldGiven | null>;
  readonly coins: Coins["Service"];
  readonly write: ReturnType<typeof writer>;
  readonly inSqlite: ReturnType<typeof jobTimes>["inSqlite"];
  readonly coded: ReturnType<typeof jobTimes>["coded"];
  readonly nanos: () => bigint;
  readonly now: () => number;
  readonly pace: CatchupPace;
}

interface Stood {
  readonly rev: number;
  readonly text: string;
  readonly postcard: string | null;
  readonly due: boolean;
}

interface Catch {
  readonly job: Job;
  readonly progress: Progress;
  readonly asking: Omit<SliceAsked, "text" | "postcard" | "due">;
  readonly ids: readonly string[];
  readonly theirs: boolean;
  readonly trading: boolean;
  readonly found: Stored;
}

type Kept = Extract<Sliced, { readonly status: "kept" }>;

const written = (m: Means, c: Catch, stood: Stood, value: Kept) => {
  const { player, played } = c.job.lane;
  const writing = { player, played, rev: stood.rev, made: stood.text, stood: value.stood, guest: c.found.guest };
  return m.inSqlite(c.job, m.write({ ...writing, at: value.at, left: value, done: NOTHING_DONE })).pipe(
    Effect.tapError(() => Metric.update(catchupDropped({ game: played.id }), 1)),
    Effect.map(({ rev }) => rev),
  );
};

const lastKept = (m: Means, c: Catch, stood: Stood, value: Kept, bodies: Bodies | undefined) =>
  Effect.gen(function* () {
    const { lane } = c.job;
    if (!c.theirs && lane.jobs.length === 1) {
      yield* written(m, c, stood, value);
      return true;
    }
    const held = lane.played.reading
      ? yield* inTurns(lane.played.reading(value.text, stood.postcard, bodies), "load", c.job)
      : m.coded(c.job, () => lane.played.read(value.text, stood.postcard, bodies));
    if (held === null) return false;
    const { guest, born, placed } = c.found;
    lane.copy = {
      rev: stood.rev,
      text: stood.text,
      guest,
      born,
      placed,
      at: value.at,
      held,
      unsaved: true,
      stood: value.stood,
    };
    return true;
  });

const progressed = (progress: Progress, value: Kept, ms: number) => {
  progress.slices++;
  progress.worked += ms;
  progress.from ??= value.from?.at ?? null;
  if (value.running !== null) Object.assign(progress, value.running);
};

const targetOf = (m: Means, job: Job, from: number, was: number): number => {
  const now = m.now();
  if (!waitedOn(job.lane, now, m.pace.waitingMs)) return Math.max(from, was);
  const answered = job.lane.jobs.filter((other) => other.kind !== "tend" && (other === job || !other.gone));
  return Math.max(from, was, Math.min(now, ...answered.map((other) => other.at)));
};

const slicesOf = (m: Means, turn: Turn, c: Catch) =>
  Effect.gen(function* () {
    const { job, progress, asking, found } = c;
    let toward = asking.at;
    const first = { rev: found.rev, text: found.state, postcard: found.postcard, due: found.dueAt !== null };
    let initial: Kept["stood"] | undefined;
    for (let stood: Stood = first; ;) {
      progress.text = stood.text;
      toward = targetOf(m, job, asking.at, toward);
      // Fetch only after acquiring a worker. No queued yard holds a land body.
      let bodies: Bodies | undefined;
      let lands: SliceAsked["lands"];
      if (c.ids.length) {
        bodies = yield* m.inSqlite(job, m.store.lands(c.ids));
        const records = [];
        for (const id of c.ids) {
          const body = bodies.get(id);
          if (body === undefined) {
            yield* unread(job.lane.played, job.lane.player, stood.rev, stood.text, bodies);
            return true;
          }
          records.push({ id, body });
        }
        lands = records;
      }
      const where = { at: toward, text: stood.text, postcard: stood.postcard, due: stood.due };
      const began = m.nanos();
      job.request?.begin("worker", began);
      const sliced = yield* Effect.exit(turn.slice({ ...asking, ...where, ...(lands && { lands }) }));
      const ended = m.nanos();
      job.request?.end("worker", ended);
      const ran = ended - began;
      job.simulated += ran;
      yield* sliceTimed(job, "simulation", ran);
      if (Exit.isFailure(sliced)) return yield* failedAway(job, sliced.cause);
      const { value } = sliced;
      if (value.status === "rests")
        yield* m.inSqlite(job, m.store.rest(job.lane.player, job.lane.played.id, stood.rev, true));
      if (value.status === "unreadable" && bodies) {
        const { player, played } = job.lane;
        if (yield* unread(played, player, stood.rev, stood.text, bodies))
          yield* m.inSqlite(job, m.store.rest(player, played.id, stood.rev, false));
        return true;
      }
      if (value.status !== "kept") return value.status !== "unreadable";
      progressed(progress, value, Number(m.nanos() - began) / 1e6);
      if (!value.further) {
        if (initial === undefined) return yield* lastKept(m, c, stood, value, bodies);
        return yield* lastKept(m, c, first, { ...value, stood: initial }, bodies);
      }
      lands = undefined;
      bodies = undefined;
      job.lane.copy = undefined;
      if (c.trading) {
        // An intermediate postcard could fill an order before the rest of this
        // trip arrives. Commit gifts once, against the original revision.
        if (initial === undefined) initial = value.stood;
        stood = { ...first, text: value.text };
      } else {
        const rev = yield* written(m, c, stood, value);
        stood = { rev, text: value.text, postcard: value.postcard ?? stood.postcard, due: value.dueAt !== null };
      }
      const start = m.nanos();
      job.request?.begin("workerQueue", start);
      yield* turn.pass;
      yield* waited(m, job, start);
    }
  });

const waited = (m: Means, job: Job, start: bigint) => {
  const end = m.nanos();
  job.request?.end("workerQueue", end);
  const elapsed = end - start;
  job.waited += elapsed;
  return sliceTimed(job, "queue", elapsed);
};

const sliceTimed = (job: Job, phase: "queue" | "simulation", ns: bigint) =>
  Metric.update(playSliceSeconds({ game: job.lane.played.id, kind: job.kind, phase }), Math.max(0, Number(ns)) / 1e9);

/** Whether a job of a game caught up on the workers finds its stored state due: due by its moment, and not the copy held here. */
export const dueAway = (job: Job, seen: Option.Option<StoredAt>): boolean =>
  Option.exists(seen, (at) => at.dueAt !== null && at.dueAt <= job.at && at.rev !== job.lane.copy?.rev);

// A ground outpost names its own land. A deck uses the project's fixed layout on the
// worker, so it needs no land record. Town routes also need orders and building goods.
const own = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      land: Schema.String,
      outposts: Schema.optionalKey(
        Schema.Array(
          Schema.Union([
            Schema.Struct({ land: Schema.String }),
            Schema.Struct({
              site: Schema.Int,
              land: Schema.Struct({ w: Schema.Int, h: Schema.Int, x: Schema.Int, y: Schema.Int }),
            }),
          ]),
        ),
      ),
      // A member can take up the last dock or stop collecting while their gift still awaits a fill.
      gifts: Schema.optionalKey(Schema.Array(Schema.Unknown)),
      townPickup: Schema.optionalKey(Schema.Struct({ town: Schema.Int, n: Schema.Int })),
      routes: Schema.optionalKey(Schema.Array(Schema.Struct({ town: Schema.optionalKey(Schema.Int) }))),
    }),
  ),
);

export function yardScope(state: string, ids: readonly string[]) {
  const shape = Option.getOrUndefined(own(state));
  if (!shape) return;
  const { land, outposts = [], routes = [] } = shape;
  if (ids[0] !== land) return;
  let next = 1;
  for (const o of outposts) {
    if ("site" in o) {
      if (!deckAt(o.site)) return;
    } else if (ids[next++] !== o.land) return;
  }
  if (next !== ids.length) return;
  if (shape.townPickup || routes.some((r) => r.town !== undefined)) return "town";
  return shape.gifts?.length ? "gift" : "own";
}

export const catchingUp = (m: Means) => {
  const begun = { catchups: 0 };
  return (job: Job, seen?: Option.Option<StoredAt>) =>
    Effect.gen(function* () {
      const { lane } = job;
      const { player, played } = lane;
      const catchups = m.catchups;
      if (catchups === null || !onWorkers(played)) return false;
      if (seen !== undefined && (job.kind === "tend" || !dueAway(job, seen))) return false;
      // Only a player request needs to know whether it can bypass the queue.
      // A sweep waits with just a lane, not a save and land for every due yard.
      const read = m.inSqlite(job, m.store.read(player, played.id));
      const early = seen === undefined ? undefined : yield* read;
      if (early && (Option.isNone(early) || played.needs(early.value.state).length > 0)) return false;
      const id = ++begun.catchups;
      const progress: Progress = {
        tend: job.kind === "tend",
        id,
        from: null,
        at: 0,
        until: 0,
        slices: 0,
        worked: 0,
        ended: Deferred.makeUnsafe(),
      };
      lane.catching = progress;
      return yield* Effect.scoped(
        Effect.gen(function* () {
          const weigh = (): Weighed => ({
            waiting: waitedOn(job.lane, m.now(), m.pace.waitingMs),
            begun: progress.slices > 0,
            left: leftOf(progress),
            seq: job.seq,
          });
          const start = m.nanos();
          job.request?.begin("workerQueue", start);
          const turn = yield* catchups.turn(id, weigh);
          yield* waited(m, job, start);
          const found = early ?? (yield* read);
          if (Option.isNone(found)) return false;
          const { state, dueAt } = found.value;
          const ids = early ? [] : played.needs(state);
          let trading = false;
          let awaitingHelp = false;
          if (ids.length > 0) {
            if (played.id !== "works" || job.kind !== "tend" || dueAt === null || dueAt > job.at) return false;
            const scope = yardScope(state, ids);
            if (scope === undefined) return false;
            trading = scope === "town";
            awaitingHelp = scope === "gift";
          }
          const { awards } = yield* m.store.given(player, false, job.at);
          const world =
            trading || awaitingHelp || ids.length > 1 ? yield* m.worldFor(player, job.at, trading) : undefined;
          const room = yield* m.coins.room(player, job.at);
          const { guest } = found.value;
          const asking = {
            id,
            game: played.id,
            player,
            guest,
            at: job.at,
            awards,
            room,
            ms: m.pace.sliceMs,
            ...(world !== undefined && { world }),
          };
          const c: Catch = {
            job,
            progress,
            asking,
            ids,
            trading,
            theirs: seen !== undefined,
            found: found.value,
          };
          return yield* slicesOf(m, turn, c);
        }),
      ).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            if (lane.catching === progress) lane.catching = undefined;
            Deferred.doneUnsafe(progress.ended, Exit.void);
          }),
        ),
      );
    });
};

interface Wait {
  from: number | null;
  done: number;
  of: number;
  asked: number;
}

// What a member reads never goes backwards, however `of` grows as their yard waits.
export function noLower(
  told: { readonly done: number; readonly of: number },
  next: { readonly done: number; readonly of: number },
): { readonly done: number; readonly of: number } {
  if (told.of <= 0) return next;
  const [was, now] = [catchingSaid(told.done, told.of), catchingSaid(next.done, next.of)];
  return now.done * was.of < was.done * now.of ? { done: told.done, of: told.of } : next;
}

const WAITS_KEPT = 256;

export const readingOf = (
  lanes: ReadonlyMap<string, Lane>,
  catchups: Catchups | null,
  pace: CatchupPace,
  now: () => number,
) => {
  const waits = new Map<string, Wait>();
  const wanted = (key: string) => {
    const lane = lanes.get(key);
    if (lane !== undefined) lane.wanted = now();
    return lane?.catching;
  };
  const waitOf = (key: string, at: number): Wait => {
    if (waits.size > WAITS_KEPT) for (const [k, w] of waits) if (at - w.asked >= pace.waitingMs) waits.delete(k);
    const was = waits.get(key);
    const wait = was !== undefined && at - was.asked < pace.waitingMs ? was : { from: null, done: 0, of: 0, asked: at };
    waits.set(key, wait);
    return wait;
  };
  const told = (key: string): Behind => {
    const at = now();
    const wait = waitOf(key, at);
    const c = lanes.get(key)?.catching;
    if (c !== undefined && c.slices > 0) {
      wait.from ??= c.from ?? c.at;
      const done = Math.max(wait.done, c.at - wait.from);
      Object.assign(wait, noLower(wait, { done, of: Math.max(wait.of, c.until - wait.from, done) }));
    }
    wait.asked = at;
    const before = wait.done === 0 && wait.of === 0 && c !== undefined && c.slices === 0;
    return { status: "catching", done: wait.done, of: wait.of, ahead: before ? (catchups?.ahead(c.id) ?? 0) : 0 };
  };
  return <A>(key: string, asking: Effect.Effect<A>): Effect.Effect<A | Behind> =>
    Effect.gen(function* () {
      const on = wanted(key);
      const answered = Effect.gen(function* () {
        if (on !== undefined) yield* during(on.tend ? "priorTend" : "priorRead", Deferred.await(on.ended));
        return { answer: yield* asking };
      });
      const got = yield* Effect.raceFirst(answered, Effect.as(Effect.sleep(pace.answerMs), null));
      if (got === null) return told(key);
      waits.delete(key);
      return got.answer;
    });
};
