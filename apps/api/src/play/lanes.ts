/**
 * The play service's lanes (`service.ts`): one player's state in one game, its copy in memory and
 * the line of jobs asked of it, one at a time; how a job's time is counted, how the turns weigh
 * it, and whether the catch-up workers take a game's states.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import { Cause, Context, type Deferred, Effect, Metric } from "effect";

import { type JobPhase, playJobSeconds } from "../metrics.ts";
import { catchupFailed } from "./catchup.ts";
import { GAMES, type Held, type Played } from "./games.ts";
import type { Asked } from "./slices.ts";
import type { Stored } from "./store.ts";

/** A player's state in a game as its lane holds it in memory. */
export interface Copy {
  /**
   * The stored `rev` it came from (null for a new state, stored by the first write), the text stored
   * at it and its standing by today's rules, read before the copy is run on: what a stored standing
   * is put right to (`store.stand`), not what running on has since made of it. Then whether its
   * player was a guest then, and when the stored state was made (its generation: null for a new
   * one, made as its first write is).
   */
  rev: number | null;
  text: string;
  stood?: ReturnType<Held["standing"]>;
  guest: boolean;
  born: number | null;
  /**
   * The `rev` at which it was set on a land (`placed`), read in the one read with its text, or set by
   * the change that set it there; none for never. With the land and `rev`, one fact: never assembled
   * from two reads.
   */
  placed?: number;
  /** The moment it has been brought to. */
  at: number;
  readonly held: Held;
  /** Whether it has been run on past what is stored. */
  unsaved: boolean;
}

/** The copy of a state as stored (`Stored`), read (`held`) and not run on yet: everything of it from the one read. */
export const storedCopy = (stored: Stored, held: Held, at: number): Copy => ({
  rev: stored.rev,
  text: stored.state,
  guest: stored.guest,
  born: stored.born,
  placed: stored.placed,
  at,
  held,
  unsaved: false,
  stood: held.standing(),
});

/** One thing asked of a lane: an open, a visit, a batch of commands, Leaf's own tend, or a change from outside the commands (`change.ts`). */
export interface Job {
  readonly kind: Kind;
  /** The lane whose line it is in. */
  readonly lane: Lane;
  /** Its place among the arrivals of every lane's jobs. */
  readonly seq: number;
  /** The moment it arrived, read once, as it took its place; and on the monotonic clock, in nanoseconds. */
  readonly at: number;
  readonly arrived: bigint;
  /**
   * Where its time has gone so far, in nanoseconds: waiting (for its turn, then for slices), running
   * the state on in its slices, reading and writing the state's text, and in SQLite.
   */
  waited: bigint;
  simulated: bigint;
  coded: bigint;
  sqlite: bigint;
  /** All but a batch: its caller has gone while it waited, and it is never done. */
  gone: boolean;
  /** Does it, saves the copy if it leaves the line empty, then answers it. */
  readonly run: Effect.Effect<void>;
  /** Answers it as stopped, unless it has been answered. */
  readonly stop: () => void;
}

/** Everything Leaf is doing with one player's state in one game, from its first job until it has none and nothing unsaved. */
export interface Lane {
  readonly key: string;
  readonly player: PlayerId;
  readonly played: Played;
  /** The line: the jobs in the order they came, the one being done first. */
  readonly jobs: Job[];
  copy: Copy | undefined;
  /** When a page last asked for the state (an open, a visit), by Leaf's clock: it counts as waited on for a while after (`catching.ts`). */
  wanted: number;
  /** The catch-up on a worker that one of its jobs is doing, if any: how far along it is. */
  catching: Progress | undefined;
}

/**
 * How far along a catch-up on a worker is (`catching.ts`): the moment its state stood at as its
 * first slice began (null until a slice has said), the moment it stands at now and the moment it
 * will run to; how many slices it has had and how long they took, in milliseconds; and its end.
 */
export interface Progress {
  readonly id: number;
  from: number | null;
  at: number;
  until: number;
  slices: number;
  worked: number;
  readonly ended: Deferred.Deferred<void>;
}

/** Which job it is: a player's open, visit or batch, or Leaf's own tend. */
export type Kind = "open" | "visit" | "batch" | "tend" | "change";
/** A slice of running a state on, asked for by a lane's job, when it was asked for (monotonic, in nanoseconds). */
export interface Ask {
  readonly job: Job;
  readonly asked: bigint;
  readonly work: (more: () => boolean) => boolean;
  readonly done: Deferred.Deferred<boolean>;
}

/** Whose a slice or a worker's turn is: the oldest player's job waiting in the line of the lane that asks, or else its own. */
export const whose = (ask: Pick<Ask, "job">): Job =>
  ask.job.lane.jobs.find((job) => job.kind !== "tend" && !job.gone) ?? ask.job;

/** A job as the turns weigh it (`nextSlice`): Leaf's own tend's or a player's, and when it came. */
export const weighed = (job: Job): Asked => ({ tend: job.kind === "tend", seq: job.seq });

/**
 * Where one job's time went, in milliseconds, from its arrival to its answer: `waited` for its turn
 * in its line and for slices, `sqlite` reading the state and in the batch's transaction, and
 * `worked`, the rest (the rules, their text, the other reads, Leaf's own code).
 */
export interface JobTimes {
  readonly game: string;
  readonly kind: Kind;
  /** Whose state it was. */
  readonly player: PlayerId;
  readonly waited: number;
  readonly sqlite: number;
  readonly worked: number;
}

/** Told where each job's time went (`JobTimes`), for the load test; nobody is, unless given. */
export const PlayMeter = Context.Reference<((times: JobTimes) => void) | null>("leaf/PlayMeter", {
  defaultValue: () => null,
});

/** Which state of which player's a lane is of. */
export const keyOf = (player: PlayerId, played: Played) => `${played.id}:${player}`;

/** Nanoseconds in milliseconds. */
const msOf = (ns: bigint) => Number(ns) / 1e6;

/**
 * Times a job's work by the monotonic clock `nanos`: `inSqlite` does an effect for it, its time
 * counted as the job's in SQLite; `coded` does `make`, its time counted as the job's reading or
 * writing the state's text.
 */
export const jobTimes = (nanos: () => bigint) => ({
  inSqlite: <A, E>(job: Job, effect: Effect.Effect<A, E>) =>
    Effect.suspend(() => {
      const began = nanos();
      return Effect.ensuring(
        effect,
        Effect.sync(() => void (job.sqlite += nanos() - began)),
      );
    }),
  coded: <A>(job: Job, make: () => A): A => {
    const began = nanos();
    try {
      return make();
    } finally {
      job.coded += nanos() - began;
    }
  },
});

/** Counts where a job's time went (`leaf_play_job_seconds`), by the monotonic clock `nanos`, and tells the meter, if there is one. */
export const measured = (job: Job, nanos: () => bigint, meter: ((times: JobTimes) => void) | null) =>
  Effect.suspend(() => {
    const total = nanos() - job.arrived;
    const game = job.lane.played.id;
    const phases: Record<JobPhase, bigint> = {
      queue: job.waited,
      simulation: job.simulated,
      codec: job.coded,
      sqlite: job.sqlite,
      other: total - job.waited - job.simulated - job.coded - job.sqlite,
    };
    meter?.({
      game,
      kind: job.kind,
      player: job.lane.player,
      waited: msOf(job.waited),
      sqlite: msOf(job.sqlite),
      worked: msOf(total - job.waited - job.sqlite),
    });
    return Effect.forEach(
      Object.entries(phases),
      ([phase, ns]) => Metric.update(playJobSeconds({ game, kind: job.kind, phase }), Math.max(0, Number(ns)) / 1e9),
      { discard: true },
    );
  });

/**
 * Whether the catch-up workers tend a game's states: one of the games Leaf plays (`GAMES`, which
 * the workers play from the same files: not a stand-in for one), that tends its states, and tells a
 * room each command (`Played.echoes`) and the town no doors (`Played.showsDoors`), which a tend
 * would have to tell what changed or be given.
 */
export const onWorkers = (played: Played) =>
  GAMES[played.id] === played && played.tends && played.echoes && !played.showsDoors;

/**
 * A catch-up worker that failed a job's state (`away`): counted and logged, and the job does it on
 * the serving thread instead; but a job let go of meanwhile (Leaf stopping) stops.
 */
export const failedAway = (job: Job, cause: Cause.Cause<unknown>) =>
  Cause.hasInterruptsOnly(cause)
    ? Effect.interrupt
    : Metric.update(catchupFailed({ game: job.lane.played.id }), 1).pipe(
        Effect.andThen(Effect.logWarning("A catch-up worker failed: the state is caught up here instead", cause)),
        Effect.annotateLogs({ player: job.lane.player, game: job.lane.played.id }),
        Effect.as(false),
      );
