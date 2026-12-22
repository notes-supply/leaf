import { afterEach, describe, expect, it } from "bun:test";

import { LIVE_PATH, livePath, PAGE_ERRORS_PATH, playerId } from "@sequoia-leaf/core";
import type { FrameReport } from "@sequoia-leaf/core/page-errors.ts";
import { readView as readYardView } from "@sequoia-leaf/factory";
import { near } from "@sequoia-leaf/factory/test/near.ts";
import { Effect, FileSystem } from "effect";

import type { Settings } from "../src/config.ts";
import { scheduledSync } from "../src/jobs.ts";
import { background, Tripwire } from "../src/memory.ts";
import { containerSample } from "../src/metrics.ts";
import { PlayTimes } from "../src/play/timing.ts";
import { writerWatch } from "../src/writer-watch.ts";
import { LiveClient } from "./live-client.ts";
import { asPage, fakeBackend, type Fetcher, type LogLine, rejection, sample, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 10, 25, 12);

const clock = { now: T0 };
let logged: LogLine[] = [];
let started: { leaf: ReturnType<typeof testLeaf>; app: ReturnType<ReturnType<typeof testLeaf>["app"]> } | null = null;
const closing: (() => unknown)[] = [];

function start(slow = 0, config: Partial<Settings> = {}, logLevel: "Info" | "Warn" = "Warn", memory?: Tripwire) {
  clock.now = T0;
  logged = [];
  const fake = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  const fetcher: Fetcher = (url, init) => Bun.sleep(slow).then(() => fake.fetcher(url, init));
  const leaf = testLeaf(clock, fetcher, config, { logged, logLevel, ...(memory ? { memory } : {}) });
  started = { leaf, app: leaf.app() };
  return started;
}

afterEach(async () => {
  await Promise.all(closing.splice(0).map((close) => close()));
  await started?.app.dispose();
  await started?.leaf.dispose();
  started = null;
});

function freePort(): number {
  const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const { port } = probe;
  void probe.stop(true);
  return port ?? 0;
}

const lines = (message: string) => logged.filter((line) => line.message === message);

const asAlice = (method: string, body?: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method,
  headers: { Cookie: "seq_session=alice-token", Origin: ORIGIN, "Content-Type": "application/json", ...headers },
  ...(body === undefined ? {} : { body: JSON.stringify(asPage("/v1/game/play/works", body)) }),
});

describe("requests", () => {
  it("reports a memory jump once, with bounded route templates and no request values", async () => {
    const mb = 1024 * 1024;
    const memory = new Tripwire(200 * mb);
    const { leaf, app } = start(0, {}, "Warn", memory);
    await Promise.all(Array.from({ length: 20 }, () => app.request("/healthz")));
    const reply = await app.request(`/v1/game/people/${alice}?secret=private`);
    const bytes = (await reply.arrayBuffer()).byteLength;
    memory.gateway = { since: performance.now(), frames: 3, bytes: 713 };
    await leaf.run(Effect.forEach([210, 390, 390, 381], (n) => memory.check(n * mb)).pipe(background("tend_sweep")));
    const reports = lines("memory_surge");
    expect(reports).toHaveLength(1);
    const report = reports[0]?.annotations;
    expect(report).toMatchObject({
      growth: 180 * mb,
      minuteGrowth: 190 * mb,
      arrayBuffers: expect.any(Number),
      rss: 390 * mb,
      lanes: 0,
      copies: 0,
      rooms: 0,
      jobs: [],
      background: { tend_sweep: { startedAt: T0, running: true } },
      gateway: { frames: 3, bytes: 713 },
    });
    expect(memory.background.get("tend_sweep")?.running).toBe(false);
    expect(report?.routes).toHaveLength(20);
    expect(report?.routes).toContainEqual({ route: "/v1/game/people/:player", bytes });
    expect(JSON.stringify(report)).not.toContain(alice);
    expect(JSON.stringify(report)).not.toContain("private");
  });

  it("reports a surge and never collects by hand", async () => {
    const mb = 1024 * 1024;
    const memory = new Tripwire(700 * mb);
    const { leaf } = start(0, {}, "Warn", memory);
    await leaf.run(Effect.forEach([768, 601, 590, 591, 800, 512, 820], (n) => memory.check(n * mb)));
    expect(lines("memory_surge").map((line) => line.annotations.rss)).toEqual([768, 800, 820].map((n) => n * mb));
    expect(lines("memory_collected")).toHaveLength(0);
  });

  it("reports 200 MiB of growth within a minute even across a dip, then follows the rise", () => {
    const mb = 1024 * 1024;
    const watch = new Tripwire(300 * mb, 0);
    for (const [i, n] of [240, 260, 280, 300, 320, 340, 360, 380, 400, 390, 410, 439].entries())
      expect(watch.sample(n * mb, (i + 1) * 5000)).toBeUndefined();
    expect(watch.sample(440 * mb, 65_020)).toMatchObject({ growth: mb, minuteGrowth: 200 * mb });
    expect(watch.sample(441 * mb, 70_000)?.rss).toBe(441 * mb);
    expect(watch.sample(440 * mb, 75_000)).toBeUndefined();
  });

  it("forgets an old low and still reports small rises near the limit", () => {
    const mb = 1024 * 1024;
    const watch = new Tripwire(500 * mb, 0);
    expect(watch.sample(610 * mb, 5_000)).toBeUndefined();
    expect(watch.sample(710 * mb, 65_000)).toBeUndefined();
    expect(watch.sample(768 * mb, 70_000)?.rss).toBe(768 * mb);
    expect(watch.sample(770 * mb, 75_000)?.rss).toBe(770 * mb);
    expect(watch.sample(768 * mb, 80_000)).toBeUndefined();
  });

  it("are counted by method, route template and status, with how long they took; /metrics is not on Leaf's own port", async () => {
    const { leaf, app } = start();
    await app.request("/healthz");
    await app.request("/healthz");
    await app.request("/nope/abc");
    expect((await app.request("/metrics")).status).toBe(404);
    expect((await app.request(`/v1/game/people/${alice}`)).status).toBe(401);

    const text = await leaf.metrics();
    expect(sample(text, "http_requests_total", { method: "GET", route: "/healthz", status: "200" })).toBe(2);
    expect(sample(text, "http_requests_total", { method: "GET", route: "unmatched", status: "404" })).toBe(2);
    expect(sample(text, "http_requests_total", { route: "/v1/game/people/:player", status: "401" })).toBe(1);
    expect(sample(text, "http_request_duration_seconds_count", { route: "/healthz", status: "200" })).toBe(2);
    expect(sample(text, "http_request_duration_seconds_bucket", { route: "/healthz", le: "+Inf" })).toBe(2);
    expect(text).not.toContain("abc");
    expect(text).not.toContain(alice);
  });

  it("answering 5xx are logged once each, a 500 as an error with the defect behind it", async () => {
    const { leaf, app } = start();
    await leaf.query((sql) => sql`DROP TABLE accounts`);

    expect((await app.request("/v1/me", asAlice("GET"))).status).toBe(500);

    expect(lines("http_error")).toEqual([
      expect.objectContaining({
        level: "ERROR",
        annotations: { method: "GET", route: "/v1/me", status: 500, code: "internal_error", ms: expect.any(Number) },
        cause: expect.stringContaining("no such table"),
      }),
    ]);
    expect(logged).toHaveLength(1);
    expect(sample(await leaf.metrics(), "http_requests_total", { route: "/v1/me", status: "500" })).toBe(1);
  });

  it("keeps the largest writer pause within each overlapping request, up to the reply", async () => {
    let now = 0n;
    const pending = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const fetcher: Fetcher = async () => {
      if (now === 0n) {
        now += 1_600_000_000n;
        writerWatch.spent("map", 1_200_000_000n);
        pending.resolve();
        await finish.promise;
      } else {
        now += 1_100_000_000n;
        writerWatch.spent("load", 150_000_000n);
        writerWatch.spent("load", 700_000_000n);
      }
      return Response.json(sessionOf(alice, "Alice", "CAPTAIN"));
    };
    logged = [];
    const leaf = testLeaf({ now: T0, monotonic: () => now }, fetcher, {}, { logged });
    const app = leaf.app();
    started = { leaf, app };
    const first = app.request("/v1/me", asAlice("GET"));
    await pending.promise;
    // Let the writer yield before the second request. That request answers in one turn.
    await Bun.sleep(10);
    const second = await app.request("/v1/me", asAlice("GET", undefined, { Cookie: "seq_session=second" }));
    finish.resolve();
    expect([(await first).status, second.status]).toEqual([200, 200]);
    const slow = lines("http_slow").map((line) => line.annotations);
    expect(slow).toHaveLength(2);
    expect(slow[0]).toMatchObject({ ms: 1100, writerMaxMs: 1098, writerPartsMs: { load: 850 } });
    expect(slow[1]).toMatchObject({ ms: 2700, writerMaxMs: 1598, writerPartsMs: { map: 1200 } });
  });

  it("slower than a second are logged as slow", async () => {
    const { app } = start(1100);

    expect((await app.request("/v1/game/me", asAlice("GET"))).status).toBe(200);

    const slow = lines("http_slow");
    expect(slow).toEqual([
      expect.objectContaining({
        level: "WARN",
        annotations: {
          method: "GET",
          route: "/v1/game/me",
          status: 200,
          ms: expect.any(Number),
          writerMaxMs: expect.any(Number),
        },
      }),
    ]);
    // Waiting a second for a backend with a free writer is not a second-long pause.
    expect(Number(slow[0]?.annotations.writerMaxMs)).toBeLessThan(1000);
  });
});

describe("Live", () => {
  it("counts an opening let in as one request, 101, and one refused by its reason, logged", async () => {
    const { leaf } = start();
    const server = await leaf.serve();
    closing.push(server.close);
    const refused = await fetch(`${server.origin}${livePath("town")}`, {
      headers: { Upgrade: "websocket", Connection: "Upgrade" },
    });
    expect(refused.status).toBe(401);
    const client = await LiveClient.open(server.origin, { bearer: "alice-token" });
    await client.welcome();

    let text = await leaf.metrics();
    expect(sample(text, "http_requests_total", { route: LIVE_PATH, status: "401" })).toBe(1);
    expect(sample(text, "http_requests_total", { route: LIVE_PATH, status: "101" })).toBe(1);
    expect(sample(text, "leaf_live_refused_total", { reason: "unauthorized" })).toBe(1);
    expect(sample(text, "leaf_live_opened_total")).toBe(1);
    expect(sample(text, "leaf_live_players")).toBe(1);
    expect(sample(text, "leaf_live_connections")).toBe(1);
    expect(sample(text, "leaf_live_rooms")).toBe(1);
    expect(lines("live_refused")).toEqual([
      expect.objectContaining({ level: "WARN", annotations: { code: "unauthorized", status: 401, player: null } }),
    ]);

    client.close();
    await client.ended();
    const closedThrough = async (turns = 10_000): Promise<string> => {
      const now = await leaf.metrics();
      if (sample(now, "leaf_live_connections") === 0 || turns === 0) return now;
      await new Promise((resolve) => setImmediate(resolve));
      return closedThrough(turns - 1);
    };
    text = await closedThrough();
    expect(sample(text, "leaf_live_closed_total", { how: "page" })).toBe(1);
    expect(sample(text, "leaf_live_connections")).toBe(0);
  });
});

describe("the play service", () => {
  it("divides elapsed time once when jobs overlap and rounds to the same millisecond as HTTP", () => {
    const times = new PlayTimes(0n);
    times.begin("lane", 600_000n);
    times.begin("lane", 800_000n);
    times.end("lane", 1_200_000n);
    times.begin("play", 1_200_000n);
    times.begin("worker", 1_800_000n);
    times.end("lane", 2_000_000n);
    times.begin("play", 2_000_000n);
    times.spent("codec", 3_000_000n, 2_000_000n);
    times.end("play", 6_000_000n);
    times.end("worker", 7_800_000n);
    times.end("play", 8_400_000n);
    const line = times.report(9_200_000n);
    expect(line?.requestMs).toEqual({ entry: 1, play: 1, worker: 4, codec: 2, reply: 1 });
    expect(line?.workerMs).toBe(6);
  });

  it("reports a slow open's longest codec call separately from its total and its catch-up", async () => {
    let now = 0n;
    const fake = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
    logged = [];
    // Make each synchronous codec operation take 110 ms on the hand clock.
    let step = 110_000_000n;
    const leaf = testLeaf({ now: T0, monotonic: () => (now += step) }, fake.fetcher, {}, { logged });
    const app = leaf.app();
    started = { leaf, app };
    expect((await app.request("/v1/game/play/works", asAlice("GET"))).status).toBe(200);
    const first = lines("http_slow")[0]?.annotations;
    const jobs = await leaf.metrics();
    const spent = (phase: string) =>
      Math.round(1000 * (sample(jobs, "leaf_play_job_seconds_sum", { game: "works", kind: "open", phase }) ?? -1));
    expect(spent("codec")).toBeGreaterThan(110);
    expect(first).toMatchObject({
      codecMaxMs: 110,
      codecMs: spent("codec"),
      catchupMs: spent("simulation"),
      workerMs: 0,
    });
    expect(Number(first?.writerMaxMs)).toBeGreaterThanOrEqual(110);
    const parts = first?.requestMs;
    if (!parts || typeof parts !== "object") throw new Error("Missing request breakdown");
    expect(parts).toMatchObject({ codec: spent("codec"), sqlite: spent("sqlite") });
    expect(Object.values(parts).reduce<number>((a, b) => a + Number(b), 0)).toBe(Number(first?.ms));
    // The next open reuses the copy. Give even a short read a slow line.
    step = 1_100_000_000n;
    expect((await app.request("/v1/game/play/works", asAlice("GET"))).status).toBe(200);
    const second = lines("http_slow")[1]?.annotations;
    expect(second).toMatchObject({ codecMs: 0, codecMaxMs: 0 });
  });

  it("counts a Works command by what became of it, and where its job's time went", async () => {
    const { leaf, app } = start();
    const opened = await app.request("/v1/game/play/works", asAlice("GET"));
    const tick = readYardView(Object(await opened.json()).state)?.clock ?? 0;
    const sent = await app.request(
      "/v1/game/play/works",
      asAlice("POST", {
        player: alice,
        commands: [
          { id: "w-1", do: "build", kind: "gatherer", ...near(-4, -3), dir: 0, tick },
          { id: "w-2", do: "remove", x: 2, y: 2, tick },
        ],
      }),
    );
    expect(Object(await sent.json()).results).toEqual([
      { id: "w-1", notes: [] },
      { id: "w-2", refused: expect.any(String) },
    ]);
    expect((await app.request("/v1/game/play/works", asAlice("POST", { player: alice, commands: [{}] }))).status).toBe(
      400,
    );

    const text = await leaf.metrics();
    expect(sample(text, "leaf_works_batch_buffer_growth_bytes_count")).toBe(1);
    expect(sample(text, "leaf_play_commands_total", { game: "works", outcome: "taken" })).toBe(1);
    expect(sample(text, "leaf_play_commands_total", { game: "works", outcome: "refused" })).toBe(1);
    expect(sample(text, "leaf_play_commands_total", { game: "works", outcome: "invalid" })).toBe(1);
    for (const phase of ["queue", "simulation", "codec", "sqlite", "other"]) {
      expect(sample(text, "leaf_play_job_seconds_count", { game: "works", kind: "batch", phase })).toBe(1);
    }
    expect(logged).toEqual([]);
  });

  it("says how long the state due a tend longest has been due, by game", async () => {
    const { leaf } = start();
    expect(sample(await leaf.metrics(), "leaf_play_overdue_seconds", { game: "works" })).toBe(0);
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at) VALUES (${alice}, 'works', 1, '{}', ${T0}, ${T0 - 40 * 60_000})`,
    );

    expect(sample(await leaf.metrics(), "leaf_play_overdue_seconds", { game: "works" })).toBe(2400);
  });
});

describe("scheduled jobs", () => {
  it("count each run that did its work or failed, each failure, and the last success; 0 until there is one", async () => {
    const { leaf } = start();
    const run = (result: Effect.Effect<{ readonly status: "busy" } | undefined, string>) =>
      leaf.run(scheduledSync("credit", () => result));
    const series = async () => {
      const text = await leaf.metrics();
      return [
        "background_job_runs_total",
        "background_job_failures_total",
        "background_job_last_success_timestamp_seconds",
      ].map((name) => sample(text, name, { name: "credit_sync" }));
    };

    await run(Effect.succeed(undefined));
    expect(await series()).toEqual([undefined, undefined, undefined]);
    await run(Effect.fail("the feed is down"));
    expect(await series()).toEqual([1, 1, 0]);
    clock.now += 60_000;
    await run(Effect.succeed({ status: "busy" }));
    expect(await series()).toEqual([2, 1, (T0 + 60_000) / 1000]);
    expect(lines("The scheduled recent credit sync failed")).toHaveLength(1);
  });
});

const report = {
  page: "town",
  kind: "error",
  version: "abc123",
  browser: "firefox",
  message: "x is undefined",
  stack: "at draw (town.js:1:2)",
};

describe("pages' reports of their failures", () => {
  it("keeps opening measurements out of warnings and failures, including from already open Works tabs", async () => {
    const { leaf, app } = start(0, {}, "Info");
    const page = { ...report, page: "works", stack: "", build: "a".repeat(40) };
    const measurements = [
      { ...page, kind: "field", message: "first paint 89 ms" },
      { ...page, message: "Works view fine: hardware WebGL" },
      { ...page, message: "Works floor: NVIDIA, Direct3D 11; parallel compile yes; ready 87 ms after it was sent" },
    ];
    await Promise.all(
      measurements.map(async (m) => {
        expect((await app.request(PAGE_ERRORS_PATH, asAlice("POST", m))).status).toBe(204);
      }),
    );
    expect(lines("page_report")).toHaveLength(measurements.length);
    for (const m of measurements) {
      expect(lines("page_report")).toContainEqual(
        expect.objectContaining({ level: "INFO", annotations: { player: alice, ...m } }),
      );
    }
    expect(lines("page_error")).toHaveLength(0);
    expect(sample(await leaf.metrics(), "leaf_page_errors_total")).toBeUndefined();
    const fault = { ...page, message: "Works floor: the card could not make it, so the floor stays made on the CPU" };
    expect((await app.request(PAGE_ERRORS_PATH, asAlice("POST", fault))).status).toBe(204);
    expect(lines("page_error")).toEqual([
      expect.objectContaining({ level: "WARN", annotations: { player: alice, ...fault } }),
    ]);
    expect(sample(await leaf.metrics(), "leaf_page_errors_total", { page: "works", kind: "error" })).toBe(1);
  });

  it("counts a freeze and logs only its fixed fields even with a session", async () => {
    const { leaf, app } = start();
    const freeze = {
      page: "works",
      kind: "freeze",
      view: "yard",
      press: "town",
      presses: 16,
      version: "abc123",
      browser: "firefox",
      build: "a".repeat(40),
    };
    expect(
      (await app.request(PAGE_ERRORS_PATH, asAlice("POST", { ...freeze, message: "ignored", stack: "ignored" })))
        .status,
    ).toBe(204);
    expect(lines("page_freeze").map((l) => l.annotations)).toEqual([freeze]);
    expect(sample(await leaf.metrics(), "leaf_page_errors_total", { page: "works", kind: "freeze" })).toBe(1);
    expect(
      (await app.request(PAGE_ERRORS_PATH, asAlice("POST", { ...freeze, press: "unrecognised label" }))).status,
    ).toBe(400);
    expect(lines("page_freeze")).toHaveLength(1);
  });

  it("are logged with the player and counted by page and kind", async () => {
    const { leaf, app } = start();

    expect((await app.request(PAGE_ERRORS_PATH, asAlice("POST", report))).status).toBe(204);

    expect(lines("page_error")).toEqual([
      expect.objectContaining({ level: "WARN", annotations: { player: alice, ...report } }),
    ]);
    expect(sample(await leaf.metrics(), "leaf_page_errors_total", { page: "town", kind: "error" })).toBe(1);
  });

  it("are taken ten a minute from a player, the rest let go and counted, and more a minute later", async () => {
    const { leaf, app } = start();
    for (let i = 0; i < 11; i++) {
      // oxlint-disable-next-line no-await-in-loop -- one after another, as a page sends them
      expect((await app.request(PAGE_ERRORS_PATH, asAlice("POST", { ...report, message: `${i}` }))).status).toBe(204);
    }
    expect(lines("page_error").map((line) => line.annotations.message)).toEqual(
      Array.from({ length: 10 }, (_, i) => `${i}`),
    );
    let text = await leaf.metrics();
    expect(sample(text, "leaf_page_errors_total", { page: "town", kind: "error" })).toBe(10);
    expect(sample(text, "leaf_page_errors_dropped_total", { limit: "player" })).toBe(1);

    clock.now += 60_000;
    await app.request(PAGE_ERRORS_PATH, asAlice("POST", report));
    text = await leaf.metrics();
    expect(sample(text, "leaf_page_errors_total", { page: "town", kind: "error" })).toBe(11);
  });

  it("are taken from a page that could not sign in, but not from another site's page or in another shape", async () => {
    const { app } = start();
    const anonymous = {
      method: "POST",
      headers: { Origin: ORIGIN },
      body: JSON.stringify({ ...report, kind: "sign_in" }),
    };

    expect((await app.request(PAGE_ERRORS_PATH, anonymous)).status).toBe(204);
    expect(
      (await app.request(PAGE_ERRORS_PATH, asAlice("POST", report, { Origin: "https://elsewhere.example" }))).status,
    ).toBe(403);
    const odd = await app.request(PAGE_ERRORS_PATH, asAlice("POST", { ...report, kind: "anything" }));
    expect([odd.status, Object(await odd.json()).code]).toEqual([400, "invalid_report"]);
    expect(lines("page_error").map((line) => [line.annotations.player, line.annotations.kind])).toEqual([
      [null, "sign_in"],
    ]);
  });
});

const frameReport: FrameReport = {
  page: "works",
  kind: "slow",
  version: "abc123",
  browser: "chrome",
  watchedSeconds: 59.75,
  frames: 3200,
  slow: { 50: 7, 100: 3, 250: 1, 500: 0, 1000: 0 },
  worstGapMs: 310,
  observer: "long-animation-frame",
  longEntries: [
    {
      durationMs: 302,
      script: {
        file: "works/draw.js",
        functionName: "draw",
        charPosition: 48_211,
        invokerType: "user-callback",
        durationMs: 301,
        forcedLayoutMs: 4,
      },
    },
  ],
  refreshHz: 60,
  hardwareConcurrency: 8,
  deviceMemory: 8,
  devicePixelRatio: 2,
  viewportWidth: 1000,
  viewportHeight: 700,
  focused: true,
  embedded: false,
};

const works: NonNullable<FrameReport["works"]> = {
  renderer: "warp",
  sprites: true,
  sheets: false,
  px: 16,
  wide: 0,
  kept: 3112,
  zoom: { frames: 20, slow: 3 },
  pan: { frames: 180, slow: 0 },
  still: { frames: 3000, slow: 4 },
  parts: { standing: 2, after: 5 },
  worst: {
    ageMs: 1120,
    activity: "zoom",
    px: 32,
    kept: true,
    behind: false,
    part: "standing",
    ms: { delivery: 14, carts: 6, pace: 2, resize: 4, "yard read": 30, "card begin": 4, standing: 240, after: 10 },
    timers: { count: 1, quietMs: 302, firstMs: 302, lastMs: 302, ran: { carts: 1, "live ping": 2 } },
    previous: { "floor check": 72 },
  },
  fenceSamples: 6,
  behind: 3,
  afterBehindMs: 204,
};

describe("pages' reports of their frames", () => {
  it("takes fixed counts on a minute, a frame window and an error, preserving errors without a good reading", async () => {
    const { leaf, app } = start(0, {}, "Info");
    const counts = { px: 0.375, glTextureBytes: 48000000, floorSheets: 44, canvasPixels: 1200 };
    const memory = { ...counts, extra: "discard" };
    const error = { ...report, message: "out of memory", page: "works" };
    const put = (payload: object) => app.request(PAGE_ERRORS_PATH, asAlice("POST", payload));
    expect((await put({ ...error, memory })).status).toBe(204);
    expect((await put({ ...error, memory: { floorSheets: -1 } })).status).toBe(204);
    expect((await put({ ...frameReport, memory })).status).toBe(204);
    expect((await put({ ...frameReport, kind: "memory", memory })).status).toBe(204);
    expect(lines("page_error").map((l) => l.annotations.memory)).toEqual([counts, null]);
    expect(lines("page_slow").map((l) => l.annotations.memory)).toEqual([counts]);
    expect(lines("page_memory").map((l) => l.annotations.memory)).toEqual([counts]);
    expect(await leaf.metrics()).not.toContain("glTextureBytes");
  });

  it("logs the player and diagnostics, and adds bounded series for both slow and quiet windows", async () => {
    const { leaf, app } = start(0, {}, "Info");
    const quiet = {
      ...frameReport,
      build: "0123456789abcdef0123456789abcdef01234567",
      watchedSeconds: 600,
      frames: 36000,
      slow: { 50: 0, 100: 0, 250: 0, 500: 0, 1000: 0 },
      worstGapMs: 17,
      observer: null,
      longEntries: [],
      deviceMemory: null,
    };
    expect(
      (await app.request(PAGE_ERRORS_PATH, asAlice("POST", { ...frameReport, works, anotherField: "discarded" })))
        .status,
    ).toBe(204);
    expect((await app.request(PAGE_ERRORS_PATH, asAlice("POST", quiet))).status).toBe(204);
    expect(lines("page_slow")).toEqual([
      expect.objectContaining({ level: "WARN", annotations: { player: alice, ...frameReport, works } }),
      expect.objectContaining({ level: "INFO", annotations: { player: alice, ...quiet } }),
    ]);

    const text = await leaf.metrics();
    expect(text).not.toContain(quiet.build);
    expect(text).not.toContain(works.renderer);
    const labels = { page: "works", browser: "chrome" };
    for (const [bucket, count] of Object.entries(frameReport.slow)) {
      expect(sample(text, "leaf_page_slow_frames_total", { ...labels, bucket })).toBe(count);
    }
    expect(sample(text, "leaf_page_watched_seconds_total", labels)).toBe(659.75);
    expect(sample(text, "leaf_page_frames_total", labels)).toBe(39200);
    expect(sample(text, "leaf_page_frame_details_dropped_total")).toBe(0);
    expect(sample(text, "leaf_page_errors_total")).toBeUndefined();
  });

  it.each([
    ["shape", { ...works, renderer: "unmasked" }],
    ["shape", { ...works, worst: { ...works.worst, part: "unknown" } }],
    ["shape", { ...works, worst: { ...works.worst, ms: { after: -1 } } }],
    ["shape", { ...works, worst: { ...works.worst, timers: { count: 2, quietMs: -1 } } }],
    ["paths", { ...works, kept: 3201 }],
    ["frames", { ...works, zoom: { frames: 25, slow: 3 } }],
    ["slow", { ...works, zoom: { frames: 20, slow: 2 } }],
    ["activity", { ...works, zoom: { frames: 2, slow: 3 }, pan: { frames: 198, slow: 0 } }],
    ["parts", { ...works, parts: { arbitrary: 7 } }],
    ["fences", { ...works, behind: 7 }],
    ["time", { ...works, afterBehindMs: 931 }],
    ["page", works],
  ] as const)("keeps the window and counts only the dropped detail when the %s check fails", async (reason, detail) => {
    const { leaf, app } = start();
    const base = { ...frameReport, page: reason === "page" ? "town" : "works" };
    const response = await app.request(PAGE_ERRORS_PATH, asAlice("POST", { ...base, works: detail }));
    expect(response.status).toBe(204);
    expect(lines("page_slow").map((line) => line.annotations)).toEqual([
      { player: alice, ...base, detailDropped: reason },
    ]);
    const text = await leaf.metrics();
    const labels = { page: base.page, browser: base.browser };
    expect(sample(text, "leaf_page_frames_total", labels)).toBe(base.frames);
    expect(sample(text, "leaf_page_watched_seconds_total", labels)).toBe(base.watchedSeconds);
    expect(sample(text, "leaf_page_slow_frames_total", { ...labels, bucket: "50" })).toBe(base.slow[50]);
    expect(sample(text, "leaf_page_frame_details_dropped_total")).toBe(1);
    expect(sample(text, "leaf_page_frames_dropped_total")).toBeUndefined();
  });

  it("rejects malformed or oversized reports and reports from other origins", async () => {
    const { leaf, app } = start();
    const bad = [
      { ...frameReport, build: "not-a-commit" },
      { ...frameReport, browser: "attacker-controlled" },
      { ...frameReport, frames: -1 },
      { ...frameReport, slow: { ...frameReport.slow, 250: 4 } },
      { ...frameReport, worstGapMs: 250 },
      { ...frameReport, watchedSeconds: "60" },
      { ...frameReport, observer: "longtask" },
      { ...frameReport, watchedSeconds: 901 },
      { ...frameReport, worstGapMs: 30_001 },
      {
        ...frameReport,
        longEntries: [
          { durationMs: 300, script: { ...frameReport.longEntries[0]?.script, invokerType: "BUTTON#buy" } },
        ],
      },
      { ...frameReport, longEntries: Array.from({ length: 4 }, () => frameReport.longEntries[0]) },
      {
        ...frameReport,
        longEntries: [{ durationMs: 300, script: { ...frameReport.longEntries[0]?.script, file: "x".repeat(97) } }],
      },
      {
        ...frameReport,
        longEntries: [
          { durationMs: 300, script: { ...frameReport.longEntries[0]?.script, file: "play/works/draw.js" } },
        ],
      },
      {
        ...frameReport,
        longEntries: [
          {
            durationMs: 300,
            script: { ...frameReport.longEntries[0]?.script, file: "https://leaf.example/play/draw.js?token=x" },
          },
        ],
      },
    ];
    const answers = await Promise.all(bad.map((body) => app.request(PAGE_ERRORS_PATH, asAlice("POST", body))));
    expect(await Promise.all(answers.map(async (answer) => [answer.status, Object(await answer.json()).code]))).toEqual(
      bad.map(() => [400, "invalid_report"]),
    );

    const huge = await app.request(PAGE_ERRORS_PATH, asAlice("POST", { ...frameReport, pad: "x".repeat(20_000) }));
    expect([huge.status, Object(await huge.json()).code]).toEqual([413, "body_too_large"]);
    expect(
      (await app.request(PAGE_ERRORS_PATH, asAlice("POST", frameReport, { Origin: "https://elsewhere.example" })))
        .status,
    ).toBe(403);
    expect(lines("page_slow")).toEqual([]);
    expect(sample(await leaf.metrics(), "leaf_page_frames_total")).toBeUndefined();
  });

  it("has allowances of its own, so a page full of errors still reports its frames, and the other way round", async () => {
    const { leaf, app } = start(0, {}, "Info");
    const send = (body: unknown, times: number) =>
      Promise.all(Array.from({ length: times }, () => app.request(PAGE_ERRORS_PATH, asAlice("POST", body))));
    await send(report, 11);
    await send(frameReport, 61);
    expect((await app.request(PAGE_ERRORS_PATH, asAlice("POST", report))).status).toBe(204);
    expect(lines("page_slow")).toHaveLength(10);
    expect(lines("page_error")).toHaveLength(10);

    const text = await leaf.metrics();
    expect(sample(text, "leaf_page_frames_dropped_total", { limit: "player" })).toBe(50);
    expect(sample(text, "leaf_page_frames_dropped_total", { limit: "overall" })).toBe(1);
    expect(sample(text, "leaf_page_errors_dropped_total", { limit: "player" })).toBe(2);
    expect(sample(text, "leaf_page_errors_dropped_total", { limit: "overall" })).toBeUndefined();
  });
});

describe("the metrics listener", () => {
  it("reports the whole container and omits unavailable or unlimited readings", async () => {
    const { leaf } = start();
    const readings = await leaf.run(
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const root = yield* fs.makeTempDirectoryScoped();
          const sampleMemory = containerSample(root);
          const absent = yield* sampleMemory;
          yield* fs.writeFileString(root + "/memory.current", "2048\n");
          yield* fs.writeFileString(root + "/memory.max", "max\n");
          const unlimited = yield* sampleMemory;
          yield* fs.writeFileString(root + "/memory.max", "8192\n");
          yield* fs.writeFileString(root + "/memory.peak", "4096\n");
          const capped = yield* sampleMemory;
          return [absent, unlimited, capped];
        }),
      ),
    );
    expect(readings).toEqual([
      undefined,
      { current: 2048, peak: undefined, limit: undefined },
      { current: 2048, peak: 4096, limit: 8192 },
    ]);
    const text = await leaf.metrics();
    expect(sample(text, "leaf_container_memory_current_bytes")).toBe(2048);
    expect(sample(text, "leaf_container_memory_peak_bytes")).toBe(4096);
    expect(sample(text, "leaf_container_memory_limit_bytes")).toBe(8192);
  });

  it("serves /metrics on a port of its own, and nothing else there", async () => {
    const port = freePort();
    const { leaf, app } = start(0, { metrics: { hostname: "127.0.0.1", port } });
    const listener = await leaf.listen();
    closing.push(listener.close);
    await app.request("/healthz");

    const answer = await fetch(`http://127.0.0.1:${port}/metrics`);
    expect(answer.headers.get("content-type")).toContain("text/plain; version=0.0.4");
    const text = await answer.text();
    expect(text).toContain("# TYPE http_requests_total counter");
    expect(sample(text, "http_requests_total", { route: "/healthz" })).toBe(1);
    expect(sample(text, "process_resident_memory_bytes") ?? 0).toBeGreaterThan(0);
    expect((await fetch(`http://127.0.0.1:${port}/healthz`)).status).toBe(404);
  });

  it("stops Leaf starting when its port is taken", async () => {
    const taken = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
    closing.push(() => taken.stop(true));
    const { leaf } = start(0, { metrics: { hostname: "127.0.0.1", port: taken.port ?? 0 } });

    await rejection(leaf.listen());
  });
});
