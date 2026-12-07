import { describe, expect, it } from "bun:test";

import {
  Clock,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Logger,
  Queue,
  Random,
  Redacted,
  References,
  Scope,
} from "effect";
import { Socket } from "effect/socket";
import { TestClock } from "effect/testing";

import { AppConfig, type Settings } from "../src/config.ts";
import { Interactions } from "../src/discord/interactions.ts";
import { BotPresence, GATEWAY } from "../src/discord/presence.ts";
import { testConfig } from "./support.ts";

const TOKEN = "the-bots-token";
/** The heartbeat interval the stand-in's Hello gives, in milliseconds. */
const INTERVAL = 1000;
const ACTIVITY = {
  clientId: "1576258873759760577",
  clientSecret: Redacted.make("secret"),
  botToken: Redacted.make(TOKEN),
  origin: "https://1576258873759760577.discordsays.com",
};
/** Dice that always fall at a half: the first beat half an interval in, every jitter 1x, a new session after 3 s. */
const HALF: Random.Random = { nextDoubleUnsafe: () => 0.5, nextIntUnsafe: () => 0 };

/** A frame on the gateway, either way. */
interface Payload {
  readonly op: number;
  readonly d?: unknown;
  readonly s?: number | null;
  readonly t?: string | null;
}

/** A connection Leaf made to the stand-in: the address it asked for, what it said, and how it closed. */
interface Connection {
  readonly path: string;
  readonly said: Queue.Queue<Payload>;
  readonly closed: Deferred.Deferred<number>;
  readonly send: (payload: Payload) => void;
  readonly close: (code: number, reason: string) => void;
}

/** A stand-in for Discord's gateway: a WebSocket server on this machine that says Hello to each connection. */
function standIn(interval: number) {
  const arrivals = Effect.runSync(Queue.unbounded<Connection>());
  const server = Bun.serve<Omit<Connection, "send" | "close">>({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request, at) => {
      const url = new URL(request.url);
      const data = {
        path: `${url.pathname}${url.search}`,
        said: Effect.runSync(Queue.unbounded<Payload>()),
        closed: Deferred.makeUnsafe<number>(),
      };
      return at.upgrade(request, { data }) ? undefined : new Response(null, { status: 400 });
    },
    websocket: {
      open: (ws) => {
        const send = (payload: Payload) => void ws.send(JSON.stringify(payload));
        Queue.offerUnsafe(arrivals, { ...ws.data, send, close: (code, reason) => ws.close(code, reason) });
        send({ op: 10, d: { heartbeat_interval: interval }, s: null, t: null });
      },
      message: (ws, text) => void Queue.offerUnsafe(ws.data.said, JSON.parse(String(text))),
      close: (ws, code) => void Deferred.doneUnsafe(ws.data.closed, Exit.succeed(code)),
    },
  });
  return { arrivals, origin: `ws://127.0.0.1:${server.port}`, stop: () => server.stop(true) };
}

/** What Leaf logged: each line's message and annotations. */
type Logged = { readonly message: unknown; readonly annotations: Readonly<Record<string, unknown>> };

/**
 * The test clock, telling each sleep set on it: the moment it ends, once it is set. The sleep is set by
 * a fiber of its own that runs at once until it waits on the clock (`startImmediately`, and never
 * handing the thread on before: `PreventSchedulerYield`), so its moment is told only when stepping
 * the clock to it wakes it, however late on a busy machine the sleeper got there.
 */
const telling = (clock: TestClock.TestClock, set: Queue.Queue<number>): TestClock.TestClock => ({
  ...clock,
  sleep: (duration) =>
    Effect.gen(function* () {
      const ends = clock.currentTimeMillisUnsafe() + Duration.toMillis(duration);
      const sleeping = yield* Effect.forkChild(
        clock.sleep(duration).pipe(Effect.provideService(References.PreventSchedulerYield, true)),
        { startImmediately: true },
      );
      Queue.offerUnsafe(set, ends);
      return yield* Fiber.join(sleeping);
    }),
});

/**
 * Leaf's bot presence against the stand-in, on a test clock, with every address of Discord's gateway
 * dialled to the stand-in. `run` builds the presence, runs `test`, and stops it; `asleep` waits until
 * Leaf has set the sleep a step of the clock is to wake.
 */
function harness(settings: Partial<Settings> = { activity: ACTIVITY }, interval = INTERVAL) {
  const gateway = standIn(interval);
  const dialed: string[] = [];
  const lines: Logged[] = [];
  const taken: unknown[] = [];
  const set = Effect.runSync(Queue.unbounded<number>());
  const clock = Layer.effect(Clock.Clock)(TestClock.testClockWith((test) => Effect.succeed(telling(test, set))));
  const environment = Layer.mergeAll(
    Layer.succeed(AppConfig)(testConfig(settings)),
    Layer.succeed(Interactions)(Interactions.of({ take: (data) => Effect.sync(() => void taken.push(data)) })),
    Layer.succeed(Socket.WebSocketConstructor)((url) => {
      dialed.push(url);
      return new globalThis.WebSocket(url.replace(GATEWAY.origin, gateway.origin));
    }),
    Logger.layer([
      Logger.map(Logger.formatStructured, ({ message, annotations }) => void lines.push({ message, annotations })),
    ]),
    Layer.succeed(Random.Random)(HALF),
    clock.pipe(Layer.provideMerge(TestClock.layer())),
  );
  const run = <A, E>(test: (stop: Effect.Effect<void>) => Effect.Effect<A, E, Layer.Success<typeof environment>>) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const scope = yield* Scope.make();
        yield* Layer.buildWithScope(BotPresence, scope);
        const stop = Scope.close(scope, Exit.void);
        return yield* test(stop).pipe(Effect.ensuring(stop));
      }).pipe(Effect.provide(environment), Effect.ensuring(Effect.sync(() => void gateway.stop()))),
    );
  /** What Leaf logged of its gateway session. */
  const logged = () => lines.filter((line) => String(line.message).startsWith("discord_gateway"));
  /**
   * Waits until Leaf has set a sleep that ends `ms` from now on the test clock, in real time for at
   * most 10 s: from then, stepping the clock `ms` wakes it. How long Leaf takes to get there is the
   * machine's to say, so it is waited for, never given a moment.
   */
  const asleep = (ms: number) =>
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      TestClock.withLive(
        Effect.gen(function* () {
          let ends = yield* Queue.take(set);
          while (ends !== now + ms) ends = yield* Queue.take(set);
        }).pipe(Effect.timeout("10 seconds")),
      ),
    );
  return { run, gateway, dialed, logged, taken, asleep };
}

/** What comes next, waited for in real time. */
const next = <A>(queue: Queue.Queue<A>) => TestClock.withLive(Effect.timeout(Queue.take(queue), "2 seconds"));
/** How a connection closed, waited for in real time. */
const closed = (connection: Connection) =>
  TestClock.withLive(Effect.timeout(Deferred.await(connection.closed), "2 seconds"));
/** A moment of real time, for Leaf to take in what the stand-in sent before the clock moves. */
const settle = TestClock.withLive(Effect.sleep("30 millis"));
/**
 * Waits until Leaf has logged `name` `count` times, and then a moment more: it has taken in how a
 * connection ended before the clock moves. How long that takes is the machine's to say, so it is
 * waited for, not given a moment: looked at every millisecond of real time, for at most 10 s.
 */
const loggedAs = (logged: () => readonly Logged[], name: string, count = 1) =>
  TestClock.withLive(
    Effect.gen(function* () {
      while (logged().filter((line) => line.message === name).length < count) yield* Effect.sleep("1 millis");
    }).pipe(Effect.timeout("10 seconds")),
  ).pipe(Effect.andThen(settle));
/** How many things wait in a queue after a moment of real time: none, if nothing came. */
const waiting = <A>(queue: Queue.Queue<A>) => Effect.andThen(settle, Queue.size(queue));
/** Leaf's next connection, once it has opened and Leaf has said its first word on it. */
const connected = (gateway: ReturnType<typeof standIn>) =>
  Effect.gen(function* () {
    const connection = yield* next(gateway.arrivals);
    return { connection, first: yield* next(connection.said) };
  });

const ack = { op: 11 } satisfies Payload;
const ready = (gateway: ReturnType<typeof standIn>, s: number): Payload => ({
  op: 0,
  t: "READY",
  s,
  d: { v: 10, session_id: "session-one", resume_gateway_url: `${gateway.origin}/resume` },
});
/** A beat asked for, whose answer shows Leaf has taken in everything sent before it. */
const fence = (connection: Connection) =>
  Effect.suspend(() => {
    connection.send({ op: 1 });
    return next(connection.said);
  });

describe("the bot's presence on Discord's gateway", () => {
  it("identifies with the bot's token, no intents, and Playing Leaf", async () => {
    const { run, gateway } = harness();
    const { connection, first } = await run(() => connected(gateway));
    expect(connection.path).toBe("/?v=10&encoding=json");
    expect(first).toEqual({
      op: 2,
      d: {
        token: TOKEN,
        intents: 0,
        properties: { os: "linux", browser: "leaf", device: "leaf" },
        presence: { since: null, activities: [{ name: "Leaf", type: 0 }], status: "online", afk: false },
      },
    });
  });

  it("beats at Hello's interval, the first at a random point in the first, with the last sequence number", async () => {
    const { run, gateway, asleep } = harness();
    const beats = await run(() =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        const seen: unknown[] = [];
        yield* asleep(INTERVAL / 2);
        yield* TestClock.adjust(INTERVAL / 2 - 1);
        seen.push(yield* waiting(connection.said));
        yield* TestClock.adjust(1);
        seen.push(yield* next(connection.said));
        connection.send(ack);
        connection.send(ready(gateway, 5));
        yield* fence(connection);
        yield* asleep(INTERVAL);
        yield* TestClock.adjust(INTERVAL - 1);
        seen.push(yield* waiting(connection.said));
        yield* TestClock.adjust(1);
        seen.push(yield* next(connection.said));
        return seen;
      }),
    );
    expect(beats).toEqual([0, { op: 1, d: null }, 0, { op: 1, d: 5 }]);
  });

  it("hands each interaction it hears to Interactions, and keeps its sequence number", async () => {
    const { run, gateway, taken } = harness();
    const beat = await run(() =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        connection.send(ready(gateway, 1));
        connection.send({ op: 0, t: "INTERACTION_CREATE", s: 2, d: { id: "9", type: 2, data: { name: "leaf" } } });
        connection.send({ op: 0, t: "MESSAGE_CREATE", s: 3, d: { id: "10" } });
        connection.send({ op: 1 });
        return yield* next(connection.said);
      }),
    );
    expect(beat).toEqual({ op: 1, d: 3 });
    expect(taken).toEqual([{ id: "9", type: 2, data: { name: "leaf" } }]);
  });

  it("answers a beat asked for (op 1) at once", async () => {
    const { run, gateway } = harness();
    const answer = await run(() =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        connection.send({ op: 1 });
        return yield* next(connection.said);
      }),
    );
    expect(answer).toEqual({ op: 1, d: null });
  });

  it("closes a connection whose beat went unacked, keeping the session, and resumes it", async () => {
    const { run, gateway, logged, asleep } = harness();
    const resumed = await run(() =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        connection.send(ready(gateway, 3));
        yield* fence(connection);
        yield* asleep(INTERVAL / 2);
        yield* TestClock.adjust(INTERVAL / 2);
        yield* next(connection.said);
        yield* asleep(INTERVAL);
        yield* TestClock.adjust(INTERVAL);
        const code = yield* closed(connection);
        yield* asleep(1000);
        yield* TestClock.adjust(1000);
        const again = yield* connected(gateway);
        return { code, path: again.connection.path, first: again.first };
      }),
    );
    expect(resumed).toEqual({
      code: 4000,
      path: "/resume?v=10&encoding=json",
      first: { op: 6, d: { token: TOKEN, session_id: "session-one", seq: 3 } },
    });
    expect(logged().map((line) => line.annotations)).toEqual([
      { session: "sessio" },
      { reason: "no heartbeat ack", resume: true },
    ]);
  });

  it("resumes with the session's id and last sequence number when Discord asks it to reconnect (op 7)", async () => {
    const { run, gateway, asleep } = harness();
    const resumed = await run(() =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        connection.send(ready(gateway, 1));
        connection.send({ op: 0, t: "GUILD_SOUNDBOARD_SOUNDS_UPDATE", s: 2, d: {} });
        connection.send({ op: 7, d: null });
        const code = yield* closed(connection);
        yield* asleep(1000);
        yield* TestClock.adjust(1000);
        const again = yield* connected(gateway);
        return { code, path: again.connection.path, first: again.first };
      }),
    );
    expect(resumed).toEqual({
      code: 4000,
      path: "/resume?v=10&encoding=json",
      first: { op: 6, d: { token: TOKEN, session_id: "session-one", seq: 2 } },
    });
  });

  it("identifies a new session at the gateway after an invalid session (op 9, false), 1 to 5 s later", async () => {
    const { run, gateway, asleep } = harness();
    const fresh = await run(() =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        connection.send(ready(gateway, 4));
        connection.send({ op: 9, d: false });
        yield* closed(connection);
        // The dice at a half: 3 s for the new session, then the first loss's 1 s.
        yield* asleep(3000);
        yield* TestClock.adjust(3000);
        yield* asleep(1000);
        yield* TestClock.adjust(999);
        const early = yield* waiting(gateway.arrivals);
        yield* TestClock.adjust(1);
        const again = yield* connected(gateway);
        return { early, path: again.connection.path, op: again.first.op, token: again.first.d };
      }),
    );
    expect(fresh).toMatchObject({ early: 0, path: "/?v=10&encoding=json", op: 2, token: { token: TOKEN } });
  });

  it("stops for good on a bad token (4004): one line, and never connects again", async () => {
    const { run, gateway, dialed, logged } = harness();
    const after = await run(() =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        connection.close(4004, "Authentication failed.");
        yield* loggedAs(logged, "discord_gateway_stopped");
        yield* TestClock.adjust("1 day");
        return yield* waiting(gateway.arrivals);
      }),
    );
    expect(after).toBe(0);
    expect(dialed).toHaveLength(1);
    expect(logged()).toEqual([
      { message: "discord_gateway_stopped", annotations: { code: 4004, reason: "Authentication failed." } },
    ]);
  });

  it("connects to nothing without the bot's token", async () => {
    const { run, gateway, dialed, logged } = harness({ activity: { ...ACTIVITY, botToken: undefined } });
    const arrived = await run(() => Effect.andThen(TestClock.adjust("1 hour"), waiting(gateway.arrivals)));
    expect(arrived).toBe(0);
    expect(dialed).toEqual([]);
    expect(logged()).toEqual([]);
  });

  it("closes its connection with 1000 when Leaf stops", async () => {
    const { run, gateway } = harness();
    const code = await run((stop) =>
      Effect.gen(function* () {
        const { connection } = yield* connected(gateway);
        connection.send(ready(gateway, 1));
        yield* fence(connection);
        yield* stop;
        return yield* closed(connection);
      }),
    );
    expect(code).toBe(1000);
  });

  it("waits 1 s, then 2 s, to connect again; after a session that ran two minutes, goes at once and from 1 s again", async () => {
    // A long interval, so the two minutes take one beat.
    const { run, gateway, asleep } = harness({ activity: ACTIVITY }, 100_000);
    const early = await run(() =>
      Effect.gen(function* () {
        const quiet: number[] = [];
        /** Drops the connection, waits until Leaf sleeps `wait`, and counts what arrived just before it, before taking the next. */
        const dropAndWait = (connection: Connection, wait: number) =>
          Effect.gen(function* () {
            connection.close(4000, "drop");
            yield* closed(connection);
            yield* asleep(wait);
            yield* TestClock.adjust(wait - 1);
            quiet.push(yield* waiting(gateway.arrivals));
            yield* TestClock.adjust(1);
            return (yield* connected(gateway)).connection;
          });
        const first = (yield* connected(gateway)).connection;
        const second = yield* dropAndWait(first, 1000);
        const third = yield* dropAndWait(second, 2000);
        third.send(ready(gateway, 1));
        yield* fence(third);
        yield* asleep(50_000);
        yield* TestClock.adjust(50_000);
        yield* next(third.said);
        third.send(ack);
        yield* fence(third);
        yield* TestClock.adjust(70_000);
        third.send({ op: 7, d: null });
        yield* closed(third);
        const fourth = yield* connected(gateway);
        expect(fourth.first.op).toBe(6);
        yield* dropAndWait(fourth.connection, 1000);
        return quiet;
      }),
    );
    expect(early).toEqual([0, 0, 0]);
  });
});
