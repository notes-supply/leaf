import { DEFAULT_RULES, RULE_CHANGES } from "@sequoia-leaf/core";
import { Cause, Clock, type Duration, Effect, Latch, Layer, Match, Option, Ref, Schedule } from "effect";

import { runAchievementSync } from "./achievements/run.ts";
import { Visits } from "./activity/visits.ts";
import { announce } from "./announce/publish.ts";
import { rateBoard } from "./announce/rate-board.ts";
import { ratesOf } from "./announce/rates.ts";
import { copiedLast, type CopyFailed, copyNewest, Offsite, RETRY } from "./backup/offsite.ts";
import { snapshotIfDue, snapshotsIn } from "./backup/snapshot.ts";
import { AppConfig } from "./config.ts";
import { LeafRole } from "./discord/roles.ts";
import { Renderer } from "./discord/videos.ts";
import { runCreditSync } from "./earning/run.ts";
import { runEventAwards } from "./event-awards.ts";
import { payMissedLevels } from "./levels/check.ts";
import { background } from "./memory.ts";
import { type JobRun, jobRun, jobSucceededAt } from "./metrics.ts";
import { GAMES } from "./play/games.ts";
import { restandAll } from "./play/restand.ts";
import { Play } from "./play/service.ts";
import { TEND_EVERY } from "./play/tending.ts";
import { Sittings } from "./sittings/service.ts";
import type { SyncMode, SyncResult } from "./sync/windowed.ts";
import { Relays } from "./world/relay.ts";

const DEEP_SYNC_MINUTE = 17;

const step = <R>(job: string, what: string, effect: Effect.Effect<JobRun, unknown, R>) =>
  effect.pipe(
    background(job),
    Effect.flatMap((run) => jobRun(job, run)),
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.interrupt
        : Effect.logError(`${what} failed`, cause).pipe(Effect.andThen(jobRun(job, "failed"))),
    ),
  );

export function scheduledMode(now: number): SyncMode {
  return new Date(now).getUTCMinutes() === DEEP_SYNC_MINUTE ? "deep" : "recent";
}

export const scheduledSync = <E, R>(
  feed: "credit" | "achievement",
  run: (mode: SyncMode) => Effect.Effect<SyncResult | undefined, E, R>,
) =>
  Effect.gen(function* () {
    const mode = scheduledMode(yield* Clock.currentTimeMillis);
    yield* step(
      `${feed}_sync`,
      `The scheduled ${mode} ${feed} sync`,
      run(mode).pipe(
        Effect.flatMap((result) =>
          result === undefined
            ? Effect.succeed<JobRun>("idle")
            : Effect.as(Effect.logInfo(`${feed}_sync`).pipe(Effect.annotateLogs({ mode, ...result })), "done" as const),
        ),
      ),
    );
  });

const eventAwards = step(
  "event_awards",
  "Paying guild event milestones",
  Effect.gen(function* () {
    const result = yield* runEventAwards;
    if (result === undefined) return "idle";
    yield* Effect.logInfo("event_awards").pipe(Effect.annotateLogs(result));
    return "done" as const;
  }),
);

const snapshots = Effect.gen(function* () {
  const { backupDirectory } = yield* AppConfig;
  const newest = (yield* Effect.orElseSucceed(snapshotsIn(backupDirectory), () => [])).at(-1);
  if (newest !== undefined) yield* jobSucceededAt("snapshot", newest.takenAt);
  return step(
    "snapshot",
    "Taking a snapshot of the database",
    Effect.gen(function* () {
      const path = yield* snapshotIfDue(backupDirectory, yield* Clock.currentTimeMillis);
      if (path === undefined) return "idle";
      yield* Effect.logInfo("snapshot").pipe(Effect.annotateLogs({ path }));
      return "done";
    }),
  );
});

export const OffsiteCopies = Layer.effectDiscard(
  Effect.gen(function* () {
    const { backupDirectory } = yield* AppConfig;
    const copied = yield* Effect.orElseSucceed(copiedLast(backupDirectory), () => Option.none());
    if (Option.isSome(copied)) yield* jobSucceededAt("snapshot_offsite", copied.value.takenAt);
    const lastSuccess = yield* Ref.make(Option.map(copied, (snapshot) => snapshot.takenAt));
    const taken = yield* Ref.make(Option.none<string>());
    const failed = (error: CopyFailed) =>
      Effect.gen(function* () {
        const last = yield* Ref.get(lastSuccess);
        yield* Effect.logError(
          "Copying a snapshot off the server failed (it is tried again in ten minutes)",
          error,
        ).pipe(
          Effect.annotateLogs({
            reason: Match.valueTags(error, {
              SnapshotsUnreadable: () => "snapshots_unreadable",
              UploadFailed: () => "upload_failed",
              MarkerFailed: ({ doing }) => (doing === "reading" ? "record_not_read" : "record_not_written"),
            }),
            last_copied_at: Option.getOrNull(Option.map(last, (at) => new Date(at).toISOString())),
          }),
        );
        yield* jobRun("snapshot_offsite", "failed");
      });
    yield* everyMinute(
      step(
        "snapshot_offsite",
        "Copying a snapshot off the server",
        copyNewest(backupDirectory, taken).pipe(
          Effect.tapError(failed),
          Effect.retry(RETRY),
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.succeed<JobRun>("idle"),
              onSome: ({ snapshot, now }) =>
                Effect.gen(function* () {
                  if (now) {
                    yield* Ref.set(lastSuccess, Option.some(yield* Clock.currentTimeMillis));
                    yield* Effect.logInfo("snapshot_copied_offsite").pipe(Effect.annotateLogs({ name: snapshot.name }));
                    return "done" as const;
                  }
                  if (Option.isNone(yield* Ref.get(lastSuccess))) {
                    yield* jobSucceededAt("snapshot_offsite", snapshot.takenAt);
                    yield* Ref.set(lastSuccess, Option.some(snapshot.takenAt));
                  }
                  return "idle" as const;
                }),
            }),
          ),
        ),
      ),
    );
  }),
);

const silentVisits = step(
  "silent_visits",
  "Closing silent visits",
  Effect.gen(function* () {
    const visits = yield* Visits;
    const now = yield* Clock.currentTimeMillis;
    yield* visits.closeSilent(now);
    yield* visits.removeOld(now);
    return "done" as const;
  }),
);

const tending = step(
  "tend_sweep",
  "Tending the games' states",
  Play.use((play) => play.tend(Object.values(GAMES))).pipe(Effect.as("done" as const)),
);

const sittingsSweep = step(
  "sittings_sweep",
  "Sweeping the sittings",
  Effect.gen(function* () {
    const swept = yield* Sittings.use((sittings) => sittings.sweep);
    if (swept > 0) yield* Effect.annotateLogs(Effect.logInfo("sittings_swept"), { sittings: swept });
    return "done" as const;
  }),
);

const leafRoles = step(
  "leaf_role",
  "Catching the Leaf role up",
  LeafRole.use((role) => role.catchUp),
);

const MIND_EVERY = "5 seconds";
const minding = Sittings.use((sittings) => sittings.mind).pipe(
  background("minding"),
  Effect.flatMap((n) =>
    n > 0 ? Effect.annotateLogs(Effect.logInfo("sittings_minded"), { sittings: n }) : Effect.void,
  ),
  Effect.catchCause((cause) =>
    Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.logError("Minding the open sittings failed", cause),
  ),
);

const restanding = step("restand", "Working out where states stand", restandAll);

/** How often a few Works yards of before the world are laid again (`world/relay.ts`). */
const RELAY_EVERY = "10 seconds";
const relaying = Relays.use((r) => r.sweep).pipe(
  background("relaying"),
  Effect.catchCause((cause) =>
    Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.logError("Laying old Works yards again failed", cause),
  ),
);

export const scheduledSweeps = <T, R = never>(
  tend: Effect.Effect<unknown, never, T>,
  relay?: Effect.Effect<unknown, never, R>,
) =>
  Effect.gen(function* () {
    yield* Effect.sleep("1 minute");
    if (relay) {
      // Give the land worker a minute to close before tending starts the catch-up pool.
      // Only the wait expires. The re-lay keeps running on its own schedule.
      const firstDone = yield* Latch.make(false);
      yield* relay.pipe(
        Effect.andThen(firstDone.open),
        Effect.andThen(Effect.forever(Effect.delay(relay, RELAY_EVERY))),
        Effect.forkChild,
      );
      yield* Effect.timeoutOption(firstDone.await, "1 minute");
    }
    yield* Effect.repeat(tend, Schedule.spaced(TEND_EVERY));
  });

const everyMinute = <R>(job: Effect.Effect<void, never, R>, after: Duration.Input = 0) =>
  Effect.sleep(after).pipe(Effect.andThen(job.pipe(Effect.repeat(Schedule.cron("* * * * *")))), Effect.forkScoped);

export const EveryMinute = Layer.merge(
  Layer.effectDiscard(
    Effect.gen(function* () {
      yield* everyMinute(scheduledSync("credit", runCreditSync));
      yield* everyMinute(scheduledSync("achievement", runAchievementSync));
      yield* eventAwards.pipe(Effect.repeat(Schedule.cron("*/5 * * * *")), Effect.forkScoped);
      yield* everyMinute(yield* snapshots);
      yield* everyMinute(silentVisits);
      yield* everyMinute(leafRoles);
      yield* Effect.forkScoped(scheduledSweeps(tending, (yield* AppConfig).worldOpen ? relaying : undefined));
      yield* everyMinute(sittingsSweep, "1 minute");
      yield* Effect.sleep("1 minute").pipe(
        Effect.andThen(minding.pipe(Effect.repeat(Schedule.spaced(MIND_EVERY)))),
        Effect.forkScoped,
      );
      yield* everyMinute(restanding, "1 minute");
    }),
  ),
  Layer.unwrap(
    AppConfig.useSync(({ offsite }) =>
      offsite === undefined ? Layer.empty : OffsiteCopies.pipe(Layer.provide(Offsite.bucket(offsite))),
    ),
  ),
);

/** How many pictures may wait for the renderer before the rate card's: it is not one a player waits for. */
const RATE_CARD_WAITS_BEHIND = 20;

export const rateCardUpdate = Effect.gen(function* () {
  const { ratesWebhook } = yield* AppConfig;
  if (ratesWebhook === undefined) {
    return "idle";
  }
  const renderer = yield* Renderer;
  const card = rateBoard(ratesOf(DEFAULT_RULES, RULE_CHANGES), (picture) =>
    renderer.rateCard(picture, RATE_CARD_WAITS_BEHIND),
  );
  const result = yield* announce("rates", ratesWebhook, card, yield* Clock.currentTimeMillis);
  yield* Effect.logInfo("rate_card").pipe(Effect.annotateLogs({ result }));
  return "done";
});

export const Startup = Layer.effectDiscard(
  Effect.gen(function* () {
    const config = yield* AppConfig;
    yield* step(
      "missed_levels",
      "Paying for levels already reached (it is tried again at the next start)",
      Effect.gen(function* () {
        const missed = yield* payMissedLevels(DEFAULT_RULES.levels, yield* Clock.currentTimeMillis);
        if (missed.leaf > 0) {
          yield* Effect.logInfo("missed_levels_paid").pipe(Effect.annotateLogs(missed));
        }
        return "done" as const;
      }),
    );
    // On its own: its pictures are drawn in the renderer's turn, and the start waits for neither them nor Discord.
    yield* step(
      "rate_card",
      "Updating the rate card in Discord (it is tried again at the next start)",
      rateCardUpdate,
    ).pipe(Effect.forkScoped);
    yield* Effect.logInfo("started").pipe(
      Effect.annotateLogs({
        port: config.port,
        metrics: `${config.metrics.hostname}:${config.metrics.port}`,
        database: config.databasePath,
        offsite_bucket: config.offsite?.bucket ?? null,
        awards_feed: config.sierraUrl ?? null,
        rate_card: config.ratesWebhook !== undefined,
      }),
    );
    if (config.backendToken === undefined) {
      yield* Effect.logWarning("BACKEND_INTERNAL_TOKEN is not set: serving requests, but not reading the credit feed");
    }
    if (config.offsitePartlySet.length > 0) {
      yield* Effect.logWarning(
        `Only ${config.offsitePartlySet.join(", ")} of the BACKUP_S3_* variables are set: snapshots stay on this machine`,
      );
    }
  }),
);
