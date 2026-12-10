import { CLOSE, SERVER_HZ, type ToClient } from "@sequoia-leaf/core";
import { Clock, Effect, Option, Schema, type Scope } from "effect";
import type { Socket } from "effect/socket";

import type { LiveCounts } from "./counts.ts";
import { Pipe } from "./pipe.ts";
import type { Player } from "./player.ts";
import type { LivePlayers } from "./players.ts";
import type { Outbox } from "./room.ts";
import type { Watchers } from "./watchers.ts";

export type Takes = (p: Player, frame: string | Uint8Array, now: number) => void;

export interface Listened {
  readonly socket: Socket.Socket;
  readonly pipe: Pipe;
  readonly p: Player;
  readonly takes: Takes;
}

export interface Listening {
  readonly counts: LiveCounts;
  readonly watchers: Watchers["Service"];
  readonly players: Pick<LivePlayers["Service"], "listening" | "unheard">;
  readonly running: () => boolean;
}

const MOST_TEXT = 128;
const readPing = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ t: Schema.Literal("ping"), c: Schema.Finite })),
);
const say = (m: ToClient): string => JSON.stringify(m);

export const listenerOf =
  ({ counts, watchers, players, running }: Listening) =>
  (
    p: Player,
    kindName: string,
    upgrade: Effect.Effect<Socket.Socket, unknown>,
    speaks: number,
  ): Effect.Effect<Listened | null, never, Scope.Scope> =>
    Effect.gen(function* () {
      const socket = yield* Effect.orDie(upgrade);
      const pipe = yield* Pipe.make(yield* socket.writer, speaks, (bytes) => counts.sent("motion", 1, bytes));
      const outbox: Outbox = { send: (frame) => pipe.send(frame), connection: () => pipe, speaks };
      const hearing = { stop: (): void => undefined, heard: false };
      yield* Effect.addFinalizer(() =>
        Effect.map(Clock.currentTimeMillis, (at) => {
          counts.closed(pipe.how);
          hearing.stop();
          if (hearing.heard) players.unheard(p.identity.playerId, at);
          if (p.listener === pipe) p.listener = null;
        }),
      );
      const now = yield* Clock.currentTimeMillis;
      if (!running()) {
        yield* pipe.closeNow(CLOSE.restart, "restart");
        return null;
      }
      p.listener?.close(CLOSE.replaced, "replaced");
      p.listener = pipe;
      hearing.stop = watchers.hear(kindName, outbox);
      players.listening(p.identity.playerId);
      hearing.heard = true;
      pipe.send(say({ t: "welcome", v: speaks, you: 0, room: kindName, hz: SERVER_HZ, time: now, roster: [] }));
      counts.opened();
      const takes: Takes = (player, frame, at) => {
        counts.minute.textsIn++;
        const ping =
          typeof frame === "string" && frame.length <= MOST_TEXT && player.texts.take(at)
            ? readPing(frame)
            : Option.none();
        if (Option.isSome(ping)) return void pipe.send(say({ t: "pong", c: ping.value.c, s: at }));
        counts.dropped();
        if (!player.strikes.take(at)) pipe.close(CLOSE.policy, "too much that could not be taken");
      };
      return { socket, pipe, p, takes };
    });
