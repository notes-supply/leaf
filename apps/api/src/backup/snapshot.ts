import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

import { Effect, FileSystem, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { AppConfig } from "../config.ts";

export const SNAPSHOT_INTERVAL_MS = 6 * 60 * 60_000;
export const SNAPSHOTS_KEPT = 28;

const ABANDONED_AFTER_MS = 60 * 60_000;

const VACUUM = join(import.meta.dir, "vacuum.ts");

const NAME = /^leaf-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})Z\.db$/;

export function nameAt(at: number): string {
  return `leaf-${new Date(at).toISOString().slice(0, 19).replaceAll(":", "-")}Z.db`;
}

function takenAt(name: string): number | undefined {
  const stamp = NAME.exec(name)?.[1];
  if (stamp === undefined) {
    return undefined;
  }
  const [date, time] = stamp.split("T");
  return Date.parse(`${date}T${time?.replaceAll("-", ":")}Z`);
}

export interface Snapshot {
  readonly name: string;
  readonly takenAt: number;
}

export class SnapshotsUnreadable extends Schema.TaggedError<SnapshotsUnreadable>()("SnapshotsUnreadable", {
  directory: Schema.String,
  cause: Schema.Defect(),
}) {}

export const snapshotsIn = (directory: string): Effect.Effect<Snapshot[], SnapshotsUnreadable, FileSystem.FileSystem> =>
  FileSystem.FileSystem.use((fs) => fs.readDirectory(directory)).pipe(
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed<string[]>([])),
    Effect.mapError((cause) => new SnapshotsUnreadable({ directory, cause })),
    Effect.map((names) =>
      names
        .flatMap((name) => {
          const at = takenAt(name);
          return at === undefined ? [] : [{ name, takenAt: at }];
        })
        .toSorted((a, b) => a.takenAt - b.takenAt),
    ),
  );

export const takeSnapshot = Effect.fn("takeSnapshot")(function* (directory: string, now: number) {
  const { databasePath } = yield* AppConfig;
  if (databasePath === ":memory:") {
    return yield* Effect.die(new Error("A database in memory has no file to copy"));
  }
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const path = join(directory, nameAt(now));
  // The copy is written under another name and renamed when it is complete, so a copy that was cut short never counts as a snapshot.
  const unfinished = `${path}.${crypto.randomUUID()}.partial`;
  yield* Effect.sync(() => mkdirSync(directory, { recursive: true }));
  const copy = Effect.scoped(
    Effect.gen(function* () {
      const copier = yield* spawner.spawn(ChildProcess.make(process.execPath, [VACUUM, databasePath, unfinished]));
      const [said, code] = yield* Effect.all([Stream.mkString(Stream.decodeText(copier.all)), copier.exitCode], {
        concurrency: 2,
      });
      if (code !== 0) return yield* Effect.die(new Error(`Copying the database failed (${code}): ${said.trim()}`));
    }),
  );
  yield* copy.pipe(
    Effect.orDie,
    Effect.andThen(Effect.sync(() => renameSync(unfinished, path))),
    Effect.ensuring(Effect.sync(() => rmSync(unfinished, { force: true }))),
  );
  yield* Effect.sync(() => removeAbandonedCopies(directory));
  const snapshots = yield* snapshotsIn(directory);
  yield* Effect.sync(() => {
    for (const old of snapshots.slice(0, Math.max(0, snapshots.length - SNAPSHOTS_KEPT))) {
      rmSync(join(directory, old.name));
    }
  });
  return path;
});

function removeAbandonedCopies(directory: string): void {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (name.endsWith(".partial") && Date.now() - statSync(path).mtimeMs > ABANDONED_AFTER_MS) {
      rmSync(path, { force: true });
    }
  }
}

export const snapshotIfDue = (directory: string, now: number) =>
  snapshotsIn(directory).pipe(
    Effect.flatMap((snapshots) => {
      const newest = snapshots.at(-1);
      return newest !== undefined && now - newest.takenAt < SNAPSHOT_INTERVAL_MS
        ? Effect.succeed(undefined)
        : takeSnapshot(directory, now);
    }),
  );
