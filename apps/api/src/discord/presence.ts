// A close code Discord never takes the bot back after stops it for good: Discord allows 1,000 identifies a day, so it never loops on one.
import { Buffer } from "node:buffer";

import {
  Clock,
  Data,
  Deferred,
  Duration,
  Effect,
  FiberSet,
  Layer,
  Option,
  Random,
  Redacted,
  Ref,
  Schedule,
  Schema,
} from "effect";
import { Socket } from "effect/socket";

import { AppConfig } from "../config.ts";
import { MemoryWatch } from "../memory.ts";
import { Interactions } from "./interactions.ts";

export const GATEWAY = new URL("wss://gateway.discord.gg");
const PRESENCE = { since: null, activities: [{ name: "Leaf", type: 0 }], status: "online", afk: false } as const;
const REFUSED = new Set([4004, 4010, 4011, 4012, 4013, 4014]);
const ENDED = new Set([1000, 4007, 4009]);
const RECONNECTING = 4000;
const OPEN_WITHIN = Duration.seconds(10);
const STEADY_AFTER = Duration.minutes(2);
const BACKOFF = Schedule.min([Schedule.exponential("1 second"), Schedule.spaced("60 seconds")]).pipe(Schedule.jittered);

const Hello = Schema.Struct({
  op: Schema.Literal(10),
  d: Schema.Struct({ heartbeat_interval: Schema.Int.check(Schema.isGreaterThan(0)) }),
});
const Dispatch = Schema.Struct({ op: Schema.Literal(0), s: Schema.Int, t: Schema.String, d: Schema.Unknown });
const Frame = Schema.Union([
  Hello,
  Dispatch,
  Schema.Struct({ op: Schema.Literal(1) }),
  Schema.Struct({ op: Schema.Literal(7) }),
  Schema.Struct({ op: Schema.Literal(9), d: Schema.Boolean }),
  Schema.Struct({ op: Schema.Literal(11) }),
]);
const readFrame = Schema.decodeUnknownOption(Schema.fromJsonString(Frame));
const readReady = Schema.decodeUnknownOption(
  Schema.toCodecJson(Schema.Struct({ session_id: Schema.String, resume_gateway_url: Schema.URL })),
);

type Heard = (data: unknown) => Effect.Effect<void>;

interface Resumable {
  readonly id: string;
  readonly resumeAt: URL | null;
  readonly seq: number;
}

type Said =
  | { readonly op: 1; readonly d: number | null }
  | {
      readonly op: 2;
      readonly d: {
        readonly token: string;
        readonly intents: 0;
        readonly properties: Readonly<Record<"os" | "browser" | "device", string>>;
        readonly presence: typeof PRESENCE;
      };
    }
  | { readonly op: 6; readonly d: { readonly token: string; readonly session_id: string; readonly seq: number } };

class Lost extends Data.TaggedError("Lost")<{
  readonly reason: string;
  readonly resume: boolean;
  readonly opened: boolean;
}> {}

class Refused extends Data.TaggedError("Refused")<{ readonly code: number; readonly reason: string }> {}

const identify = (token: Redacted.Redacted): Said => ({
  op: 2,
  d: {
    token: Redacted.value(token),
    intents: 0,
    properties: { os: "linux", browser: "leaf", device: "leaf" },
    presence: PRESENCE,
  },
});

const withQuery = (at: URL): string => {
  const url = new URL(at);
  url.search = "?v=10&encoding=json";
  return url.href;
};

const fromSocket = ({ reason: why }: Socket.SocketError): Lost | Refused => {
  if (why instanceof Socket.SocketOpenError)
    return new Lost({ reason: "could not connect", resume: true, opened: false });
  if (!(why instanceof Socket.SocketCloseError)) return new Lost({ reason: why.message, resume: true, opened: true });
  if (REFUSED.has(why.code)) return new Refused({ code: why.code, reason: why.closeReason ?? "" });
  return new Lost({ reason: `closed ${why.message}`, resume: !ENDED.has(why.code), opened: true });
};

const say = (writer: Socket.Writer, said: Said) => writer.write(JSON.stringify(said));

const heartbeats = (interval: number, acked: Ref.Ref<boolean>, beat: Effect.Effect<void, Socket.SocketError>) =>
  Effect.gen(function* () {
    yield* Effect.sleep(Duration.millis(interval * (yield* Random.next)));
    return yield* Effect.forever(
      Effect.gen(function* () {
        if (!(yield* Ref.getAndSet(acked, false)))
          return yield* new Lost({ reason: "no heartbeat ack", resume: true, opened: true });
        yield* beat;
        yield* Effect.sleep(Duration.millis(interval));
      }),
    );
  });

const hold = (
  token: Redacted.Redacted,
  kept: Ref.Ref<Resumable | null>,
  began: Ref.Ref<number | null>,
  pull: Socket.Reader["pull"],
  writer: Socket.Writer,
  heard: Heard,
) =>
  Effect.gen(function* () {
    const hello = yield* Deferred.make<number>();
    const acked = yield* Ref.make(true);
    const beat = Effect.flatMap(Ref.get(kept), (session) => say(writer, { op: 1, d: session?.seq ?? null }));
    const started = Effect.flatMap(Clock.currentTimeMillis, (now) => Ref.set(began, now));

    const dispatched = (frame: typeof Dispatch.Type) =>
      Effect.gen(function* () {
        const ready = frame.t === "READY" ? readReady(frame.d) : Option.none();
        if (Option.isSome(ready)) {
          const { session_id: id, resume_gateway_url: resumeAt } = ready.value;
          yield* Ref.set(kept, { id, resumeAt, seq: frame.s });
          yield* started;
          // Never the whole id, which resumes the session.
          return yield* Effect.logInfo("discord_gateway_ready").pipe(Effect.annotateLogs({ session: id.slice(0, 6) }));
        }
        if (frame.t === "RESUMED") yield* started;
        yield* Ref.update(kept, (session) => (session === null ? null : { ...session, seq: frame.s }));
        if (frame.t === "INTERACTION_CREATE") yield* heard(frame.d);
      });

    const take = (frame: typeof Frame.Type): Effect.Effect<unknown, Lost | Socket.SocketError> => {
      switch (frame.op) {
        case 10:
          return Deferred.succeed(hello, frame.d.heartbeat_interval);
        case 0:
          return dispatched(frame);
        case 1:
          return beat;
        case 11:
          return Ref.set(acked, true);
        case 7:
          return new Lost({ reason: "discord asked to reconnect", resume: true, opened: true });
        case 9:
          return new Lost({ reason: "invalid session", resume: frame.d, opened: true });
      }
    };

    const watch = yield* MemoryWatch;
    const received = { since: performance.now(), frames: 0, bytes: 0 };
    if (watch) watch.gateway = received;
    const listen = Effect.forever(
      Effect.flatMap(pull, (texts) =>
        Effect.forEach(
          texts,
          (text) => {
            received.frames++;
            received.bytes += typeof text === "string" ? Buffer.byteLength(text) : text.byteLength;
            return Option.match(readFrame(text), { onNone: () => Effect.void, onSome: take });
          },
          {
            discard: true,
          },
        ),
      ),
    );
    const keep = Effect.gen(function* () {
      const interval = yield* Deferred.await(hello);
      const session = yield* Ref.get(kept);
      yield* say(
        writer,
        session === null
          ? identify(token)
          : { op: 6, d: { token: Redacted.value(token), session_id: session.id, seq: session.seq } },
      );
      return yield* heartbeats(interval, acked, beat);
    });
    return yield* Effect.ensuring(
      Effect.raceFirst(listen, keep),
      Effect.sync(() => {
        if (watch?.gateway === received) watch.gateway = null;
      }),
    );
  });

const opened = (
  token: Redacted.Redacted,
  kept: Ref.Ref<Resumable | null>,
  began: Ref.Ref<number | null>,
  heard: Heard,
) =>
  Effect.gen(function* () {
    const at = (yield* Ref.get(kept))?.resumeAt ?? GATEWAY;
    const socket = yield* Socket.makeWebSocket(withQuery(at), { openTimeout: OPEN_WITHIN });
    const writer = yield* socket.writer;
    const { pull } = yield* socket.reader;
    return yield* hold(token, kept, began, pull, writer, heard).pipe(
      Effect.tapError(() => Effect.ignore(writer.write(new Socket.CloseEvent(RECONNECTING)))),
    );
  }).pipe(
    Effect.scoped,
    Effect.catchTag("SocketError", (error) => Effect.fail(fromSocket(error))),
  );

const connection = (token: Redacted.Redacted, kept: Ref.Ref<Resumable | null>, heard: Heard) =>
  Effect.gen(function* () {
    const began = yield* Ref.make<number | null>(null);
    const ended = yield* Effect.flip(opened(token, kept, began, heard));
    if (ended instanceof Refused) return yield* ended;
    yield* Effect.logInfo("discord_gateway_reconnect").pipe(
      Effect.annotateLogs({ reason: ended.reason, resume: ended.resume }),
    );
    yield* Ref.update(kept, (session) => {
      if (!ended.resume || session === null) return null;
      return ended.opened ? session : { ...session, resumeAt: null };
    });
    if (!ended.resume) yield* Effect.sleep(Duration.millis(yield* Random.nextBetween(1000, 5000)));
    const at = yield* Ref.get(began);
    const now = yield* Clock.currentTimeMillis;
    if (at === null || now - at < Duration.toMillis(STEADY_AFTER)) return yield* ended;
  });

export const BotPresence = Layer.effectDiscard(
  Effect.gen(function* () {
    const token = (yield* AppConfig).activity?.botToken;
    if (token === undefined) return;
    const kept = yield* Ref.make<Resumable | null>(null);
    const interactions = yield* Interactions;
    const answering = yield* FiberSet.make();
    const heard: Heard = (data) => Effect.asVoid(FiberSet.run(answering, interactions.take(data)));
    yield* connection(token, kept, heard).pipe(
      Effect.retry({ schedule: BACKOFF, while: (ended) => ended instanceof Lost }),
      Effect.forever,
      Effect.catchTag("Refused", ({ code, reason }) =>
        Effect.logError("discord_gateway_stopped").pipe(Effect.annotateLogs({ code, reason })),
      ),
      Effect.forkScoped,
    );
  }),
);
