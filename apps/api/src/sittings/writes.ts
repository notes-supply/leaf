import { type Logged, parsePlayerId } from "@sequoia-leaf/core";
import { roomsFought } from "@sequoia-leaf/raid/record.ts";
import { paidOff } from "@sequoia-leaf/raid/sitting/commands.ts";
import { encodeSitting } from "@sequoia-leaf/raid/sitting/keep.ts";
import { CHAIRS, type Owed, type Sitting } from "@sequoia-leaf/raid/sitting/sitting.ts";
import { Data, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { Coins } from "../play/coins.ts";
import { PlayStore } from "../play/store.ts";
import { type Place, type SittingStore, sittingStore, type Writing } from "./store.ts";
import { sittingsTold } from "./told.ts";

export class Lost extends Data.TaggedError("Lost") {}
export class Full extends Data.TaggedError("Full") {}
export class Taken extends Data.TaggedError("Taken") {}

export const MOST_NOT_OVER = 500;

export const GAME = "raid";
export const ANSWERS = "sittings";
const PAID_FOR = "The Little Raid, at a table";

export const LOGGED_SITTING = {
  opened: "raid_table_opened",
  started: "raid_table_started",
  ended: "raid_table_ended",
} as const;

export interface Loaded {
  readonly rev: number;
  readonly text: string;
  readonly sitting: Sitting;
}

export type Answer = { readonly notes: readonly unknown[] } | { readonly refused: string; readonly why: string };

export interface Asked {
  readonly player: string;
  readonly answers: readonly { readonly id: string; readonly answer: Answer }[];
}

const isMember = (seat: Sitting["seats"][number]) => seat.who.is === "member";
const memberId = (seat: Sitting["seats"][number]): string[] => (seat.who.is === "member" ? [seat.who.id] : []);
const started = (t: Sitting): boolean => t.seats.length > 0;
const isOver = (t: Sitting | null): boolean => t?.stage.at === "over";

export function seatedAt(t: Sitting): string[] {
  const { stage } = t;
  if (stage.at === "open") return stage.sat.map((m) => m.id);
  if (stage.at === "over") return [];
  return t.seats.filter((seat) => seat.place === null).flatMap(memberId);
}

export function writingOf(t: Sitting, state: string): Writing {
  const { stage } = t;
  return stage.at === "over"
    ? { state, stage: stage.at, dueAt: null, endedAt: stage.ended }
    : { state, stage: stage.at, dueAt: stage.until, endedAt: null };
}

const placesAt = (t: Sitting): Place[] =>
  t.seats.flatMap((seat) =>
    seat.who.is === "member" && seat.place !== null ? [{ player: seat.who.id, place: seat.place }] : [],
  );

export function placesOf(before: Sitting | null, after: Sitting): Place[] {
  const had = new Set((before === null ? [] : placesAt(before)).map((p) => p.player));
  return placesAt(after).filter((p) => !had.has(p.player));
}

const roomsOf = (t: Sitting): number => Math.max(0, ...t.seats.map((seat) => roomsFought(seat.run)));

export function loggedOf(id: string, before: Sitting | null, after: Sitting): Logged[] {
  const logged: Logged[] = [];
  if (before === null) logged.push({ kind: LOGGED_SITTING.opened, data: { sitting: id } });
  if (!(before !== null && started(before)) && started(after)) {
    const members = after.seats.filter(isMember).length;
    logged.push({ kind: LOGGED_SITTING.started, data: { sitting: id, members } });
  }
  if (!isOver(before) && isOver(after) && started(after)) {
    const places = placesAt(after);
    logged.push({ kind: LOGGED_SITTING.ended, data: { sitting: id, rooms: roomsOf(after), places } });
  }
  return logged;
}

function followsIn(coins: Coins["Service"], playStore: PlayStore["Service"], store: SittingStore) {
  const pay = (id: string, owed: readonly Owed[], now: number) =>
    Effect.forEach(
      owed,
      (o) =>
        Effect.gen(function* () {
          const member = parsePlayerId(o.member);
          if (member === undefined) return yield* Effect.die(new Error(`A sitting owed Coins to ${o.member}`));
          const amount = Math.min(o.coins, yield* coins.room(member, now));
          if (amount > 0)
            yield* coins.post(member, { amount, reason: PAID_FOR, game: GAME, key: `sitting:${id}:${o.key}` }, now);
        }),
      { discard: true },
    );

  const seatAll = (id: string, t: Sitting, now: number) =>
    Effect.gen(function* () {
      const wanted = seatedAt(t);
      const held = yield* store.seatsAt(id);
      yield* store.unseat(
        id,
        held.filter((player) => !wanted.includes(player)),
      );
      for (const player of wanted.filter((p) => !held.includes(p))) {
        if (!(yield* store.seat(player, id, now))) return yield* new Lost();
      }
    });

  return {
    follow: (id: string, before: Sitting | null, after: Sitting, owed: readonly Owed[], now: number) =>
      Effect.gen(function* () {
        yield* pay(id, owed, now);
        yield* seatAll(id, after, now);
        const places = placesOf(before, after);
        const at = after.stage.at === "over" ? after.stage.ended : now;
        if (places.length > 0) yield* store.place(id, places, CHAIRS, at);
        const logged = loggedOf(id, before, after);
        const by = parsePlayerId(after.by);
        if (by === undefined) return yield* Effect.die(new Error(`A sitting opened by ${after.by}`));
        if (logged.length > 0) yield* playStore.log(by, GAME, logged, now);
      }),
    answer: ({ player, answers }: Asked, rev: number, now: number) =>
      Effect.gen(function* () {
        const id = parsePlayerId(player);
        if (id === undefined || answers.length === 0) return;
        for (const one of answers) {
          if (!(yield* playStore.answer(id, ANSWERS, one.id, rev, JSON.stringify(one.answer))))
            return yield* new Lost();
        }
        yield* playStore.keepNewest(id, ANSWERS);
        const refused = answers.filter((one) => "refused" in one.answer).length;
        yield* playStore.count(id, answers.length - refused, refused, now);
      }),
  };
}

export const sittingWrites = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const store = yield* sittingStore;
  const { follow, answer } = followsIn(yield* Coins, yield* PlayStore, store);
  const tell = yield* sittingsTold;

  return {
    store,
    keep: (id: string, from: Loaded, next: Sitting, now: number, asked?: Asked) =>
      Effect.gen(function* () {
        const after =
          next.owed.length > 0
            ? paidOff(
                next,
                next.owed.map((o) => o.key),
              )
            : next;
        const text = encodeSitting(after);
        const changed = text !== from.text;
        if (!changed && (asked?.answers.length ?? 0) === 0) return { rev: from.rev, sitting: after };
        const rev = from.rev + (changed ? 1 : 0);
        yield* sql
          .withTransaction(
            Effect.gen(function* () {
              const at = changed
                ? yield* store.write(id, from.rev, writingOf(after, text))
                : yield* store.isAt(id, from.rev);
              if (!at) return yield* new Lost();
              if (changed) yield* follow(id, from.sitting, after, next.owed, now);
              if (asked) yield* answer(asked, rev, now);
            }),
          )
          .pipe(Effect.catchTag("SqlError", Effect.die));
        if (changed) yield* sql.afterCommit(Effect.sync(() => tell(id, rev, from.sitting, after)));
        return { rev, sitting: after };
      }),
    create: (id: string, t: Sitting, now: number, call?: string) =>
      Effect.gen(function* () {
        const by = parsePlayerId(t.by);
        if (by === undefined) return yield* Effect.die(new Error(`A sitting opened by ${t.by}`));
        yield* sql
          .withTransaction(
            Effect.gen(function* () {
              if ((yield* store.notOver) >= MOST_NOT_OVER) return yield* new Full();
              yield* store.create(id, by, now, writingOf(t, encodeSitting(t)));
              yield* follow(id, null, t, [], now);
              if (call !== undefined && !(yield* store.call(call, id, now))) return yield* new Taken();
            }),
          )
          .pipe(Effect.catchTag("SqlError", Effect.die));
        yield* sql.afterCommit(Effect.sync(() => tell(id, 0, null, t)));
      }),
  };
});
