import { type Balances, COMMAND_ID, DAY_MS, MOST_FLUSHED, type PlayerId } from "@sequoia-leaf/core";
import { bringTo, passAway } from "@sequoia-leaf/raid/sitting/away.ts";
import { advance } from "@sequoia-leaf/raid/sitting/clock.ts";
import { command, openSitting, readCommand, type SittingCommand } from "@sequoia-leaf/raid/sitting/commands.ts";
import { decodeSitting, sittingIsNewer } from "@sequoia-leaf/raid/sitting/keep.ts";
import { type Away, mindAway, startsAt } from "@sequoia-leaf/raid/sitting/lobby.ts";
import type { Member, Sitting } from "@sequoia-leaf/raid/sitting/sitting.ts";
import { type SittingView, sittingView } from "@sequoia-leaf/raid/sitting/view.ts";
import { Clock, Context, Effect, Layer, Option, RcMap, Schema, Semaphore } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient } from "effect/sql";

import { PlayerNames } from "../game/names.ts";
import { LivePlayers } from "../live/players.ts";
import { Coins } from "../play/coins.ts";
import { PlayPace } from "../play/pace.ts";
import { PlayStore } from "../play/store.ts";
import type { DiscordId } from "../wire.ts";
import { admitOf, type Joining, joinOf } from "./calls.ts";
import { CallMembers } from "./members.ts";
import type { Record } from "./store.ts";
import { type Answer, ANSWERS, type Loaded, type Lost, MOST_NOT_OVER, sittingWrites } from "./writes.ts";

export const OPEN_EVERY_MS = 60_000;
export const LISTED = 50;
export const KEPT_MS = DAY_MS;
const TRIES = 3;

export interface Caller {
  readonly playerId: PlayerId;
  readonly username: string;
  readonly discord: DiscordId | null;
}

export interface Shown {
  readonly id: string;
  readonly rev: number;
  readonly now: number;
  readonly view: SittingView;
  readonly purse: Balances;
}

export type Result = { readonly id: string } & Answer;

export type Reading =
  | ({ readonly status: "shown" } & Shown)
  | { readonly status: "unchanged"; readonly id: string; readonly rev: number; readonly now: number }
  | { readonly status: "missing" }
  | { readonly status: "unreadable" }
  | { readonly status: "updating" };

export type Opening =
  | ({ readonly status: "shown" } & Shown)
  | { readonly status: "seated_elsewhere" }
  | { readonly status: "full" }
  | { readonly status: "too_soon" }
  | { readonly status: "slow" }
  | { readonly status: "taken" };

export type Sending =
  | ({ readonly status: "done"; readonly results: readonly Result[] } & Shown)
  | { readonly status: "missing" }
  | { readonly status: "unreadable" }
  | { readonly status: "updating" }
  | { readonly status: "invalid"; readonly why: string }
  | { readonly status: "slow" }
  | { readonly status: "not_in_call" }
  | { readonly status: "unchecked" };

export interface Listed {
  readonly id: string;
  readonly by: Member;
  readonly sat: number;
  readonly closes: number;
  readonly starts: number | null;
}

export interface Listing {
  readonly now: number;
  readonly open: readonly Listed[];
  readonly yours: string | null;
}

export interface Sent {
  readonly id: string;
  readonly command: SittingCommand;
}

const SEATED_ELSEWHERE: Answer = { refused: "seated_elsewhere", why: "You are at another table." };

const KeptAnswer = Schema.Union([
  Schema.Struct({ notes: Schema.Array(Schema.Unknown) }),
  Schema.Struct({ refused: Schema.String, why: Schema.String }),
]);
const readKept = Schema.decodeUnknownSync(Schema.fromJsonString(KeptAnswer));

const isRecord = (v: unknown): v is { readonly [key: string]: unknown } =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function sentOf(commands: readonly unknown[]): readonly Sent[] | string {
  if (commands.length > MOST_FLUSHED) return `A batch holds at most ${MOST_FLUSHED} commands`;
  const sent: Sent[] = [];
  for (const raw of commands) {
    if (!isRecord(raw) || typeof raw["id"] !== "string" || !COMMAND_ID.test(raw["id"])) {
      return "Every command needs an id of its own: up to 64 letters, digits and _ . : -";
    }
    const id = raw["id"];
    if (sent.some((other) => other.id === id)) return "Two commands in the batch have the same id";
    const read = readCommand(raw);
    if (read === null) return `Command ${id} is not one of the table's`;
    sent.push({ id, command: read });
  }
  return sent;
}

function listed(id: string, t: Sitting): Listed[] {
  const { stage } = t;
  if (stage.at !== "open") return [];
  const by = stage.sat.find((m) => m.id === t.by);
  return by ? [{ id, by, sat: stage.sat.length, closes: stage.until, starts: startsAt(stage) }] : [];
}

const hex = (n: number): string => n.toString(16).padStart(8, "0");

const failed = (sitting: string, defect: unknown) =>
  Effect.annotateLogs(Effect.logError("Bringing a sitting to the clock failed", defect), { sitting });

function isMinded(t: Sitting, away: Away, now: number): boolean {
  if (t.stage.at !== "open") return passAway(t, away, now) !== t;
  const brought = advance(t, now);
  return brought.stage.at === "open" && mindAway(brought, away, now) !== brought;
}

const awayFrom =
  (players: LivePlayers["Service"], born: number): Away =>
  (member) => {
    const since = players.awaySince(member);
    return since === null ? null : Math.max(born, since);
  };

const parts = Effect.gen(function* () {
  const writes = yield* sittingWrites;
  const players = yield* LivePlayers;
  const random = yield* SecureRandom.SecureRandom;
  const lanes = yield* RcMap.make({ lookup: (_id: string) => Semaphore.make(1) });
  return {
    writes,
    store: writes.store,
    playStore: yield* PlayStore,
    coins: yield* Coins,
    names: yield* PlayerNames,
    pace: yield* PlayPace,
    members: yield* CallMembers,
    players,
    away: awayFrom(players, yield* Clock.currentTimeMillis),
    sql: yield* SqlClient.SqlClient,
    dice: random.intBetween(0, 0xffffffff),
    inLane: <A, E, R>(id: string, effect: Effect.Effect<A, E, R>) =>
      Effect.scoped(Effect.flatMap(RcMap.get(lanes, id), (lane) => lane.withPermit(effect))),
  };
});
export type Parts = Effect.Success<typeof parts>;

function jobsOf({ writes, store, coins, names, away, inLane }: Parts) {
  const job = <A>(id: string, work: (now: number) => Effect.Effect<A, Lost>) =>
    inLane(id, Effect.flatMap(Clock.currentTimeMillis, work).pipe(Effect.retry({ times: TRIES - 1 }), Effect.orDie));
  // One a newer Leaf wrote is left exactly as it is, seats and all; one that does not read otherwise is logged and has its seats freed, and its state kept as it is.
  const load = (id: string, now: number) =>
    Effect.gen(function* () {
      const row = yield* store.read(id);
      if (Option.isNone(row)) return "missing" as const;
      const { rev, state } = row.value;
      const sitting = decodeSitting(state);
      if (sitting !== null) return { rev, text: state, sitting } satisfies Loaded;
      const newer = sittingIsNewer(state);
      const said = newer ? "is a newer Leaf's; it is left as it is" : "does not read; it is kept as it is";
      yield* Effect.annotateLogs((newer ? Effect.logWarning : Effect.logError)(`A sitting stored ${said}`), {
        sitting: id,
        rev,
      });
      if (newer) return "updating" as const;
      yield* store.shelve(id, rev, now);
      return "unreadable" as const;
    });
  const bring = (id: string) =>
    job(id, (now) =>
      Effect.gen(function* () {
        const from = yield* load(id, now);
        if (typeof from === "string") return from;
        return { ...(yield* writes.keep(id, from, bringTo(from.sitting, away, now), now)), now };
      }),
    );
  const mind = (id: string) =>
    job(id, (now) =>
      Effect.gen(function* () {
        const from = yield* load(id, now);
        if (typeof from === "string") return from;
        return yield* writes.keep(id, from, mindAway(bringTo(from.sitting, away, now), away, now), now);
      }),
    );
  const shown = (id: string, rev: number, now: number, t: Sitting, viewer: PlayerId) =>
    Effect.map(coins.balances(viewer), (purse): Shown => ({ id, rev, now, view: sittingView(t, viewer), purse }));
  const freeUp = (player: PlayerId, here: string | null) =>
    Effect.gen(function* () {
      const seat = yield* store.seatOf(player);
      if (Option.isSome(seat) && seat.value !== here) yield* bring(seat.value);
    });
  const nameOf = ({ playerId, username }: Caller) =>
    Effect.map(names.of([playerId]), (named) => named.get(playerId) ?? username);
  return { job, load, bring, mind, shown, freeUp, nameOf };
}
export type Jobs = ReturnType<typeof jobsOf>;

function creatorOf({ writes, dice }: Parts, { shown }: Jobs) {
  return (caller: Caller, name: string, now: number, call?: string) =>
    Effect.gen(function* () {
      const id = `${hex(yield* dice)}${hex(yield* dice)}`;
      const t = openSitting({ now, seed: yield* dice, player: { id: caller.playerId, name } });
      const refused = yield* writes.create(id, t, now, call).pipe(
        Effect.as(null),
        Effect.catchTags({
          Lost: () => Effect.succeed<Opening>({ status: "seated_elsewhere" }),
          Full: () => Effect.succeed<Opening>({ status: "full" }),
          Taken: () => Effect.succeed<Opening>({ status: "taken" }),
        }),
      );
      if (refused !== null) return refused;
      return { status: "shown", ...(yield* shown(id, 0, now, t, caller.playerId)) } satisfies Opening;
    });
}
export type Create = ReturnType<typeof creatorOf>;

function batchOf({ writes, store, playStore, dice, players, away }: Parts, { load, shown }: Jobs) {
  return (id: string, caller: Caller, name: string, sent: readonly Sent[], now: number) =>
    Effect.gen(function* () {
      players.acted(caller.playerId, now);
      const from = yield* load(id, now);
      if (typeof from === "string") return { status: from } satisfies Sending;
      const elsewhere = Option.getOrNull(yield* store.seatOf(caller.playerId));
      const player: Member = { id: caller.playerId, name };
      let t = from.sitting;
      const results: Result[] = [];
      const answers: { id: string; answer: Answer }[] = [];
      for (const one of sent) {
        const before = yield* playStore.answered(caller.playerId, ANSWERS, one.id);
        if (Option.isSome(before)) {
          results.push({ id: one.id, ...readKept(before.value) });
          continue;
        }
        let answer = SEATED_ELSEWHERE;
        if (one.command.do !== "sit" || elsewhere === null || elsewhere === id) {
          const done = command(t, one.command, { now, seed: yield* dice, player });
          t = done.sitting;
          answer = done.ok ? { notes: done.notes } : { refused: done.code, why: done.why };
        }
        results.push({ id: one.id, ...answer });
        answers.push({ id: one.id, answer });
      }
      const kept = yield* writes.keep(id, from, bringTo(t, away, now), now, { player: caller.playerId, answers });
      return {
        status: "done",
        results,
        ...(yield* shown(id, kept.rev, now, kept.sitting, caller.playerId)),
      } satisfies Sending;
    });
}

export type Batch = ReturnType<typeof batchOf>;

export class Sittings extends Context.Service<
  Sittings,
  {
    readonly list: (player: PlayerId) => Effect.Effect<Listing>;
    readonly open: (caller: Caller) => Effect.Effect<Opening>;
    readonly join: (caller: Caller, instance: string) => Effect.Effect<Joining>;
    readonly read: (id: string, viewer: PlayerId, rev?: number) => Effect.Effect<Reading>;
    readonly send: (id: string, caller: Caller, commands: readonly unknown[]) => Effect.Effect<Sending>;
    readonly record: (player: PlayerId) => Effect.Effect<Record>;
    readonly sweep: Effect.Effect<number>;
    readonly mind: Effect.Effect<number>;
  }
>()("leaf/Sittings") {
  static readonly layer = Layer.effect(
    Sittings,
    Effect.gen(function* () {
      const made = yield* parts;
      const { store, playStore, pace } = made;
      const jobs = jobsOf(made);
      const batch = batchOf(made, jobs);
      const create = creatorOf(made, jobs);
      const admit = admitOf(made.members);
      const mind = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        let changed = 0;
        for (const { id, state } of yield* store.going(MOST_NOT_OVER)) {
          const t = decodeSitting(state);
          if (t === null) continue;
          if (!isMinded(t, made.away, now)) continue;
          yield* Effect.catchDefect(jobs.mind(id), (defect) => failed(id, defect));
          changed++;
        }
        return changed;
      });
      const tooSoon = (caller: Caller, now: number) =>
        Effect.map(store.openedSince(caller.playerId, now - OPEN_EVERY_MS), (n) => n > 0);
      const service: Omit<Sittings["Service"], "join"> = {
        list: (player) =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            const open = (yield* store.open(now, LISTED)).flatMap((row) => {
              const t = decodeSitting(row.state);
              return t === null ? [] : listed(row.id, t);
            });
            return { now, open, yours: Option.getOrNull(yield* store.seatOf(player)) };
          }),
        open: (caller) =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            if (!pace.take(caller.playerId, now, [1, 1])) return { status: "slow" } satisfies Opening;
            if (yield* tooSoon(caller, now)) return { status: "too_soon" } satisfies Opening;
            yield* jobs.freeUp(caller.playerId, null);
            if (Option.isSome(yield* store.seatOf(caller.playerId)))
              return { status: "seated_elsewhere" } satisfies Opening;
            return yield* create(caller, yield* jobs.nameOf(caller), now);
          }),
        read: (id, viewer, rev) =>
          Effect.gen(function* () {
            const at = rev === undefined ? Option.none() : yield* store.at(id);
            const now = yield* Clock.currentTimeMillis;
            if (Option.isSome(at) && at.value.rev === rev && (at.value.dueAt === null || at.value.dueAt > now))
              return { status: "unchanged", id, rev, now } satisfies Reading;
            const brought = yield* jobs.bring(id);
            if (typeof brought === "string") return { status: brought } satisfies Reading;
            if (brought.rev === rev) return { status: "unchanged", id, rev, now: brought.now } satisfies Reading;
            const shown = yield* jobs.shown(id, brought.rev, brought.now, brought.sitting, viewer);
            return { status: "shown", ...shown } satisfies Reading;
          }),
        send: (id, caller, commands) =>
          Effect.gen(function* () {
            const sent = sentOf(commands);
            if (typeof sent === "string") return { status: "invalid", why: sent } satisfies Sending;
            const fresh: Sent[] = [];
            for (const one of sent)
              if (Option.isNone(yield* playStore.answered(caller.playerId, ANSWERS, one.id))) fresh.push(one);
            if (!pace.take(caller.playerId, yield* Clock.currentTimeMillis, [1, fresh.length]))
              return { status: "slow" } satisfies Sending;
            const sits = sent.some((one) => one.command.do === "sit");
            const call = fresh.some((one) => one.command.do === "sit")
              ? Option.getOrNull(yield* store.callOf(id))
              : null;
            const barred = call === null ? null : yield* admit(caller, call);
            if (barred !== null) return { status: barred } satisfies Sending;
            if (sits) yield* jobs.freeUp(caller.playerId, id);
            const name = sits ? yield* jobs.nameOf(caller) : caller.username;
            return yield* jobs.job(id, (now) => batch(id, caller, name, sent, now));
          }),
        record: (player) => store.record(player),
        sweep: Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const due = yield* store.due(now, MOST_NOT_OVER);
          for (const id of due) yield* Effect.catchDefect(jobs.bring(id), (defect) => failed(id, defect));
          yield* mind;
          yield* store.letGo(now - KEPT_MS);
          return due.length;
        }),
        mind,
      };
      return Sittings.of({ ...service, join: joinOf(made, jobs, { batch, create, admit, tooSoon }) });
    }),
  );
}
