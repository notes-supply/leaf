import {
  campOwnerOf,
  CLOSE,
  decodeMove,
  type Device,
  isAct,
  ITEMS_FROM,
  listensIn,
  LIVE_VERSION,
  type PlayerId,
  SERVER_HZ,
  type ToClient,
} from "@sequoia-leaf/core";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import {
  Cause,
  Clock,
  Context,
  Deferred,
  Duration,
  Effect,
  Layer,
  Option,
  PubSub,
  Queue,
  Schedule,
  type Scope,
} from "effect";
import { Socket } from "effect/socket";

import { whoIsAbout } from "../activity/about.ts";
import { type Spot, type Visitor, Visits } from "../activity/visits.ts";
import { type Identity, isGuest } from "../api/api.ts";
import { PLACES } from "../api/schemas.ts";
import { AppConfig, LIVE_MOST_PLAYERS } from "../config.ts";
import { Items } from "../items/store.ts";
import { Tallies } from "../tally/store.ts";
import { AboutTold, CHANGES_FROM } from "./about.ts";
import { type Census, LiveCounts, type LiveLine, reportLive } from "./counts.ts";
import { using } from "./items.ts";
import {
  type Grace,
  graceRunsOut,
  handedOver,
  handsOver,
  linked,
  NO_LINK,
  type Stop,
  stopped,
  unlinked,
} from "./lifecycle.ts";
import { listenerOf, type Takes } from "./listen.ts";
import { Pipe } from "./pipe.ts";
import { NOWHERE, Player } from "./player.ts";
import { LivePlayers } from "./players.ts";
import { Rooms, wearing } from "./room.ts";
import { sharedStreet } from "./street.ts";
import { talking } from "./talk.ts";
import { readText } from "./texts.ts";
import { ticking } from "./tick.ts";
import { Watchers } from "./watchers.ts";

export const LIVE_SOCKETS = {
  maxPayloadLength: 4096,
  backpressureLimit: 1024 * 1024,
  closeOnBackpressureLimit: true,
  idleTimeout: 60,
  sendPings: true,
  perMessageDeflate: false,
} as const;

export interface LiveTuning {
  readonly recheckMs: number;
  readonly graceMs: number;
  readonly mostPlayers: number;
  readonly presenceMs: number;
}

export const LIVE_TUNING: LiveTuning = {
  recheckMs: 30_000,
  graceMs: 10_000,
  mostPlayers: LIVE_MOST_PLAYERS,
  presenceMs: 30_000,
};

export const LiveTuning = Context.Reference<LiveTuning>("leaf/LiveTuning", { defaultValue: () => LIVE_TUNING });

export const LiveTuned = Layer.effect(
  LiveTuning,
  AppConfig.useSync(({ liveMostPlayers }): LiveTuning => ({
    recheckMs: LIVE_TUNING.recheckMs,
    graceMs: LIVE_TUNING.graceMs,
    mostPlayers: liveMostPlayers,
    presenceMs: LIVE_TUNING.presenceMs,
  })),
);

const FORGET_EVERY = Duration.seconds(1);

const ABOUT_GATHER = Duration.millis(200);
export const ABOUT_EVERY = Duration.seconds(30);

export { LiveMeter, TICK, type TickTimes } from "./tick.ts";

const watch = (session: Effect.Effect<boolean>, every: Duration.Duration): Effect.Effect<void> =>
  Effect.sleep(every).pipe(
    Effect.andThen(session),
    Effect.flatMap((ok) => (ok ? watch(session, every) : Effect.void)),
  );

const placeOf = (kindName: string): string | null => PLACES.find((p) => p === kindName) ?? null;

const inPlace = (p: Player): boolean => p.place.at === "room" && placeOf(p.place.room.kindName) !== null;

const spotOf = (kindName: string): Spot | null => {
  const place = placeOf(kindName);
  if (place !== null) return { place, camp: null };
  const owner = campOwnerOf(kindName);
  return owner === undefined ? null : { place: "camp", camp: owner };
};

const inRoom = (p: Player): Visitor => ({
  playerId: p.identity.playerId,
  username: p.identity.username,
  guest: isGuest(p.identity),
  device: p.device,
});

type Whereabouts =
  | { readonly kind: "in"; readonly players: readonly Visitor[]; readonly spot: Spot; readonly at: number }
  | { readonly kind: "left"; readonly playerId: PlayerId; readonly spot: Spot; readonly at: number }
  | { readonly kind: "acted"; readonly playerId: PlayerId; readonly at: number }
  | {
      readonly kind: "act";
      readonly playerId: PlayerId;
      readonly act: string;
      readonly arg: string;
      readonly at: number;
    }
  | { readonly kind: "farewell"; readonly at: number; readonly done: Deferred.Deferred<void> };

const quietly = (what: string, effect: Effect.Effect<void>) =>
  effect.pipe(
    Effect.catchCause((cause) => (Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.logWarning(what, cause))),
  );

const FAREWELL_WAIT = Duration.millis(200);
const FAREWELL_CLOSE = Duration.seconds(1);

const closeAll = (players: readonly Player[]): Effect.Effect<void> =>
  Effect.forEach(
    players.flatMap((p) => [p.pipe, p.listener]),
    (pipe) => pipe?.closeNow(CLOSE.restart, "restart") ?? Effect.void,
    { concurrency: "unbounded", discard: true },
  ).pipe(Effect.timeout(FAREWELL_CLOSE), Effect.ignore);

function censusOf(rooms: Rooms, players: ReadonlyMap<string, Player>): Census {
  const inRooms: Record<string, number> = {};
  for (const room of rooms.halls()) inRooms[room.name] = room.size;
  let connected = 0;
  for (const p of players.values()) connected += (p.link.state === "open" ? 1 : 0) + (p.listener ? 1 : 0);
  return { players: players.size, connected, rooms: inRooms };
}

function bySpotOf(players: Iterable<Player>): Map<string, { readonly spot: Spot; readonly those: Visitor[] }> {
  const bySpot = new Map<string, { readonly spot: Spot; readonly those: Visitor[] }>();
  for (const p of players) {
    if (p.place.at !== "room") continue;
    const { kindName } = p.place.room;
    const spot = spotOf(kindName);
    if (!spot) continue;
    const there = bySpot.get(kindName) ?? { spot, those: [] };
    there.those.push(inRoom(p));
    bySpot.set(kindName, there);
  }
  return bySpot;
}

const MOST_TEXT = 512;

const HANDOFF_MS = 5000;

const ACTED_EVERY = 10_000;

const say = (m: ToClient): string => JSON.stringify(m);

export type Opened = "served" | Turned;
type Turned = "full" | "busy" | "stopping";
interface Attached {
  readonly socket: Socket.Socket;
  readonly pipe: Pipe;
  readonly p: Player;
  readonly takes?: Takes;
}

export interface Page {
  readonly device?: Device | null;
  readonly speaks?: number;
}

export class Live extends Context.Service<
  Live,
  {
    readonly open: (
      identity: Identity,
      kindName: string,
      upgrade: Effect.Effect<Socket.Socket, unknown>,
      session: Effect.Effect<boolean>,
      page?: Page,
    ) => Effect.Effect<Opened, never, Scope.Scope>;
    readonly onFoot: (player: PlayerId, check: (walk: Walk) => boolean) => boolean | undefined;
    readonly census: Effect.Effect<Census>;
    readonly refused: (code: string) => Effect.Effect<void>;
    readonly line: Effect.Effect<LiveLine>;
    readonly farewell: Effect.Effect<void>;
    /** Tells every page in a room that has items that staff changed the runtime data of `name`: it reads it again. */
    readonly data: (name: string, rev: number) => Effect.Effect<void>;
    /** Shows the room a player is in what they wear now. */
    readonly wore: (player: PlayerId, wears: readonly string[]) => Effect.Effect<void>;
  }
>()("leaf/Live") {
  static readonly layer = Layer.effect(
    Live,
    Effect.gen(function* () {
      const tuning = yield* LiveTuning;
      const lives = yield* Effect.scope;
      const visits = yield* Visits;
      const watchers = yield* Watchers;
      const tallies = yield* Tallies;
      const rooms = new Rooms();
      const city = yield* sharedStreet;
      const livePlayers = yield* LivePlayers;
      const players = livePlayers.held;
      const counts = new LiveCounts();
      const talks = yield* talking;
      const uses = yield* using(talks);
      const items = yield* Items;
      let stop: Stop = "running";

      const whereabouts = yield* Queue.unbounded<Whereabouts>();
      const ofVisits = (effect: Effect.Effect<void>) =>
        Effect.suspend(() => (stop === "handed over" ? Effect.void : quietly("live visits", effect)));
      const write = (w: Whereabouts): Effect.Effect<void> => {
        switch (w.kind) {
          case "in":
            return ofVisits(visits.inRoom(w.players, w.spot, w.at));
          case "left":
            return ofVisits(visits.leftRoom(w.playerId, w.spot, w.at));
          case "acted":
            return ofVisits(visits.acted(w.playerId, w.at));
          case "act":
            return quietly("live tallies", tallies.acted(w.playerId, w.act, w.arg, w.at));
          case "farewell":
            return ofVisits(visits.handOver(w.at)).pipe(
              Effect.andThen(
                Effect.sync(() => {
                  stop = stopped(stop, "handed over");
                }),
              ),
              Effect.ensuring(Deferred.succeed(w.done, undefined)),
            );
        }
      };
      yield* Effect.forkScoped(
        Effect.forever(
          Effect.flatMap(Queue.takeAll(whereabouts), (all) => Effect.forEach(all, write, { discard: true })),
        ),
      );

      const about = new AboutTold();
      const changed = yield* visits.changes;
      const tellAbout = Effect.gen(function* () {
        yield* Effect.timeoutOption(PubSub.takeAll(changed), ABOUT_EVERY);
        yield* Effect.sleep(ABOUT_GATHER);
        yield* PubSub.takeUpTo(changed, Number.POSITIVE_INFINITY);
        const frames = about.next(yield* whoIsAbout(yield* Clock.currentTimeMillis));
        for (const p of players.values()) {
          if (!inPlace(p)) continue;
          const frame = p.speaks >= CHANGES_FROM ? frames.changed : frames.whole;
          if (p.send(frame)) counts.sent("about", 1, frame.length);
        }
      });
      yield* Effect.forkScoped(Effect.forever(quietly("live about", Effect.provideService(tellAbout, Visits, visits))));

      const leave = (p: Player, now: number): void => {
        const was = p.place;
        city?.leave(p);
        p.place = NOWHERE;
        if (was.at !== "room") return;
        const { room, occupant } = was;
        was.hearing();
        room.leave(occupant.member.id);
        rooms.tidy(room);
        const spot = spotOf(room.kindName);
        if (spot) Queue.offerUnsafe(whereabouts, { kind: "left", playerId: p.identity.playerId, spot, at: now });
      };

      const tellAllAbout = (p: Player): void => {
        const whole = about.whole();
        if (whole === null || !inPlace(p) || p.speaks < CHANGES_FROM) return;
        if (p.send(whole)) counts.sent("about", 1, whole.length);
      };

      const enter = (p: Player, kindName: string, now: number): void => {
        if (welcome(p, kindName, now)) tellAllAbout(p);
      };
      const welcome = (p: Player, kindName: string, now: number): boolean => {
        if (!rooms.knows(kindName) || listensIn(kindName)) {
          p.send(say({ t: "error", code: "unknown_room" }));
          return false;
        }
        const { identity } = p;
        const who = {
          player: identity.playerId,
          name: identity.username,
          rank: identity.guildRank,
          guest: isGuest(identity),
          ...wearing(items.wornOf(identity.playerId)),
        };
        const was = p.place;
        const shown = was.at === "room" ? was.occupant.member : undefined;
        const same = shown?.name === who.name && shown.rank === who.rank && shown.guest === who.guest;
        if (was.at === "room" && was.room.kindName === kindName && same) {
          was.room.greet(was.occupant, now, SERVER_HZ, p.speaks, talks.recent(was.room.name, now, p.speaks));
          return true;
        }
        leave(p, now);
        const room = rooms.hall(kindName);
        if (!room) return false;
        const occupant = room.join(who, p, now, SERVER_HZ, p.speaks, talks.recent(room.name, now, p.speaks));
        p.place = { at: "room", room, occupant, hearing: watchers.hear(room.kindName, p) };
        const spot = spotOf(kindName);
        if (spot) Queue.offerUnsafe(whereabouts, { kind: "in", players: [inRoom(p)], spot, at: now });
        return true;
      };

      const acted = (p: Player, now: number): void => {
        if (now - p.actedTold < ACTED_EVERY) return;
        p.actedTold = now;
        Queue.offerUnsafe(whereabouts, { kind: "acted", playerId: p.identity.playerId, at: now });
      };

      const strike = (p: Player, now: number): void => p.strike(now, () => counts.dropped());

      const moved = (p: Player, frame: Uint8Array, now: number): void => {
        counts.minute.movesIn++;
        const { place } = p;
        const move = place.at === "room" ? place.room.read(frame) : decodeMove(frame);
        if (!move || !p.moves.take(now)) return strike(p, now);
        if (city?.walking(p)) return;
        if (place.at === "room" && place.room.move(place.occupant.member.id, move.seq, move.motion, now)) acted(p, now);
      };
      const take = (p: Player, frame: string | Uint8Array, now: number): void => {
        if (typeof frame !== "string") return moved(p, frame, now);
        counts.minute.textsIn++;
        const message = frame.length > MOST_TEXT ? Option.none() : readText(frame);
        if (Option.isNone(message)) return strike(p, now);
        const m = message.value;
        if (!(m.t === "street" ? p.moves : p.texts).take(now)) return strike(p, now);
        switch (m.t) {
          case "street":
            city?.take(p, m, now);
            if (city?.walking(p)) acted(p, now);
            return;
          case "ping":
            return void p.send(say({ t: "pong", c: m.c, s: now }));
          case "about":
            return tellAllAbout(p);
          case "join":
            return enter(p, m.room, now);
          case "leave":
            return leave(p, now);
          case "act":
            return act(p, m.kind, m.arg, now);
          case "watch":
            return void p.send(say({ t: "error", code: "not_in_room" }));
          case "say":
            return talks.say(p, m.c, m.text, now, () => strike(p, now));
          case "use":
            return uses.use(p, m.c, m.item, m.text, now, () => strike(p, now));
        }
      };

      const act = (p: Player, kind: string, arg: string, now: number): void => {
        if (!isAct(kind, arg)) {
          p.send(say({ t: "error", code: "bad_act" }));
          return strike(p, now);
        }
        if (!p.acts.take(now)) return strike(p, now);
        if (p.place.at !== "room") return void p.send(say({ t: "error", code: "not_in_room" }));
        acted(p, now);
        Queue.offerUnsafe(whereabouts, { kind: "act", playerId: p.identity.playerId, act: kind, arg, at: now });
        p.place.room.act(p.place.occupant.member.id, kind, arg);
      };

      yield* ticking(rooms, counts, city);

      const graceEnds = (p: Player, grace: Grace) =>
        Effect.sleep(Duration.millis(tuning.graceMs)).pipe(
          Effect.andThen(Clock.currentTimeMillis),
          Effect.map((now) => {
            if (!graceRunsOut(p.link, grace)) return;
            p.link = NO_LINK;
            leave(p, now);
          }),
        );

      const forget = Effect.flatMap(Clock.currentTimeMillis, (now) =>
        Effect.sync(() => {
          for (const [id, p] of players) if (p.gone(now)) players.delete(id);
        }),
      );
      yield* Effect.forkScoped(Effect.repeat(forget, Schedule.spaced(FORGET_EVERY)));

      const stillHere = Effect.flatMap(Clock.currentTimeMillis, (now) =>
        Effect.sync(() => {
          for (const { spot, those } of bySpotOf(players.values()).values())
            Queue.offerUnsafe(whereabouts, { kind: "in", players: those, spot, at: now });
        }),
      );
      yield* Effect.forkScoped(Effect.repeat(stillHere, Schedule.spaced(Duration.millis(tuning.presenceMs))));

      const censusNow = (): Census => censusOf(rooms, players);
      const line = yield* reportLive(counts, censusNow, () => watchers.told() + livePlayers.told());

      const listener = listenerOf({ counts, watchers, players: livePlayers, running: () => stop === "running" });

      const attach = (
        p: Player,
        identity: Identity,
        kindName: string,
        upgrade: Effect.Effect<Socket.Socket, unknown>,
        page: Page,
      ) =>
        Effect.gen(function* () {
          const socket = yield* Effect.orDie(upgrade);
          const pipe = yield* Pipe.make(yield* socket.writer, page.speaks ?? LIVE_VERSION, (bytes) =>
            counts.sent("motion", 1, bytes),
          );
          yield* Effect.addFinalizer(() =>
            Effect.flatMap(Clock.currentTimeMillis, (now) =>
              Effect.suspend(() => {
                counts.closed(pipe.how);
                const after = unlinked(p.link, pipe, pipe.closedWith === CLOSE.signedOut, now, pipe.closedByPage);
                if (after === null) return Effect.void;
                // The link and what it means for the room change in this one step: a connection of theirs that opens next finds them either still here or already gone, never between.
                p.link = after;
                if (after.state !== "grace") {
                  leave(p, now);
                  return Effect.void;
                }
                city?.pause(p);
                if (p.place.at === "room") p.place.room.halt(p.place.occupant.member.id);
                return Effect.asVoid(Effect.forkIn(graceEnds(p, after.grace), lives));
              }),
            ),
          );
          const now = yield* Clock.currentTimeMillis;
          if (stop !== "running") {
            yield* pipe.closeNow(CLOSE.restart, "restart");
            return null;
          }
          const { link, replaced } = linked(p.link, pipe);
          replaced?.close(CLOSE.replaced, "replaced");
          p.link = link;
          p.identity = identity;
          p.device = page.device ?? null;
          if (p.place.at === "room") p.place.room.reconnected(p.place.occupant.member.id);
          enter(p, kindName, now);
          counts.opened();
          return { socket, pipe, p } satisfies Attached;
        });

      const serve = (socket: Socket.Socket, pipe: Pipe, p: Player, session: Effect.Effect<boolean>, takes: Takes) =>
        Effect.gen(function* () {
          yield* Effect.forkScoped(pipe.pump());
          yield* Effect.forkScoped(
            Effect.andThen(
              watch(session, Duration.millis(tuning.recheckMs)),
              Effect.sync(() => pipe.close(CLOSE.signedOut, "signed out")),
            ),
          );
          const { pull } = yield* socket.reader;
          const clock = yield* Clock.Clock;
          yield* Effect.forever(
            Effect.flatMap(pull, (frames) =>
              Effect.sync(() => {
                const now = clock.currentTimeMillisUnsafe();
                for (const frame of frames) if (!pipe.closed) takes(p, frame, now);
              }),
            ),
          );
        }).pipe(
          Effect.catchTag("SocketError", (e) =>
            Effect.sync(() => {
              if (e.reason instanceof Socket.SocketCloseError) pipe.closedBy = e.reason.code;
            }),
          ),
        );

      const open = (
        identity: Identity,
        kindName: string,
        upgrade: Effect.Effect<Socket.Socket, unknown>,
        session: Effect.Effect<boolean>,
        page: Page = {},
      ) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          // Deciding, taking the player's place and promising to let it go are one step that nothing can come between.
          const listens = listensIn(kindName);
          const admitted = yield* Effect.acquireUseRelease(
            Effect.sync(() => admit(identity, now, listens)),
            (a): Effect.Effect<Turned | Attached | null, never, Scope.Scope> =>
              !(a instanceof Player)
                ? Effect.succeed(a)
                : listens
                  ? listener(a, kindName, upgrade, page.speaks ?? LIVE_VERSION)
                  : attach(a, identity, kindName, upgrade, page),
            (a) =>
              Effect.sync(() => {
                if (a instanceof Player) a.opening--;
              }),
          );
          if (typeof admitted === "string") return admitted;
          if (admitted) yield* serve(admitted.socket, admitted.pipe, admitted.p, session, admitted.takes ?? take);
          return "served" as const;
        });

      const admit = (identity: Identity, now: number, listens: boolean): Player | Turned => {
        if (stop !== "running") return "stopping";
        const id = identity.playerId;
        const known = players.get(id);
        if (!known && players.size >= tuning.mostPlayers) return "full";
        const p = known ?? new Player(identity, now);
        players.set(id, p);
        if (!listens && handsOver(p.link, now, HANDOFF_MS) && p.handoffs.take(now)) {
          p.link = handedOver(p.link);
          counts.handedOver();
        } else if (!p.opens.take(now)) return "busy";
        p.opening++;
        return p;
      };

      const farewell = Effect.gen(function* () {
        const first = stop === "running";
        stop = stopped(stop, "farewell");
        if (first) {
          const done = yield* Deferred.make<void>();
          Queue.offerUnsafe(whereabouts, { kind: "farewell", at: yield* Clock.currentTimeMillis, done });
          yield* Deferred.await(done).pipe(Effect.timeout(FAREWELL_WAIT), Effect.ignore);
        }
        yield* closeAll([...players.values()]);
      });

      const data = (name: string, rev: number) =>
        Effect.sync(() => {
          const frame = say({ t: "data", name, rev });
          for (const p of players.values()) if (p.place.at === "room" && p.speaks >= ITEMS_FROM) p.send(frame);
        });

      const wore = (player: PlayerId, wears: readonly string[]) =>
        Effect.sync(() => {
          const place = players.get(player)?.place;
          if (place?.at === "room") place.room.wore(place.occupant.member.id, wears);
        });

      return Live.of({
        open,
        onFoot: (player, check) => {
          const p = players.get(player);
          return p?.link.state === "open" ? city?.onFoot(p, check) : undefined;
        },
        census: Effect.sync(censusNow),
        refused: (code) => counts.refused(code),
        line,
        farewell,
        data,
        wore,
      });
    }),
  );
}
