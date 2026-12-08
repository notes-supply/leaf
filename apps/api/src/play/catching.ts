/**
 * A catch-up on a worker, a slice at a time (`catchup.ts`), as the play service does it
 * (`service.ts`). Each slice is kept as Leaf's own tend keeps a state, at the moment the slice
 * reached, so Leaf stopped meanwhile loses one slice at most. A page that asks for the state is
 * told how far along the catch-up is (`Behind`) instead of being kept waiting past its deadline.
 *
 * A catch-up somebody waits on goes before Leaf's own sweep of the others (`nextCatchup`). Waiting
 * means a page asked for the state within `waitingMs`, or a command waits in its line. One that
 * nobody waits on any more goes back to the sweep, keeping what its slices have done.
 */
import { catchingSaid } from "@sequoia-leaf/core";
import { Context, Deferred, Effect, Exit, Metric, Option } from "effect";

import { playSliceSeconds } from "../metrics.ts";
import { catchupDropped, type Catchups } from "./catchup.ts";
import type { Coins } from "./coins.ts";
import type { Named } from "./games.ts";
import type { LandRecords } from "./lands.ts";
import { failedAway, type Job, type jobTimes, type Lane, onWorkers, type Progress } from "./lanes.ts";
import type { Weighed } from "./slices.ts";
import type { PlayStore, Stored, StoredAt } from "./store.ts";
import type { SliceAsked, Sliced } from "./tending.ts";
import { NOTHING_DONE, type writer } from "./write.ts";

/**
 * How long a slice works; how long a page's read waits before it is told how far along a catch-up
 * is; and how long after a page last asked somebody counts as waiting. All in milliseconds.
 */
export interface CatchupPace {
  readonly sliceMs: number;
  readonly answerMs: number;
  readonly waitingMs: number;
}

/** A quarter of a second a slice, five seconds for an answer (under the kit's ten), ten seconds of waiting after a page last asked. */
export const CATCHUP_PACE: CatchupPace = { sliceMs: 250, answerMs: 5000, waitingMs: 10_000 };

/** The catch-ups' pace (`CatchupPace`): `CATCHUP_PACE` unless given. */
export const CatchupPace = Context.Reference<CatchupPace>("leaf/CatchupPace", { defaultValue: () => CATCHUP_PACE });

/**
 * A page's read answered while its state catches up: how far along it is, in milliseconds of the
 * state's own time from where the catch-up began, and how many catch-ups go before its own first
 * slice (none once it has begun).
 */
export interface Behind {
  readonly status: "catching";
  readonly done: number;
  readonly of: number;
  readonly ahead: number;
}

/** Whether somebody waits on a lane's state: a page asked for it within `waitingMs` of `now`, or a command or a read waits in its line. */
export const waitedOn = (lane: Lane, now: number, waitingMs: number): boolean =>
  now - lane.wanted < waitingMs || lane.jobs.some((job) => job.kind !== "tend" && !job.gone);

/** The work a catch-up has still to do, in milliseconds, as its slices so far went: all it has done again, until a slice has run it on. */
const leftOf = (p: Progress): number => {
  const ran = p.at - (p.from ?? p.at);
  return ran <= 0 ? p.worked : ((p.until - p.at) * p.worked) / ran;
};

/** What a catch-up works with: the workers, what it reads and writes, the play service's clocks and the pace. */
export interface Means {
  readonly catchups: Catchups | null;
  readonly store: PlayStore["Service"];
  readonly lands: LandRecords["Service"];
  readonly coins: Coins["Service"];
  readonly write: ReturnType<typeof writer>;
  readonly inSqlite: ReturnType<typeof jobTimes>["inSqlite"];
  readonly coded: ReturnType<typeof jobTimes>["coded"];
  readonly nanos: () => bigint;
  readonly now: () => number;
  readonly pace: CatchupPace;
}

/** Where a catch-up has got to: the `rev` it last wrote, that text and its postcard, and whether it was stored due. */
interface Stood {
  readonly rev: number;
  readonly text: string;
  readonly postcard: string | null;
  readonly due: boolean;
}

/**
 * One catch-up: the job doing it, how far along it is, what it asks of every slice (all of
 * `SliceAsked` but where it has got to), whether a player's job does it (`theirs`), and the state as
 * it was first read with the land records it names.
 */
interface Catch {
  readonly job: Job;
  readonly progress: Progress;
  readonly asking: Omit<SliceAsked, "text" | "postcard" | "due">;
  readonly theirs: boolean;
  readonly found: Stored;
  readonly named: Named;
}

/** A slice kept: what it says it writes, over the `rev` it was given at. */
type Kept = Extract<Sliced, { readonly status: "kept" }>;

/** Writes a slice over the `rev` the one before left (`Lost` when that moved on): the new `rev`. */
const written = (m: Means, c: Catch, stood: Stood, value: Kept) => {
  const { player, played } = c.job.lane;
  const writing = { player, played, rev: stood.rev, made: stood.text, stood: value.stood, guest: c.found.guest };
  return m.inSqlite(c.job, m.write({ ...writing, at: value.at, left: value, done: NOTHING_DONE })).pipe(
    Effect.tapError(() => Metric.update(catchupDropped({ game: played.id }), 1)),
    Effect.map(({ rev }) => rev),
  );
};

/**
 * The last slice, kept as the serving thread keeps a tend: written for Leaf's own tend with nothing
 * behind it in its line; for anything else, the lane's copy, not yet written, for the line's next
 * write to keep. Says whether it was kept (a copy that does not read is not).
 */
const lastKept = (m: Means, c: Catch, stood: Stood, value: Kept) =>
  Effect.gen(function* () {
    const { lane } = c.job;
    if (!c.theirs && lane.jobs.length === 1) {
      yield* written(m, c, stood, value);
      return true;
    }
    const held = m.coded(c.job, () => lane.played.read(value.text, stood.postcard, c.named));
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

/** How far a slice says its catch-up has got. */
const progressed = (progress: Progress, value: Kept, ms: number) => {
  progress.slices++;
  progress.worked += ms;
  progress.from ??= value.from?.at ?? null;
  if (value.running !== null) Object.assign(progress, value.running);
};

/**
 * The moment a catch-up's next slice runs toward: its job's own (`from`), or, while somebody waits on
 * the state, on to now, so that when it ends the state is not due again while they wait, nor caught up
 * a second time; never past the moment a job in the line arrived that is still answered at it (a
 * command, which is done where it came, or a read not yet told to ask again; the catch-up's own job
 * among them), nor back from where it ran before (`was`). So Leaf's own sweep runs on to a member who
 * waits, and so does a read whose page has been told to ask again.
 */
const targetOf = (m: Means, job: Job, from: number, was: number): number => {
  const now = m.now();
  if (!waitedOn(job.lane, now, m.pace.waitingMs)) return Math.max(from, was);
  // The catch-up's own job caps it whatever its caller did: a change carried on past its caller is done where it came.
  const answered = job.lane.jobs.filter((other) => other.kind !== "tend" && (other === job || !other.gone));
  return Math.max(from, was, Math.min(now, ...answered.map((other) => other.at)));
};

/**
 * A job's catch-up, slice after slice on the worker its turn holds, each toward its moment (`targetOf`)
 * and written over the `rev` the one before wrote but the last (`lastKept`), the turn passed on between
 * them (`Turn.pass`). True once
 * caught up (or needing nothing, or resting); false to leave it to the job on the serving thread (a
 * state that does not read, or a worker that failed), from what the slices before kept.
 */
const slicesOf = (m: Means, catchups: Catchups, c: Catch) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { job, progress, asking, found } = c;
      const weigh = (): Weighed => ({
        waiting: waitedOn(job.lane, m.now(), m.pace.waitingMs),
        begun: progress.slices > 0,
        left: leftOf(progress),
        seq: job.seq,
      });
      const asked = { at: m.nanos(), toward: asking.at };
      const turn = yield* catchups.turn(progress.id, weigh);
      const first = { rev: found.rev, text: found.state, postcard: found.postcard, due: found.dueAt !== null };
      for (let stood: Stood = first; ;) {
        const began = m.nanos();
        job.waited += began - asked.at;
        yield* sliceTimed(job, "queue", began - asked.at);
        asked.toward = targetOf(m, job, asking.at, asked.toward);
        const where = { at: asked.toward, text: stood.text, postcard: stood.postcard, due: stood.due };
        const sliced = yield* Effect.exit(turn.slice({ ...asking, ...where }));
        const ran = m.nanos() - began;
        job.simulated += ran;
        yield* sliceTimed(job, "simulation", ran);
        if (Exit.isFailure(sliced)) return yield* failedAway(job, sliced.cause);
        const { value } = sliced;
        if (value.status === "rests")
          yield* m.inSqlite(job, m.store.rest(job.lane.player, job.lane.played.id, stood.rev, true));
        if (value.status !== "kept") return value.status !== "unreadable";
        progressed(progress, value, Number(m.nanos() - began) / 1e6);
        if (!value.further) return yield* lastKept(m, c, stood, value);
        // What the slices write is the state now: a copy in the lane is of a `rev` before.
        job.lane.copy = undefined;
        const rev = yield* written(m, c, stood, value);
        stood = { rev, text: value.text, postcard: value.postcard ?? stood.postcard, due: value.dueAt !== null };
        asked.at = m.nanos();
        yield* turn.pass;
      }
    }),
  );

/** Counts one slice's wait for its turn, or its run, in nanoseconds (`leaf_play_slice_seconds`). */
const sliceTimed = (job: Job, phase: "queue" | "simulation", ns: bigint) =>
  Metric.update(playSliceSeconds({ game: job.lane.played.id, kind: job.kind, phase }), Math.max(0, Number(ns)) / 1e9);

/**
 * Brings the stored state on to the job's moment on the catch-up workers, a slice at a time
 * (`slicesOf`), the lane telling how far along it is (`Lane.catching`). This is done for Leaf's own
 * tend, and for a player's job that has `seen` the state stored due one with no copy of it in its
 * lane. Says whether that was done (or the state needed nothing, or rests). False leaves it to the
 * job here: no workers, a game they do not tend (`onWorkers`), nothing stored or due, a state that
 * does not read, or a worker that failed. A slice kept over a `rev` moved on is dropped (`Lost`).
 */
export const catchingUp = (m: Means) => {
  const begun = { catchups: 0 };
  return (job: Job, seen?: Option.Option<StoredAt>) =>
    Effect.gen(function* () {
      const { lane } = job;
      const { player, played } = lane;
      const catchups = m.catchups;
      if (catchups === null || !onWorkers(played)) return false;
      // A player's job asks only for a state stored due, and none its lane holds a copy of, which may be further on.
      const due = Option.exists(
        seen ?? Option.none(),
        (at) => at.dueAt !== null && at.dueAt <= job.at && at.rev !== lane.copy?.rev,
      );
      if (seen !== undefined && (job.kind === "tend" || !due)) return false;
      const found = yield* m.inSqlite(job, m.store.read(player, played.id));
      if (Option.isNone(found)) return false;
      const named = yield* m.inSqlite(job, m.lands.named(played.needs(found.value.state)));
      if ("missing" in named) return false;
      const { awards } = yield* m.store.given(player, false, job.at);
      const room = yield* m.coins.room(player, job.at);
      const id = ++begun.catchups;
      const progress: Progress = {
        id,
        from: null,
        at: 0,
        until: 0,
        slices: 0,
        worked: 0,
        ended: Deferred.makeUnsafe(),
      };
      lane.catching = progress;
      const { guest } = found.value;
      const records = Object.fromEntries(named.records);
      const asking = { id, game: played.id, player, guest, at: job.at, awards, room, records, ms: m.pace.sliceMs };
      const c: Catch = { job, progress, asking, theirs: seen !== undefined, found: found.value, named };
      return yield* slicesOf(m, catchups, c).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            if (lane.catching === progress) lane.catching = undefined;
            Deferred.doneUnsafe(progress.ended, Exit.void);
          }),
        ),
      );
    });
};

/**
 * A member's wait on a state catching up, across the reads it takes: the moment the state stood at as
 * the first catch-up of the wait began (null until one has said), what the wait was last told, and when
 * it last asked. A wait ends with the state answered, or once nobody has asked for `waitingMs`.
 */
interface Wait {
  from: number | null;
  done: number;
  of: number;
  asked: number;
}

/**
 * What a wait is told next: `next`, unless as a page says it (`catchingSaid`, whole hours or minutes) it
 * would say less of the whole than `told` did ("9 of 25 hours" after "9 of 24"), when it is told the same
 * again. What a member reads never goes backwards, however `of` grows as their yard waits.
 */
export function noLower(
  told: { readonly done: number; readonly of: number },
  next: { readonly done: number; readonly of: number },
): { readonly done: number; readonly of: number } {
  if (told.of <= 0) return next;
  const [was, now] = [catchingSaid(told.done, told.of), catchingSaid(next.done, next.of)];
  return now.done * was.of < was.done * now.of ? { done: told.done, of: told.of } : next;
}

/** How many waits are kept before those nobody has asked on for `waitingMs` are let go. */
const WAITS_KEPT = 256;

/**
 * A page's read of a state (an open, a visit: `asking`), answered as soon as it is done, and by its
 * deadline (`answerMs` from when it came) whatever it waits on: past it, it is told how far along the
 * state's catch-up is (`Behind`), catch-up or none, and let go of, for the page to ask again. A read
 * that finds a catch-up on waits for its end, never joining the line meanwhile. What a member is told
 * only rises across their whole wait, however many reads and catch-ups it takes. Each read marks its
 * lane as waited on.
 */
export const readingOf = (
  lanes: ReadonlyMap<string, Lane>,
  catchups: Catchups | null,
  pace: CatchupPace,
  now: () => number,
) => {
  const waits = new Map<string, Wait>();
  /** The catch-up on in `key`'s lane, if any, the lane marked as waited on. */
  const wanted = (key: string) => {
    const lane = lanes.get(key);
    if (lane !== undefined) lane.wanted = now();
    return lane?.catching;
  };
  /** The wait of `key` as it stands at `at`: the one asked on lately, or a new one; the waits nobody asks on any more let go. */
  const waitOf = (key: string, at: number): Wait => {
    if (waits.size > WAITS_KEPT) for (const [k, w] of waits) if (at - w.asked >= pace.waitingMs) waits.delete(k);
    const was = waits.get(key);
    const wait = was !== undefined && at - was.asked < pace.waitingMs ? was : { from: null, done: 0, of: 0, asked: at };
    waits.set(key, wait);
    return wait;
  };
  /**
   * What a read past its deadline is told: how far along the catch-up on is, from where the wait's first
   * began, never less than the wait was told before; the catch-ups ahead only while it has been told nothing.
   */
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
        if (on !== undefined) yield* Deferred.await(on.ended);
        return { answer: yield* asking };
      });
      const got = yield* Effect.raceFirst(answered, Effect.as(Effect.sleep(pace.answerMs), null));
      if (got === null) return told(key);
      waits.delete(key);
      return got.answer;
    });
};
