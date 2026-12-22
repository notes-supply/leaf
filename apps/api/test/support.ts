import { deflateSync } from "node:zlib";

import { BunServices } from "@effect/platform-bun";
import { gameId, minecraftId, type PlayerId, type Posting, type ReportedActivity, whole } from "@sequoia-leaf/core";
import {
  Clock,
  ConfigProvider,
  Duration,
  Effect,
  Layer,
  Logger,
  ManagedRuntime,
  Metric,
  Option,
  Redacted,
  References,
} from "effect";
import { SecureRandom } from "effect/crypto";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock as EffectTestClock } from "effect/testing";

import { routerConfig, Routes, serveLeaf, Stores } from "../src/app.ts";
import { Identities } from "../src/auth/session.ts";
import { AppConfig, type Settings, settings } from "../src/config.ts";
import { databaseAt } from "../src/db.ts";
import { DiscordCritters } from "../src/discord/critters.ts";
import { Interactions } from "../src/discord/interactions.ts";
import { DiscordPulls } from "../src/discord/pulls.ts";
import { DiscordTrades } from "../src/discord/trades.ts";
import { Renderer } from "../src/discord/videos.ts";
import { Credits } from "../src/earning/run.ts";
import type { CreditSource } from "../src/earning/sync.ts";
import { Events } from "../src/events/store.ts";
import { Mojang, MojangError, type MojangProfile } from "../src/game/mojang.ts";
import { LeafInstance } from "../src/instance.ts";
import { Ledger } from "../src/ledger/store.ts";
import { Live, LiveMeter, LiveTuning, type TickTimes } from "../src/live/live.ts";
import { LivePlayers } from "../src/live/players.ts";
import { Watchers } from "../src/live/watchers.ts";
import { MemoryWatch, type Tripwire } from "../src/memory.ts";
import { MetricsListener, metricsText, RuntimeMetrics } from "../src/metrics.ts";
import { CATCHUP_PACE, CatchupPace } from "../src/play/catching.ts";
import { type Catchups, catchupsOf, CatchupWorkers } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { Measurer } from "../src/play/measurer.ts";
import { type JobTimes, Play, PlayMeter } from "../src/play/service.ts";
import { PlayStore } from "../src/play/store.ts";
import { KeptLive } from "../src/play/tending.ts";
import { CallMembers } from "../src/sittings/members.ts";
import { Sittings } from "../src/sittings/service.ts";
import { WorldFile } from "../src/world/claims.ts";
import { WorldGrowth } from "../src/world/growth.ts";
import { Relays } from "../src/world/relay.ts";
import { asleepIn, noSleeps, tellingClock } from "./waits.ts";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface TestClock {
  now: number;
  monotonic?: () => bigint;
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export const noNetwork: Fetcher = () => Promise.reject(new Error("No network in this test"));

export const unanswered = (_input: string | URL | Request, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });

export function raid(id: number, player: PlayerId, occurredAt: number, seasonRating = 110): ReportedActivity {
  return {
    kind: "raid",
    sourceKey: `raid:${id}:${player}`,
    account: minecraftId(player),
    occurredAt,
    seasonRating,
    raid: "tna",
    raidName: "The Nameless Anomaly",
  };
}

export function feed(activities: readonly ReportedActivity[]): CreditSource {
  return (from, to) =>
    Effect.succeed(activities.filter((activity) => activity.occurredAt >= from && activity.occurredAt < to));
}

export function readSettings(env: Record<string, string>): Settings {
  return Effect.runSync(settings.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })))));
}

export function testConfig(overrides: Partial<Settings> = {}): Settings {
  return {
    ...readSettings({}),
    databasePath: ":memory:",
    backendUrl: "https://backend.test",
    backendToken: Redacted.make("internal-token"),
    sierraUrl: "https://sierra.test",
    playWorkers: 0,
    ...overrides,
  };
}

export interface Fakes {
  readonly memory?: Tripwire;
  readonly mojang?: Mojang["Service"];
  readonly ledger?: (real: Ledger["Service"]) => Ledger["Service"];
  readonly events?: (real: Events["Service"]) => Events["Service"];
  readonly play?: (real: PlayStore["Service"]) => PlayStore["Service"];
  readonly credits?: (real: Credits["Service"]) => Credits["Service"];
  readonly playing?: (real: Play["Service"]) => Play["Service"];
  readonly catchup?: (real: Catchups | null) => Catchups | null;
  readonly pace?: Partial<CatchupPace>;
  readonly live?: Partial<LiveTuning>;
  readonly instance?: string;
  /** Where Leaf reads world.json (`WorldFile`), for a test of a file that is not there. */
  readonly worldFile?: string;
  readonly dice?: SecureRandom.SecureRandom["Service"];
  readonly log?: boolean | ((line: LogLine) => void);
  readonly stepsBeforeYield?: number;
  readonly liveMeter?: (times: TickTimes) => void;
  readonly meter?: (times: JobTimes) => void;
  /** Keeps watched states live (`KeptLive`): off in tests unless asked. */
  readonly keptLive?: KeptLive;
  readonly logged?: LogLine[];
  readonly logLevel?: "Info" | "Warn";
  readonly testClock?: boolean;
}

export type LogLine = typeof Logger.formatStructured extends Logger.Logger<unknown, infer Line> ? Line : never;

export function steadyDice(seed: number): SecureRandom.SecureRandom["Service"] {
  let n = seed >>> 0;
  return SecureRandom.make((size) => {
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      n = (n + 0x6d2b79f5) >>> 0;
      let t = n;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      bytes[i] = (t ^ (t >>> 14)) & 0xff;
    }
    return bytes;
  });
}

export function testLeaf(clock: TestClock, fetcher: Fetcher, config: Partial<Settings> = {}, fakes: Fakes = {}) {
  const configured = testConfig(config);
  const handClock = Layer.effect(
    Clock.Clock,
    Clock.clockWith((real) =>
      Effect.succeed({
        currentTimeMillisUnsafe: () => clock.now,
        currentTimeMillis: Effect.sync(() => clock.now),
        currentTimeNanosUnsafe: () => BigInt(clock.now) * 1_000_000n,
        currentTimeNanos: Effect.sync(() => BigInt(clock.now) * 1_000_000n),
        monotonicTimeNanosUnsafe: () => clock.monotonic?.() ?? real.monotonicTimeNanosUnsafe(),
        monotonicTimeNanos: Effect.sync(() => clock.monotonic?.() ?? real.monotonicTimeNanosUnsafe()),
        sleep: (duration) => real.sleep(duration),
      }),
    ),
  );
  const network = FetchHttpClient.layer.pipe(
    Layer.provideMerge(
      Layer.succeed(FetchHttpClient.Fetch)(
        Object.assign(
          (input: string | URL | Request, init?: RequestInit) =>
            fetcher(input instanceof Request ? input.url : input.toString(), init ?? {}),
          {
            preconnect: globalThis.fetch.preconnect,
          },
        ),
      ),
    ),
  );
  const sleeps = noSleeps();
  const testClock = tellingClock(
    sleeps,
    EffectTestClock.layer({ warningDelay: "1 minute" }).pipe(
      Layer.tap((built) => EffectTestClock.setTime(clock.now).pipe(Effect.provideContext(built))),
    ),
  );
  const record: ((line: LogLine) => void) | undefined =
    typeof fakes.log === "function" ? fakes.log : fakes.logged?.push.bind(fakes.logged);
  const outside = Layer.mergeAll(
    Layer.succeed(AppConfig)(configured),
    fakes.mojang === undefined ? Mojang.layer.pipe(Layer.provideMerge(network)) : Layer.succeed(Mojang)(fakes.mojang),
    network,
    fakes.testClock === true ? testClock : handClock,
    Layer.succeed(LeafInstance)(fakes.instance ?? crypto.randomUUID()),
    fakes.worldFile === undefined ? Layer.empty : Layer.succeed(WorldFile)(fakes.worldFile),
    Layer.succeed(PlayMeter)(fakes.meter ?? null),
    Layer.succeed(KeptLive)(fakes.keptLive ?? null),
    BunServices.layer,
    fakes.dice === undefined ? SecureRandom.layerWebCrypto : Layer.succeed(SecureRandom.SecureRandom)(fakes.dice),
    fakes.log === true || record
      ? Layer.mergeAll(
          Logger.layer(record ? [Logger.map(Logger.formatStructured, record)] : [Logger.consoleJson]),
          Layer.succeed(References.MinimumLogLevel)(fakes.logLevel ?? "Warn"),
        )
      : Layer.succeed(References.MinimumLogLevel)("None"),
    Layer.succeed(Metric.MetricRegistry)(new Map()),
  );
  const stores = Stores.pipe(Layer.provideMerge(databaseAt(configured.databasePath)), Layer.provideMerge(outside));
  const between = Layer.mergeAll(
    Layer.effect(
      Ledger,
      Ledger.useSync((real) => fakes.ledger?.(real) ?? real),
    ),
    Layer.effect(
      Events,
      Events.useSync((real) => fakes.events?.(real) ?? real),
    ),
    Layer.effect(
      PlayStore,
      PlayStore.useSync((real) => fakes.play?.(real) ?? real),
    ),
  );
  const live = Live.layer.pipe(
    Layer.provide(stores),
    Layer.provide(outside),
    Layer.provide(
      Layer.succeed(LiveTuning)({
        recheckMs: fakes.live?.recheckMs ?? LiveTuning.defaultValue().recheckMs,
        graceMs: fakes.live?.graceMs ?? LiveTuning.defaultValue().graceMs,
        mostPlayers: fakes.live?.mostPlayers ?? LiveTuning.defaultValue().mostPlayers,
        presenceMs: fakes.live?.presenceMs ?? LiveTuning.defaultValue().presenceMs,
      }),
    ),
    Layer.provide(Layer.succeed(LiveMeter)(fakes.liveMeter ?? null)),
  );
  const credits = Layer.effect(
    Credits,
    Credits.useSync((real) => fakes.credits?.(real) ?? real),
  ).pipe(Layer.provide(Credits.layer));
  const playing = Layer.effect(
    Play,
    Play.useSync((real) => fakes.playing?.(real) ?? real),
  ).pipe(
    Layer.provide(Play.layer),
    Layer.provide(
      Layer.effect(CatchupWorkers)(
        Effect.gen(function* () {
          const real = yield* CatchupWorkers;
          return fakes.catchup?.(real) ?? real;
        }),
      ),
    ),
    Layer.provide(catchupsOf(configured.playWorkers)),
    Layer.provide(
      Layer.succeed(CatchupPace)({
        sliceMs: fakes.pace?.sliceMs ?? CATCHUP_PACE.sliceMs,
        answerMs: fakes.pace?.answerMs ?? CATCHUP_PACE.answerMs,
        waitingMs: fakes.pace?.waitingMs ?? CATCHUP_PACE.waitingMs,
      }),
    ),
  );
  const layer = Layer.merge(
    Layer.mergeAll(
      Relays.layer.pipe(Layer.provideMerge(playing)),
      credits,
      Sittings.layer.pipe(Layer.provideMerge(CallMembers.layer)),
      WorldGrowth.layer,
      // A Works design measured off the thread that serves, as the server does (`play/measurer.ts`).
      Measurer.layer.pipe(Layer.provide(playing)),
    ).pipe(Layer.provideMerge(between.pipe(Layer.provideMerge(stores)))),
    live,
  ).pipe(
    Layer.provideMerge(Watchers.layer),
    Layer.provideMerge(LivePlayers.layer),
    Layer.provideMerge(Layer.succeed(References.MaxOpsBeforeYield)(fakes.stepsBeforeYield ?? 2048)),
    Layer.provideMerge(Layer.succeed(MemoryWatch)(fakes.memory ?? null)),
  );
  const memoMap = Layer.makeMemoMapUnsafe();
  const runtime = ManagedRuntime.make(layer, { memoMap });
  return {
    run: <A, E>(effect: Effect.Effect<A, E, Layer.Success<typeof layer>>): Promise<A> => runtime.runPromise(effect),
    adjust: (duration: Duration.Input) => runtime.runPromise(EffectTestClock.adjust(duration)),
    sleepsMade: () => sleeps.made,
    asleep: asleepIn(sleeps),
    account: (playerId: PlayerId) => runtime.runPromise(Ledger.use((ledger) => ledger.account(playerId))),
    post: (posting: Posting, now: number) => runtime.runPromise(Ledger.use((ledger) => ledger.post(posting, now))),
    query: <A>(statement: (sql: SqlClient.SqlClient) => Effect.Effect<ReadonlyArray<A>, unknown>) =>
      runtime.runPromise(SqlClient.SqlClient.use(statement)),
    metrics: () => runtime.runPromise(metricsText),
    dispose: () => runtime.dispose(),
    app: (extra: Layer.Layer<never> = Layer.empty) => {
      const { handler, dispose } = HttpRouter.toWebHandler(
        Routes.pipe(Layer.provideMerge(layer), Layer.provide(extra), Layer.provide(HttpServer.layerServices)),
        { disableLogger: true, routerConfig, memoMap },
      );
      return {
        dispose,
        handle: (request: Request) => handler(request),
        request: (path: string, init: RequestInit = {}) => handler(new Request(`http://leaf.test${path}`, init)),
      };
    },
    listen: async () => {
      const listener = ManagedRuntime.make(Layer.merge(MetricsListener, RuntimeMetrics).pipe(Layer.provide(layer)), {
        memoMap,
      });
      await listener.runPromise(Effect.void);
      return { close: () => listener.dispose() };
    },
    serve: async (port = 0, extra: Layer.Layer<never, never, HttpRouter.HttpRouter> = Layer.empty) => {
      const server = serveLeaf({ port, hostname: "127.0.0.1", extra }).pipe(Layer.provide(layer));
      const served = ManagedRuntime.make(server, { memoMap });
      const address = await served.runPromise(
        Effect.gen(function* () {
          const http = yield* HttpServer.HttpServer;
          return http.address;
        }),
      );
      const at = "port" in address ? address.port : 0;
      return {
        port: at,
        origin: `http://127.0.0.1:${at}`,
        close: () => served.dispose(),
      };
    },
  };
}

export async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected the promise to reject, but it resolved");
}

export function discordOf(player: string): string {
  return `1${BigInt(`0x${player.replaceAll("-", "").slice(-15)}`)
    .toString()
    .padStart(18, "0")}`;
}

export function sessionOf(player: string, username: string, rank: string | null = "CAPTAIN") {
  return {
    discord_id: discordOf(player),
    discord_username: username.toLowerCase(),
    minecraft_uuid: player,
    minecraft_username: username,
    expires_at: "2026-12-01T00:00:00Z",
    guild_rank: rank,
    website_admin: false,
    primary_account: true,
  };
}

export function linkedAccountOf(player: string, username: string, rank: string | null = "CAPTAIN") {
  return {
    minecraft_uuid: player,
    minecraft_username: username,
    guild_rank: rank,
    website_admin: false,
    sequoia_member: rank !== null,
  };
}

export interface Backend {
  sessions: Record<string, () => Response>;
  credits: (from: number, to: number) => unknown;
  awards: (from: number, to: number) => unknown;
  eventAwards: () => unknown;
  alts: () => Response;
  api: (request: Request) => Response | Promise<Response>;
  members: (request: Request) => Response | Promise<Response>;
  proofs: Record<string, () => Response>;
  discordAccounts: Record<string, () => Response | Promise<Response>>;
  readonly calls: string[];
}

export function fakeBackend(sessions: Record<string, () => Response> = {}): { backend: Backend; fetcher: Fetcher } {
  const backend: Backend = {
    sessions,
    credits: () => ({ raids: [], wars: [] }),
    awards: () => ({ awards: [] }),
    eventAwards: () => ({ awards: [] }),
    alts: () => Response.json({ alts: [] }),
    api: () => new Response("not found", { status: 404 }),
    members: () => new Response("not found", { status: 404 }),
    proofs: {},
    discordAccounts: {},
    calls: [],
  };
  const fetcher: Fetcher = (url, init) => {
    const request = new Request(url, init);
    const path = new URL(request.url).pathname;
    backend.calls.push(path);
    if (path === "/auth/web/me") {
      const token = request.headers.get("Authorization")?.slice("Bearer ".length) ?? "";
      const answer = backend.sessions[token] ?? (() => Response.json({ error: "unauthorized" }, { status: 401 }));
      return Promise.resolve(answer());
    }
    const params = new URL(request.url).searchParams;
    const from = Date.parse(params.get("from") ?? "");
    const to = Date.parse(params.get("to") ?? "");
    if (path === "/internal/player-credits") {
      return Promise.resolve(Response.json(backend.credits(from, to)));
    }
    if (path === "/internal/v1/achievements/awards") {
      return Promise.resolve(Response.json(backend.awards(from, to)));
    }
    if (path === "/internal/v1/events/awards") {
      return Promise.resolve(Response.json(backend.eventAwards()));
    }
    if (path === "/internal/leaf/alts" && request.headers.get("Authorization") === "Bearer internal-token") {
      return Promise.resolve(backend.alts());
    }
    if (path.startsWith("/api/")) {
      return Promise.resolve(backend.api(request));
    }
    if (path.startsWith("/internal/leaf/members/")) {
      return Promise.resolve(backend.members(request));
    }
    const discord = /^\/internal\/leaf\/discord-accounts\/([^/]+)$/.exec(path)?.[1];
    if (discord !== undefined) {
      if (request.headers.get("Authorization") !== "Bearer internal-token")
        return Promise.resolve(Response.json({ error: "Missing or invalid API token" }, { status: 401 }));
      const answer = backend.discordAccounts[decodeURIComponent(discord)];
      return Promise.resolve(answer?.() ?? Response.json({ error: "no linked account" }, { status: 404 }));
    }
    const proof = /^\/internal\/leaf\/discord-proofs\/(.+)$/.exec(path)?.[1];
    if (proof !== undefined && request.headers.get("Authorization") === "Bearer internal-token") {
      const answer = backend.proofs[decodeURIComponent(proof)];
      delete backend.proofs[decodeURIComponent(proof)];
      return Promise.resolve(answer?.() ?? Response.json({ error: "unknown or expired code" }, { status: 404 }));
    }
    return Promise.resolve(new Response("not found", { status: 404 }));
  };
  return { backend, fetcher };
}

const no = (status: number, message: string) => Response.json({ status, message }, { status });

export interface Queued {
  days: number;
  readonly waiting: Set<string>;
  ahead: number;
}

export const LE_OFFER = { leaf_per_le: 200, minimum: 32 } as const;

export function rewardQueue(
  token: string,
  player: PlayerId,
  leaf: (path: string, init: RequestInit) => Promise<Response>,
): { readonly queued: Queued; readonly api: (request: Request) => Promise<Response> } {
  const queued: Queued = { days: 30, waiting: new Set(), ahead: 1 };
  const PRICE = 3000;
  const forLeaf = `/internal/leaf/members/${player}/requests`;
  const api = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const asLeaf = url.pathname.startsWith(forLeaf);
    const authorized = asLeaf
      ? request.headers.get("Authorization") === "Bearer internal-token" &&
        url.searchParams.get("discord_id") === discordOf(player)
      : request.headers.get("Authorization") === `Bearer ${token}`;
    if (!authorized) {
      return Response.json({ code: "token_invalid", message: "Invalid token" }, { status: 401 });
    }
    const path = asLeaf ? `/api/reward-queue${url.pathname.slice(forLeaf.length) || "/requests"}` : url.pathname;
    if (path === "/api/reward-queue/eligibility") {
      return Response.json({
        eligible: false,
        has_hq_role: false,
        raid_count_last_7_days: 3,
        in_guild_time_in_days: queued.days,
        required_raids: 40,
        required_days: 7,
        message:
          "You need at least 7 days in the guild and either the HQ Team role or at least 40 guild raids in the past 7 days to use this queue.",
        in_guild: true,
        leaf_eligible: queued.days >= 7,
        leaf_balance: null,
        prices: { tome: PRICE, aspect: PRICE, le: LE_OFFER },
      });
    }
    if (path !== "/api/reward-queue/requests" || request.method !== "POST") {
      return no(404, "Not found");
    }
    const body: unknown = await request.json();
    const read = (key: string): unknown =>
      typeof body === "object" && body !== null ? Object.getOwnPropertyDescriptor(body, key)?.value : undefined;
    const type = read("type");
    if (type !== "aspect" && type !== "tome" && type !== "le") {
      return no(400, `Unknown reward queue type: ${String(type)}`);
    }
    const amount = read("amount");
    if (type === "le" && (typeof amount !== "number" || !Number.isInteger(amount) || amount < LE_OFFER.minimum)) {
      return no(400, `Ask for at least ${whole(LE_OFFER.minimum)} LE, in whole LE.`);
    }
    if (type === "le" && read("pay_with_leaf") !== true) {
      return no(400, "LE is paid for with Leaf.");
    }
    const le = typeof amount === "number" && type === "le" ? amount : null;
    const price = le === null ? PRICE : le * LE_OFFER.leaf_per_le;
    if (queued.days < 7) {
      return no(403, "You need at least 7 days in the guild to use this queue.");
    }
    if (queued.waiting.has(type)) {
      return no(409, `You already have a pending ${type} request in the queue.`);
    }
    const key = `request:${crypto.randomUUID()}`;
    const internal = { Authorization: "Bearer internal-token", "Content-Type": "application/json" };
    const bought = await leaf(`/internal/v1/purchases/${key}`, {
      method: "PUT",
      headers: internal,
      body: JSON.stringify({ player_id: player, kind: type, leaf: price }),
    });
    const paid: unknown = await bought.json();
    if (bought.status !== 200 || typeof paid !== "object" || paid === null || !("balance" in paid)) {
      await leaf(`/internal/v1/purchases/${key}`, { method: "DELETE", headers: internal });
      const what = le === null ? (type === "aspect" ? "An aspect request" : "A tome request") : `${whole(le)} LE`;
      return no(403, `${what} costs ${whole(price)} Leaf, and you don't have that much.`);
    }
    queued.waiting.add(type);
    return Response.json(
      { request_id: 7, type, position: queued.ahead + 1, leaf_paid: price, leaf_balance: paid.balance, amount: le },
      { status: 201 },
    );
  };
  return { queued, api };
}

export interface FakeMojang {
  readonly profiles: Map<string, MojangProfile>;
  readonly textures: Map<string, Uint8Array>;
  down: boolean;
  latencyMs: number;
  readonly calls: string[];
  readonly service: Mojang["Service"];
}

const after =
  (fake: FakeMojang) =>
  <A, E>(answer: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    fake.latencyMs === 0 ? answer : Effect.delay(answer, Duration.millis(fake.latencyMs));

export function fakeMojang(): FakeMojang {
  const fake: FakeMojang = {
    profiles: new Map(),
    textures: new Map(),
    down: false,
    latencyMs: 0,
    calls: [],
    service: {
      profile: (player) =>
        Effect.suspend(() => {
          fake.calls.push(`profile ${player}`);
          return fake.down
            ? Effect.fail(new MojangError({ message: "Mojang is down in this test" }))
            : Effect.succeed(Option.fromUndefinedOr(fake.profiles.get(player)));
        }).pipe(after(fake)),
      texture: (address) =>
        Effect.suspend(() => {
          fake.calls.push(`texture ${address.href}`);
          const png = fake.textures.get(address.href);
          return fake.down || png === undefined
            ? Effect.fail(new MojangError({ message: "No such texture in this test" }))
            : Effect.succeed(png);
        }).pipe(after(fake)),
    },
  };
  return fake;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typed = new Uint8Array([...new TextEncoder().encode(type), ...data]);
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(typed, 4);
  view.setUint32(8 + data.length, Bun.hash.crc32(typed));
  return chunk;
}

export type Rgba = readonly [number, number, number, number];

export function encodePng(width: number, height: number, pixels: Uint8Array) {
  const stride = width * 4;
  const rows = new Uint8Array(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    rows.set(pixels.subarray(y * stride, (y + 1) * stride), y * (1 + stride) + 1);
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...pngChunk("IHDR", header),
    ...pngChunk("IDAT", deflateSync(rows)),
    ...pngChunk("IEND", new Uint8Array(0)),
  ]);
}

export function plainPng(width: number, height: number, colour: Rgba) {
  const pixels = new Uint8Array(width * height * 4);
  for (let at = 0; at < pixels.length; at += 4) {
    pixels.set(colour, at);
  }
  return encodePng(width, height, pixels);
}

export function skinPng(colours: {
  readonly skin: Rgba;
  readonly hair: Rgba;
  readonly shirt: Rgba;
  readonly legs: Rgba;
}) {
  const pixels = new Uint8Array(64 * 64 * 4);
  const fill = (x0: number, y0: number, x1: number, y1: number, colour: Rgba) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        pixels.set(colour, (y * 64 + x) * 4);
      }
    }
  };
  fill(0, 0, 32, 16, colours.skin);
  fill(8, 0, 16, 8, colours.hair);
  for (const x of [0, 8, 16, 24]) {
    fill(x, 8, x + 8, 10, colours.hair);
  }
  fill(24, 10, 32, 16, colours.hair);
  fill(9, 12, 11, 13, [255, 255, 255, 255]);
  fill(13, 12, 15, 13, [255, 255, 255, 255]);
  fill(10, 12, 11, 13, [40, 40, 60, 255]);
  fill(13, 12, 14, 13, [40, 40, 60, 255]);
  fill(16, 16, 40, 32, colours.shirt);
  fill(40, 16, 56, 32, colours.shirt);
  fill(32, 48, 48, 64, colours.shirt);
  fill(44, 28, 48, 32, colours.skin);
  fill(36, 60, 40, 64, colours.skin);
  fill(0, 16, 16, 32, colours.legs);
  fill(16, 48, 32, 64, colours.legs);
  return encodePng(64, 64, pixels);
}

export function asPage(path: string, body: unknown): unknown {
  const name = /^\/v1\/game\/play\/([a-z]+)$/.exec(path)?.[1];
  const id = name === undefined ? undefined : gameId(name);
  if (id === undefined || typeof body !== "object" || body === null || Array.isArray(body) || "rules" in body)
    return body;
  return { rules: GAMES[id].rules, ...body };
}

/** A sample's value in Prometheus' text (`metricsText`): the first series named `name` with each of `labels`. */
export function sample(text: string, name: string, labels: Readonly<Record<string, string>> = {}): number | undefined {
  for (const line of text.split("\n")) {
    const found = /^([a-zA-Z_:][\w:]*)(?:\{(.*)\})? (\S+)$/.exec(line);
    if (found?.[1] !== name) continue;
    const has = new Map([...(found[2] ?? "").matchAll(/(\w+)="((?:[^"\\]|\\.)*)"/g)].map((l) => [l[1], l[2]]));
    if (Object.entries(labels).every(([key, value]) => has.get(key) === value)) return Number(found[3]);
  }
  return undefined;
}

/**
 * Leaf's Discord interactions as the server wires them (`app.ts`), with the play service and stores of the test's Leaf
 * and a renderer standing in for the real one (`videos`; by default one that makes nothing).
 */
export const discordLayer = (
  renderer: Renderer["Service"] = Renderer.of({
    make: () => Effect.succeed(null),
    picture: () => Effect.succeed(null),
    rateCard: () => Effect.succeed(null),
    fight: () => Effect.succeed(null),
  }),
) =>
  Interactions.layer.pipe(
    Layer.provide(
      Layer.mergeAll(DiscordPulls.layer, DiscordCritters.layer, DiscordTrades.layer).pipe(
        Layer.provide([Layer.succeed(Renderer)(renderer), Identities.layer]),
      ),
    ),
  );

export interface Sent {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly file: { readonly name: string; readonly type: string; readonly size: number } | null;
}

/** Discord, played by the test: what Leaf sends it is kept in `sent`, answered as Discord answers. */
export function standInDiscord() {
  const sent: Sent[] = [];
  const answer = async (url: string, init: RequestInit): Promise<Response | null> => {
    if (!url.startsWith("https://discord.com/api/v10/")) return null;
    const request = new Request(url, init);
    const path = new URL(url).pathname.slice("/api/v10".length);
    const type = request.headers.get("content-type") ?? "";
    if (type.startsWith("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("files[0]");
      const payload = form.get("payload_json");
      sent.push({
        method: request.method,
        path,
        body: typeof payload === "string" ? JSON.parse(payload) : null,
        file: file instanceof File ? { name: file.name, type: file.type, size: file.size } : null,
      });
    } else {
      const text = await request.text();
      sent.push({ method: request.method, path, body: text === "" ? null : JSON.parse(text), file: null });
    }
    if (path.startsWith("/interactions/")) return new Response(null, { status: 204 });
    if (path === "/applications/@me") return Response.json({ id: "1576258873759760577", icon: null });
    return Response.json({ id: "1" });
  };
  return { sent, answer };
}
