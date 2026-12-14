import type { PlayerId } from "@sequoia-leaf/core";
import { Cause, Context, type Deferred, Effect, Metric } from "effect";

import { type JobPhase, playJobSeconds } from "../metrics.ts";
import { writerWatch } from "../writer-watch.ts";
import { catchupFailed } from "./catchup.ts";
import { GAMES, type Held, type Played } from "./games.ts";
import type { Asked } from "./slices.ts";
import type { Stored } from "./store.ts";
import type { PlayTimes } from "./timing.ts";

export interface Copy {
  rev: number | null;
  text: string;
  stood?: ReturnType<Held["standing"]>;
  guest: boolean;
  born: number | null;
  at: number;
  readonly held: Held;
  unsaved: boolean;
  /** Its placings (`Stored.placed`): 0 for a state never set on a land from outside its commands. */
  placed: number;
}

export const storedCopy = (stored: Stored, held: Held, at: number): Copy => ({
  rev: stored.rev,
  text: stored.state,
  guest: stored.guest,
  born: stored.born,
  at,
  held,
  unsaved: false,
  stood: held.standing(),
  placed: stored.placed,
});

export interface Job {
  readonly opened?: Effect.Effect<void>;
  action?: string;
  ticks?: () => { asked: number; done: number };
  readonly kind: Kind;
  readonly lane: Lane;
  readonly seq: number;
  readonly at: number;
  readonly arrived: bigint;
  readonly request: PlayTimes | null;
  waited: bigint;
  simulated: bigint;
  /** How far behind the job's moment the state it ran was, in ms of the state's time: what keeping it live keeps small. */
  behind: number;
  coded: bigint;
  sqlite: bigint;
  gone: boolean;
  readonly run: Effect.Effect<void>;
  readonly stop: () => void;
}

export interface Lane {
  readonly key: string;
  readonly player: PlayerId;
  readonly played: Played;
  readonly jobs: Job[];
  copy: Copy | undefined;
  wanted: number;
  catching: Progress | undefined;
}

export interface Progress {
  readonly tend: boolean;
  text?: string;
  readonly id: number;
  from: number | null;
  at: number;
  until: number;
  slices: number;
  worked: number;
  readonly ended: Deferred.Deferred<void>;
}

export type Kind = "open" | "visit" | "batch" | "tend" | "keep";
export interface Ask {
  readonly job: Job;
  readonly asked: bigint;
  readonly work: (more: () => boolean) => boolean;
  readonly done: Deferred.Deferred<boolean>;
}

export const whose = (ask: Pick<Ask, "job">): Job =>
  ask.job.lane.jobs.find((job) => job.kind !== "tend" && job.kind !== "keep" && !job.gone) ?? ask.job;

export const weighed = (job: Job): Asked => ({ tend: job.kind === "tend" || job.kind === "keep", seq: job.seq });

export interface JobTimes {
  readonly game: string;
  readonly kind: Kind;
  readonly player: PlayerId;
  readonly waited: number;
  readonly sqlite: number;
  readonly worked: number;
  readonly simulated: number;
  readonly behind: number;
}

export const PlayMeter = Context.Reference<((times: JobTimes) => void) | null>("leaf/PlayMeter", {
  defaultValue: () => null,
});

export const keyOf = (player: PlayerId, played: Played) => `${played.id}:${player}`;

const msOf = (ns: bigint) => Number(ns) / 1e6;

export const jobTimes = (nanos: () => bigint) => ({
  inSqlite: <A, E>(job: Job, effect: Effect.Effect<A, E>) =>
    Effect.suspend(() => {
      const began = nanos();
      job.request?.begin("sqlite", began);
      return Effect.ensuring(
        effect,
        Effect.sync(() => {
          const ended = nanos();
          job.sqlite += ended - began;
          job.request?.end("sqlite", ended);
        }),
      );
    }),
  coded: <A>(job: Job, make: () => A): A => {
    const began = nanos();
    try {
      return make();
    } finally {
      const elapsed = nanos() - began;
      job.coded += elapsed;
      writerWatch.spent("codec", elapsed);
      job.request?.spent("codec", began, elapsed);
    }
  },
});

export const measured = (job: Job, nanos: () => bigint, meter: ((times: JobTimes) => void) | null) =>
  Effect.suspend(() => {
    const ended = nanos();
    job.request?.end("play", ended);
    const total = ended - job.arrived;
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
      simulated: msOf(job.simulated),
      behind: job.behind,
    });
    return Effect.forEach(
      Object.entries(phases),
      ([phase, ns]) => Metric.update(playJobSeconds({ game, kind: job.kind, phase }), Math.max(0, Number(ns)) / 1e9),
      { discard: true },
    );
  });

export const onWorkers = (played: Played) =>
  GAMES[played.id] === played && played.tends && played.echoes && !played.showsDoors;

export const failedAway = (job: Job, cause: Cause.Cause<unknown>) => {
  if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt;
  // A stopped worker may have run out of memory. Never repeat its tend on
  // the writer. The last committed revision is still due at the next sweep.
  const retry = job.kind === "tend";
  return Metric.update(catchupFailed({ game: job.lane.played.id }), 1).pipe(
    Effect.andThen(
      Effect.logWarning(
        retry
          ? "A catch-up worker failed: the state stays due"
          : "A catch-up worker failed: the state is caught up here instead",
        cause,
      ),
    ),
    Effect.annotateLogs({ game: job.lane.played.id }),
    Effect.as(retry),
  );
};
