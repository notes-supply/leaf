import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { Deferred, Effect, Exit, Fiber } from "effect";
import { RpcClient, type RpcClientError } from "effect/rpc";
import { TestClock } from "effect/testing";

import { landWorkers } from "../src/workers/land.ts";
import { follow, hear, pool, READY_WITHIN_MS, stopping } from "../src/workers/platform.ts";
import { processPool } from "../src/workers/processes.ts";
import { fakeBackend, testLeaf } from "./support.ts";
import { Probe } from "./workers/probe.ts";

const probes = pool(new URL("./workers/probe.ts", import.meta.url), 1);
const STARTS_MS = 90_000;
const TURNS = 200;
const asked = <A, E>(
  ask: (client: RpcClient.FromGroup<typeof Probe, RpcClientError.RpcClientError>) => Effect.Effect<A, E>,
  transport = probes,
) => Effect.runPromise(Effect.scoped(Effect.flatMap(RpcClient.make(Probe), ask)).pipe(Effect.provide(transport)));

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

const counted = (metrics: string) => Number(/^leaf_database_checkpoint_seconds_count (\d+)/m.exec(metrics)?.[1] ?? 0);

const SRC = join(import.meta.dir, "..", "src");
function workerEntries(): string[] {
  const found: string[] = [];
  for (const file of new Bun.Glob("**/*.ts").scanSync({ cwd: SRC })) {
    const text = readFileSync(join(SRC, file), "utf8");
    for (const m of text.matchAll(/(?:ENTRY = |pool\()new URL\("(\.\/[^"]+)", import\.meta\.url\)/g))
      if (m[1]) found.push(join(SRC, dirname(file), m[1]));
  }
  return found.toSorted();
}
const loadsWith = (path: string): string[] =>
  new Bun.Transpiler({ loader: "ts" })
    .scanImports(readFileSync(path, "utf8"))
    .filter((i) => i.kind !== "dynamic-import")
    .map((i) => i.path);

describe("Leaf's workers", () => {
  it("warns once per large climb and stays quiet through normal growth between collections", () => {
    const child = Bun.spawnSync([process.execPath, join(import.meta.dir, "workers", "heap-pongs.ts")], {
      timeout: 5000,
    });
    expect(child.exitCode).toBe(0);
    const reports = child.stdout
      .toString()
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .filter((line) => line.message === "heap_stalled");
    expect(reports.map((line) => line.annotations.heapUsed)).toEqual([19 * 1024 * 1024, 23 * 1024 * 1024]);
    for (const line of reports) {
      expect(line.level).toBe("WARN");
      const row = line.annotations;
      expect(row.growth).toBeGreaterThanOrEqual(150 * 1024 * 1024);
      expect(row.rss).toBeGreaterThan(0);
      expect(row.unchangedMs).toBeGreaterThanOrEqual(40);
      expect(row.growth).toBe(row.heapTotal - 32 * 1024 * 1024);
    }
  });

  it("reports CPU and repeated warnings while the serving thread cannot answer", () => {
    const child = Bun.spawnSync([process.execPath, join(import.meta.dir, "workers", "blocked.ts")], { timeout: 5000 });
    expect(child.exitCode).toBe(0);
    const lines = child.stdout.toString().trim().split("\n");
    const during = lines.slice(lines.indexOf("blocked") + 1, lines.indexOf("resumed")).map((line) => JSON.parse(line));
    expect(lines).toContain("blocked");
    expect(lines).toContain("resumed");
    const sample = during.find((line) => line.message === "memory_sample")?.annotations;
    expect(sample.rss).toBeGreaterThan(0);
    expect(sample.intervalMs).toBeGreaterThan(0);
    expect(sample.processCpuMs).toBeGreaterThan(0);
    expect(sample.threads.length).toBeLessThanOrEqual(5);
    if (process.platform === "linux") {
      const busiest = sample.threads[0];
      expect(busiest.tid).toBe(sample.servingTid);
      expect(busiest.name).toBeTruthy();
      expect(busiest.cpuMs).toBeGreaterThan(0);
    }
    const reports = during.filter((line) => line.message === "serving_silent").map((line) => line.annotations);
    expect(reports.length).toBeGreaterThanOrEqual(2);
    expect(reports[0].rss).toBeGreaterThan(0);
    expect(reports[1].silentMs).toBeGreaterThan(reports[0].silentMs);
    expect(reports[1].intervalMs).toBeGreaterThan(0);
    if (process.platform === "linux")
      expect(reports[0].threads).toContainEqual({
        tid: reports[0].servingTid,
        name: expect.any(String),
        cpuMs: expect.any(Number),
      });
  });

  it("each start on two small files, their own modules loaded after Bun's start-up collection", () => {
    const entries = workerEntries();
    expect(entries.map((e) => e.slice(SRC.length + 1))).toEqual([
      "workers/checkpointer.ts",
      "workers/grower.ts",
      "workers/measurer.ts",
      "workers/relayer.ts",
    ]);
    for (const entry of [...entries, join(SRC, "workers/watchdog.ts")])
      expect([entry, loadsWith(entry).map((p) => basename(p))]).toEqual([entry, ["start.ts"]]);
    expect(loadsWith(join(SRC, "workers", "start.ts"))).toEqual([]);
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
      const [stopped, after] = await asked((client) =>
        Effect.all([Effect.exit(client.Exit()), client.Echo({ text: "again" }).pipe(Effect.retry({ times: 12 }))]),
      );
      expect(Exit.isFailure(stopped) && String(stopped.cause)).toContain("The worker stopped");
      expect(after).toBe("again");
    },
    STARTS_MS,
  );

  it(
    "keeps a catch-up slot in one child, replaces an exited child and reaps it on shutdown",
    async () => {
      const children = processPool(new URL("./workers/probe.ts", import.meta.url), 1);
      const replacement = await asked(
        (client) =>
          Effect.gen(function* () {
            const first = yield* client.Pid();
            expect(first).not.toBe(process.pid);
            expect(yield* client.Pid()).toBe(first);
            expect(Exit.isFailure(yield* Effect.exit(client.Exit()))).toBe(true);
            const next = yield* client.Pid().pipe(Effect.retry({ times: 12 }));
            expect(next).not.toBe(first);
            expect(next).not.toBe(process.pid);
            expect(yield* client.Echo({ text: "fresh" })).toBe("fresh");
            return next;
          }),
        children,
      );
      expect(() => process.kill(replacement, 0)).toThrow();
    },
    STARTS_MS,
  );

  it("answer an outpost at once and keep later buyers in order until its worker closes", async () => {
    const closed = Deferred.makeUnsafe<void>();
    const land = Effect.acquireRelease(Effect.succeed("made"), () => Deferred.await(closed));
    const starts: number[] = [];
    const buy = (gate: number) => landWorkers.run("outpost")(Effect.sync(() => starts.push(gate)));
    await Effect.runPromise(
      Effect.gen(function* () {
        expect(yield* landWorkers.run("outpost")(land)).toBe("made");
        const second = yield* Effect.forkChild(buy(2), { startImmediately: true });
        const third = yield* Effect.forkChild(buy(3), { startImmediately: true });
        yield* TestClock.adjust("11 seconds");
        expect(landWorkers.status()).toMatchObject({ active: { kind: "outpost" }, waiting: 2 });
        expect(starts).toEqual([]);
        yield* Deferred.succeed(closed, undefined);
        yield* Fiber.join(second);
        yield* Fiber.join(third);
        yield* landWorkers.drained;
      }).pipe(Effect.ensuring(Deferred.succeed(closed, undefined)), Effect.provide(TestClock.layer())),
    );
    expect(starts).toEqual([2, 3]);
    expect(landWorkers.status().active).toBeNull();
  });

  it("let a land worker's turn go though, once ended, it never says it closed", async () => {
    const ended: string[] = [];
    const worker = {
      ready: () => false,
      closed: Deferred.makeUnsafe<void>(),
      ask: () => void ended.push("asked"),
      end: () => void ended.push("ended"),
    };
    // As a finalizer runs it: nothing interrupts it.
    const began = performance.now();
    await Effect.runPromise(Effect.uninterruptible(stopping(worker, true, 50)));
    expect(ended).toEqual(["ended"]);
    expect(performance.now() - began).toBeLessThan(5000);
  });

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
    expect(READY_WITHIN_MS).toBeGreaterThanOrEqual(5000);
  });

  it("end a worker stopped before it is ready at once, not after the time it has to stop, and answer what it was asked", async () => {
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

  it("checkpoint a database on a disk every second, while Leaf's own connection syncs nothing", async () => {
    const path = join(process.env["TMPDIR"] ?? "/tmp", `workers-${crypto.randomUUID()}.db`);
    const leaf = testLeaf({ now: Date.now() }, fakeBackend().fetcher, { databasePath: path });
    try {
      expect(await leaf.query((sql) => sql`PRAGMA synchronous`)).toEqual([{ synchronous: 1 }]);
      for (let k = 0; k < 50; k++)
        // oxlint-disable-next-line no-await-in-loop -- one write after another, each its own commit
        await leaf.query((sql) => sql`INSERT INTO awards (player_id, id, at) VALUES (${`p${k}`}, 'a', ${k})`);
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
