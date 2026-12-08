import type { PlayerId } from "@sequoia-leaf/core";
import {
  Cause,
  Context,
  Deferred,
  Duration,
  Effect,
  Layer,
  Option,
  Queue,
  RcRef,
  Ref,
  Schedule,
  type Scope,
  Stream,
} from "effect";

import { eventJsonText, Events, type PlayersEvent, type StoredEvent } from "../events/store.ts";
import { GUILD_EVENT_TYPES, type GuildEvent, guildEvents } from "../game/guild.ts";
import { PlayerNames } from "../game/names.ts";
import { EVENT_PAGE } from "./routes/shared.ts";

export interface StreamTuning {
  readonly pollMs: number;
  readonly heartbeatMs: number;
  readonly maxMs: number;
}

export const StreamTuning = Context.Reference<StreamTuning>("leaf/StreamTuning", {
  defaultValue: () => ({ pollMs: 2_000, heartbeatMs: 20_000, maxMs: 15 * 60_000 }),
});

export const STREAMS_PER_MEMBER = 6;

export const GUILD_EVENT_PAGE = 200;

export function sseFrame(id: number, type: string, json: string): string {
  return `event: ${type}\ndata: ${json}\nid: ${id}\n\n`;
}

export class OpenStreams extends Context.Service<
  OpenStreams,
  {
    readonly open: <E, R>(
      playerId: PlayerId,
      from: number,
      frames: Stream.Stream<string, E, R>,
    ) => Stream.Stream<Uint8Array, E, R>;
    readonly end: Effect.Effect<void>;
  }
>()("leaf/OpenStreams") {
  static readonly layer = Layer.effect(
    OpenStreams,
    Effect.gen(function* () {
      const tuning = yield* StreamTuning;
      const open = new Map<PlayerId, Deferred.Deferred<void>[]>();
      const stopping = yield* Deferred.make<void>();

      const counted = (playerId: PlayerId) =>
        Effect.acquireRelease(
          Effect.gen(function* () {
            const closed = yield* Deferred.make<void>();
            const theirs = [...(open.get(playerId) ?? []), closed];
            open.set(playerId, theirs.slice(-STREAMS_PER_MEMBER));
            yield* Effect.forEach(theirs.slice(0, -STREAMS_PER_MEMBER), (oldest) =>
              Deferred.succeed(oldest, undefined),
            );
            return closed;
          }),
          (closed) =>
            Effect.sync(() => {
              const left = (open.get(playerId) ?? []).filter((each) => each !== closed);
              if (left.length === 0) {
                open.delete(playerId);
              } else {
                open.set(playerId, left);
              }
            }),
        );

      const keepAlive = Stream.tick(Duration.millis(tuning.heartbeatMs)).pipe(
        Stream.drop(1),
        Stream.as(": keep-alive\n\n"),
      );

      return OpenStreams.of({
        open: (playerId, from, frames) =>
          Stream.unwrap(
            Effect.map(counted(playerId), (closed) =>
              Stream.make(`id: ${from}\nretry: 3000\n\n`).pipe(
                Stream.concat(Stream.merge(frames, keepAlive, { haltStrategy: "left" })),
                Stream.interruptWhen(Effect.sleep(Duration.millis(tuning.maxMs))),
                Stream.interruptWhen(Deferred.await(closed)),
                Stream.interruptWhen(Deferred.await(stopping)),
                Stream.encodeText,
              ),
            ),
          ),
        end: Effect.asVoid(Deferred.succeed(stopping, undefined)),
      });
    }),
  );
}

export interface Framed {
  readonly frames: readonly { readonly id: number; readonly frame: string }[];
  readonly position: number;
}

interface Missed extends Framed {
  readonly full: boolean;
}

export const caughtUp = (
  from: number,
  missed: (position: number) => Effect.Effect<Missed>,
  live: Stream.Stream<Framed>,
) =>
  Stream.unwrap(
    Effect.map(Ref.make(from), (sent) =>
      Stream.paginate(from, (position) =>
        Effect.map(missed(position), (page) => [[page], page.full ? Option.some(page.position) : Option.none()]),
      ).pipe(
        Stream.concat(live),
        Stream.mapEffect((page: Framed) =>
          Ref.modify(sent, (position) => [
            page.frames
              .filter((framed) => framed.id > position)
              .map((framed) => framed.frame)
              .join(""),
            Math.max(position, page.position),
          ]),
        ),
        Stream.filter((frames) => frames !== ""),
      ),
    ),
  );

const TAIL_PAGE = 200;

const BEHIND_MOST = 32;

const ownFrames = (found: readonly StoredEvent[], position: number): Framed => ({
  frames: found.map((event) => ({ id: event.id, frame: sseFrame(event.id, event.type, eventJsonText(event)) })),
  position,
});

const guildFrames = (shown: readonly GuildEvent[], position: number): Framed => ({
  frames: shown.map((event) => ({ id: event.id, frame: sseFrame(event.id, event.type, event.json) })),
  position,
});

type Ear = Queue.Queue<Framed, Cause.Done>;

const hearing = <K>() => {
  const ears = new Map<K, Set<Ear>>();
  return {
    listen: (key: K) =>
      Effect.acquireRelease(Queue.bounded<Framed, Cause.Done>(BEHIND_MOST), (ear) =>
        Effect.sync(() => {
          const theirs = ears.get(key);
          theirs?.delete(ear);
          if (theirs?.size === 0) ears.delete(key);
        }),
      ).pipe(
        Effect.tap((ear) => Effect.sync(() => ears.set(key, (ears.get(key) ?? new Set<Ear>()).add(ear)))),
        Effect.map((ear) => Stream.fromQueue(ear)),
      ),
    heard: (key: K) => ears.has(key),
    hand: (key: K, page: Framed) =>
      Effect.sync(() => {
        for (const ear of ears.get(key) ?? []) if (!Queue.offerUnsafe(ear, page)) Queue.endUnsafe(ear);
      }),
  };
};

const looking = (
  events: Events["Service"],
  pollMs: number,
  tell: (found: readonly PlayersEvent[], to: number) => Effect.Effect<void>,
) =>
  Effect.gen(function* () {
    const position = yield* Ref.make(yield* events.latestId);
    const look = Effect.gen(function* () {
      const after = yield* Ref.get(position);
      const found = yield* events.allAfter(after, TAIL_PAGE);
      const to = found.at(-1)?.id ?? after;
      if (found.length > 0) yield* tell(found, to);
      yield* Ref.set(position, to);
      return found.length === TAIL_PAGE;
    });
    yield* look.pipe(
      Effect.repeat({ while: (full) => full }),
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.interrupt
          : Effect.logError("A look for new events failed; the next looks again from where the last ended", cause),
      ),
      Effect.repeat(Schedule.spaced(Duration.millis(pollMs))),
      Effect.forkScoped,
    );
  });

export class EventTail extends Context.Service<
  EventTail,
  {
    readonly own: (playerId: PlayerId, from: number) => Stream.Stream<string>;
    readonly guild: Effect.Effect<Stream.Stream<Framed>, never, Scope.Scope>;
  }
>()("leaf/EventTail") {
  static readonly layer = Layer.effect(
    EventTail,
    Effect.gen(function* () {
      const events = yield* Events;
      const names = yield* PlayerNames;
      const { pollMs } = yield* StreamTuning;
      const own = yield* RcRef.make({
        acquire: Effect.gen(function* () {
          const streams = hearing<PlayerId>();
          yield* looking(events, pollMs, (found, to) =>
            Effect.forEach(
              Map.groupBy(found, (event) => event.playerId),
              ([playerId, theirs]) =>
                streams.heard(playerId) ? streams.hand(playerId, ownFrames(theirs, to)) : Effect.void,
              { discard: true },
            ),
          );
          return streams;
        }),
      });
      const guild = yield* RcRef.make({
        acquire: Effect.gen(function* () {
          const streams = hearing<"guild">();
          yield* looking(events, pollMs, (found, to) =>
            Effect.gen(function* () {
              const theirs = found.filter((event) => GUILD_EVENT_TYPES.some((type) => type === event.type));
              if (theirs.length === 0) return;
              const shown = guildEvents(theirs, yield* names.of(theirs.map((event) => event.playerId)));
              if (shown.length > 0) yield* streams.hand("guild", guildFrames(shown, to));
            }),
          );
          return streams;
        }),
      });
      const missed = (playerId: PlayerId) => (position: number) =>
        Effect.map(events.after(playerId, position, EVENT_PAGE), (found) => ({
          ...ownFrames(found, found.at(-1)?.id ?? position),
          full: found.length === EVENT_PAGE,
        }));
      return EventTail.of({
        own: (playerId, from) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const live = yield* (yield* RcRef.get(own)).listen(playerId);
              return caughtUp(from, missed(playerId), live);
            }),
          ),
        guild: Effect.flatMap(RcRef.get(guild), (streams) => streams.listen("guild")),
      });
    }),
  );
}

export interface GuildPage {
  readonly shown: readonly GuildEvent[];
  readonly position: number;
  readonly full: boolean;
}

export class GuildFeed extends Context.Service<
  GuildFeed,
  {
    readonly after: (position: number) => Effect.Effect<GuildPage>;
    readonly frames: (from: number) => Stream.Stream<string>;
  }
>()("leaf/GuildFeed") {
  static readonly layer = Layer.effect(
    GuildFeed,
    Effect.gen(function* () {
      const events = yield* Events;
      const names = yield* PlayerNames;
      const tail = yield* EventTail;

      const after = (position: number) =>
        Effect.gen(function* () {
          const found = yield* events.everyoneAfter(GUILD_EVENT_TYPES, position, GUILD_EVENT_PAGE);
          const shown = guildEvents(found, yield* names.of(found.map((event) => event.playerId)));
          return { shown, position: found.at(-1)?.id ?? position, full: found.length === GUILD_EVENT_PAGE };
        });
      const missed = (position: number) =>
        Effect.map(after(position), (page) => ({ ...guildFrames(page.shown, page.position), full: page.full }));

      return GuildFeed.of({
        after,
        frames: (from) => Stream.unwrap(Effect.map(tail.guild, (live) => caughtUp(from, missed, live))),
      });
    }),
  );
}
