/**
 * Leaf's workers (`src/workers/platform.ts`): one that stops fails what it was asked and is put back,
 * one that says nothing at first is given up as one that stopped, one stopped before it is ready is
 * ended at once, and the database's checkpoints are a worker's.
 *
 * Bun now and then starts a worker that never runs (`READY_WITHIN_MS`), which Leaf gives up and puts
 * back: a test that needs a worker that runs waits for one that does, a worker at a time, not for a
 * time.
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { Deferred, Effect, Exit, Fiber } from "effect";
import { RpcClient, type RpcClientError } from "effect/rpc";
import { TestClock } from "effect/testing";

import { follow, hear, pool, READY_WITHIN_MS } from "../src/workers/platform.ts";
import { fakeBackend, testLeaf } from "./support.ts";
import { Probe } from "./workers/probe.ts";

const probes = pool(new URL("./workers/probe.ts", import.meta.url), 1);
/**
 * The most a test that needs a worker that runs waits for one: what Bun takes to start a thread, and
 * Leaf's give-up of each it starts silent (`READY_WITHIN_MS`), is not work a test can cut. Beside 32
 * busy processors, 10 starts in 200 took past five seconds and 5 never spoke.
 */
const STARTS_MS = 90_000;
/** The turns of the thread a pool let go of has to end a worker not yet ready: far more than it takes. */
const TURNS = 200;
const asked = <A, E>(
  ask: (client: RpcClient.FromGroup<typeof Probe, RpcClientError.RpcClientError>) => Effect.Effect<A, E>,
) => Effect.runPromise(Effect.scoped(Effect.flatMap(RpcClient.make(Probe), ask)).pipe(Effect.provide(probes)));

/** A worker running `entry` that has said its first word: another in place of each Leaf gave up (`hear`). */
async function speaking(entry: URL): Promise<{ worker: Worker; heard: ReturnType<typeof hear> }> {
  for (;;) {
    const worker = new Worker(entry);
    const heard = hear(worker);
    while (!heard.ready && heard.stopped === null)
      // oxlint-disable-next-line no-await-in-loop -- waiting for the worker's first word, or for Leaf to give it up
      await Bun.sleep(10);
    if (heard.ready) return { worker, heard };
  }
}

/** How many checkpoints Leaf's metrics have counted. */
const counted = (metrics: string) => Number(/^leaf_database_checkpoint_seconds_count (\d+)/m.exec(metrics)?.[1] ?? 0);

const SRC = join(import.meta.dir, "..", "src");
/** Every worker entry Leaf starts: each file `pool` is given, as `new URL("./…", import.meta.url)` beside it. */
function workerEntries(): string[] {
  const found: string[] = [];
  for (const file of new Bun.Glob("**/*.ts").scanSync({ cwd: SRC })) {
    const text = readFileSync(join(SRC, file), "utf8");
    for (const m of text.matchAll(/(?:ENTRY = |pool\()new URL\("(\.\/[^"]+)", import\.meta\.url\)/g))
      if (m[1]) found.push(join(SRC, dirname(file), m[1]));
  }
  return found.toSorted();
}
/** What a file imports as it is loaded (not what it imports later, `import()`). */
const loadsWith = (path: string): string[] =>
  new Bun.Transpiler({ loader: "ts" })
    .scanImports(readFileSync(path, "utf8"))
    .filter((i) => i.kind !== "dynamic-import")
    .map((i) => i.path);

describe("Leaf's workers", () => {
  it("each start on two small files, their own modules loaded after Bun's start-up collection", () => {
    // Bun collects a worker's heap as its entry has run; on a heap of Leaf's modules, with other
    // workers collecting at once, that collection could never end (`workers/start.ts`).
    const entries = workerEntries();
    expect(entries.map((e) => e.slice(SRC.length + 1))).toEqual([
      "country/plan-thread.ts",
      "country/site-thread.ts",
      "play/catchup-worker.ts",
      "workers/checkpointer.ts",
    ]);
    for (const entry of entries)
      expect([entry, loadsWith(entry).map((p) => basename(p))]).toEqual([entry, ["start.ts"]]);
    expect(loadsWith(join(SRC, "workers", "start.ts"))).toEqual([]);
    // Every worker Leaf starts is one of those: each pool is given one of them, and only the pool makes a worker.
    const sources = [...new Bun.Glob("**/*.ts").scanSync({ cwd: SRC })].map((file) => ({
      file,
      text: readFileSync(join(SRC, file), "utf8"),
    }));
    const pools = sources.flatMap(({ file, text }) =>
      file === "workers/platform.ts" ? [] : [...text.matchAll(/\bpool\(/g)].map(() => file),
    );
    expect(pools.length).toBe(entries.length);
    expect(sources.filter(({ text }) => /new (globalThis\.)?Worker\(/.test(text)).map(({ file }) => file)).toEqual([
      "workers/platform.ts",
    ]);
  });

  it(
    "fail what a worker that stops was asked, and ask another in its place",
    async () => {
      // Asked again while the pool's next worker is one Leaf gave up: each answers when one that runs does.
      const [stopped, after] = await asked((client) =>
        Effect.all([Effect.exit(client.Exit()), client.Echo({ text: "again" }).pipe(Effect.retry({ times: 12 }))]),
      );
      expect(Exit.isFailure(stopped) && String(stopped.cause)).toContain("The worker stopped");
      expect(after).toBe("again");
    },
    STARTS_MS,
  );

  it("give up a worker that says nothing at first, as one that stopped, and end it", async () => {
    const worker = new Worker(new URL("./workers/silent.ts", import.meta.url));
    const heard = hear(worker, 50);
    const stopped: string[] = [];
    follow(
      worker,
      () => {},
      (message) => void stopped.push(message),
    );
    await Effect.runPromise(Deferred.await(heard.closed));
    expect(stopped).toEqual(["The worker stopped: it said nothing in its first 50 ms"]);
    expect(heard.ready).toBe(false);
    // Bun's workers start in well under a second, and within two on a machine at a load of 60.
    expect(READY_WITHIN_MS).toBeGreaterThanOrEqual(5000);
  });

  it("end a worker stopped before it is ready at once, not after the time it has to stop, and answer what it was asked", async () => {
    // The pool's worker, made as Leaf makes it, counted: one that never speaks, nor hears a word to
    // stop, and that Leaf would give up only after a minute (`hear`).
    const made: { worker: Worker; ended: number }[] = [];
    const Real = globalThis.Worker;
    class Counted extends Real {
      constructor(entry: string | URL) {
        super(entry);
        hear(this, 60_000);
        made.push({ worker: this, ended: 0 });
      }
      override terminate(): void {
        const one = made.find((m) => m.worker === this);
        if (one) one.ended++;
        super.terminate();
      }
    }
    globalThis.Worker = Counted;
    // Asked something once its worker is made, then let go of, on a clock that does not move: an end
    // that waited for the worker to stop, or for its time to stop to run out, would never come.
    const asking = Effect.scoped(
      Effect.gen(function* () {
        const client = yield* RpcClient.make(Probe);
        const echo = yield* Effect.forkChild(client.Echo({ text: "never heard" }));
        while (made.length === 0) yield* Effect.yieldNow;
        return echo;
      }),
    ).pipe(
      Effect.flatMap((echo) => Fiber.await(echo)),
      Effect.provide(pool(new URL("./workers/silent.ts", import.meta.url), 1)),
      Effect.provide(TestClock.layer()),
    );
    try {
      const ended = Effect.runPromise(asking).then((exit) => ({ exit }));
      const waited = (async () => {
        // oxlint-disable-next-line no-await-in-loop -- a turn of the thread at a time
        for (let n = 0; n < TURNS; n++) await new Promise((resolve) => setImmediate(resolve));
        return { exit: null };
      })();
      const { exit } = await Promise.race([ended, waited]);
      // Ended within a count of turns, by being ended, not by being told to stop and waited for; and
      // what it was asked is answered (let go of with it), not left waiting for a worker.
      expect(exit !== null && Exit.isFailure(exit)).toBe(true);
      expect(made.map((m) => m.ended)).toEqual([1]);
    } finally {
      globalThis.Worker = Real;
    }
  });

  it(
    "tell whoever follows a worker later what it said and that it stopped before then",
    async () => {
      const { worker, heard } = await speaking(new URL("./workers/probe.ts", import.meta.url));
      const said: unknown[] = [];
      follow(
        worker,
        (data) => void said.push(data),
        () => {},
      )();
      // Effect's word that a worker is ready, kept from before anyone followed it.
      expect(said).toEqual([[0]]);
      worker.terminate();
      await Effect.runPromise(Deferred.await(heard.closed));
      const stopped: string[] = [];
      follow(
        worker,
        () => {},
        (message) => void stopped.push(message),
      );
      expect(stopped).toEqual(["The worker stopped"]);
    },
    STARTS_MS,
  );

  // A checkpoint worker Leaf gave up fails its checkpoint, and Leaf asks again a minute later
  // (`AFTER_FAILING`, `checkpoints.ts`): two checkpoints may be that minute and more away.
  it("checkpoint a database on a disk every second, while Leaf's own connection syncs nothing", async () => {
    const path = join(process.env["TMPDIR"] ?? "/tmp", `workers-${crypto.randomUUID()}.db`);
    const leaf = testLeaf({ now: Date.now() }, fakeBackend().fetcher, { databasePath: path });
    try {
      expect(await leaf.query((sql) => sql`PRAGMA synchronous`)).toEqual([{ synchronous: 1 }]);
      for (let k = 0; k < 50; k++)
        // oxlint-disable-next-line no-await-in-loop -- one write after another, each its own commit
        await leaf.query((sql) => sql`INSERT INTO awards (player_id, id, at) VALUES (${`p${k}`}, 'a', ${k})`);
      // A checkpoint begun after these writes copies them: two more than were counted by now, since one may have been under way.
      const before = counted(await leaf.metrics());
      let metrics = await leaf.metrics();
      while (counted(metrics) < before + 2) {
        // oxlint-disable-next-line no-await-in-loop -- asked again after a moment
        await Bun.sleep(100);
        // oxlint-disable-next-line no-await-in-loop -- one look at a time
        metrics = await leaf.metrics();
      }
      expect(counted(metrics)).toBeGreaterThanOrEqual(before + 2);
      expect(metrics).toMatch(/^leaf_database_log_pages_not_copied 0$/m);
    } finally {
      await leaf.dispose();
    }
  }, 90_000);
});
