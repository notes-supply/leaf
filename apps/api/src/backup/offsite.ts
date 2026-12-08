import { join } from "node:path";

import { S3Client } from "bun";
import { Context, Effect, FileSystem, Layer, Option, Redacted, Ref, Schedule, Schema } from "effect";

import { type Snapshot, snapshotsIn, type SnapshotsUnreadable } from "./snapshot.ts";

export class UploadFailed extends Schema.TaggedError<UploadFailed>()("UploadFailed", {
  snapshot: Schema.String,
  cause: Schema.Defect(),
}) {}

export class MarkerFailed extends Schema.TaggedError<MarkerFailed>()("MarkerFailed", {
  doing: Schema.Literals(["reading", "writing"]),
  cause: Schema.Defect(),
}) {}

export interface BucketConfig {
  readonly endpoint: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: Redacted.Redacted;
}

export class Offsite extends Context.Service<
  Offsite,
  {
    readonly upload: (name: string, path: string) => Effect.Effect<void, UploadFailed>;
  }
>()("leaf/backup/Offsite") {
  static readonly bucket = (config: BucketConfig) =>
    Layer.sync(Offsite, () => {
      const client = new S3Client({
        ...config,
        secretAccessKey: Redacted.value(config.secretAccessKey),
        region: "auto",
      });
      return Offsite.of({
        upload: (name, path) =>
          Effect.tryPromise({
            try: () => client.write(name, Bun.file(path), { type: "application/vnd.sqlite3" }),
            catch: (cause) => new UploadFailed({ snapshot: name, cause }),
          }).pipe(Effect.asVoid),
      });
    });
}

export const RETRY = Schedule.spaced("10 minutes");

// It does not look like a snapshot, so it is never pruned.
const COPIED = "offsite-copied";

const lastCopied = (directory: string) =>
  FileSystem.FileSystem.use((fs) => fs.readFileString(join(directory, COPIED))).pipe(
    Effect.map(Option.some),
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeedNone),
    Effect.mapError((cause) => new MarkerFailed({ doing: "reading", cause })),
  );

// It is written under another name and renamed, so the record is never half written.
const markCopied = (directory: string, name: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const marker = join(directory, COPIED);
      const unfinished = yield* Effect.acquireRelease(
        Effect.sync(() => `${marker}.${crypto.randomUUID()}.partial`),
        (path) => Effect.ignore(fs.remove(path, { force: true })),
      );
      yield* fs.writeFileString(unfinished, name);
      yield* fs.rename(unfinished, marker);
    }),
  ).pipe(Effect.mapError((cause) => new MarkerFailed({ doing: "writing", cause })));

export const copiedLast = (directory: string) =>
  Effect.gen(function* () {
    const name = yield* lastCopied(directory);
    const snapshots = yield* snapshotsIn(directory);
    return Option.flatMap(name, (copied) => Option.fromUndefinedOr(snapshots.find((one) => one.name === copied)));
  });

export interface Copied {
  readonly snapshot: Snapshot;
  readonly now: boolean;
}

export const copyNewest = (
  directory: string,
  taken: Ref.Ref<Option.Option<string>>,
): Effect.Effect<Option.Option<Copied>, CopyFailed, Offsite | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const newest = (yield* snapshotsIn(directory)).at(-1);
    if (newest === undefined) return Option.none();
    if (Option.contains(yield* lastCopied(directory), newest.name))
      return Option.some({ snapshot: newest, now: false });
    if (!Option.contains(yield* Ref.get(taken), newest.name)) {
      yield* Offsite.use((offsite) => offsite.upload(newest.name, join(directory, newest.name)));
      yield* Ref.set(taken, Option.some(newest.name));
    }
    yield* markCopied(directory, newest.name);
    return Option.some({ snapshot: newest, now: true });
  });

export type CopyFailed = SnapshotsUnreadable | UploadFailed | MarkerFailed;
