import { type Held, type Item, ITEMS_FROM, type PlayerId, type ToClient, type Use, useOf } from "@sequoia-leaf/core";
import { Cause, Effect, Queue } from "effect";
import { SecureRandom } from "effect/crypto";

import { Items } from "../items/store.ts";
import { Tuning } from "../tuning/tuning.ts";
import type { Player } from "./player.ts";
import { type Asker, Paced, QUEUED, stillThere, type Talking } from "./talk.ts";

/** Uses settled at once: each reads and writes a holding. */
const SPENDERS = 2;
const SWEEP_EVERY = 60_000;
/** A use's wait is remembered this long at most: the longest `wait` the `items` data takes. */
const LONGEST_WAIT = 3600_000;
/** A use still settling after this (a question the moderator never answered, a settle that failed) no longer holds the next. */
const SETTLES_WITHIN = 60_000;

const say = (m: ToClient): string => JSON.stringify(m);

const keyOf = (player: PlayerId, item: string): string => `${player} ${item}`;

const held = (p: Player, c: number, why: Held, until: number | null): void =>
  void p.send(say(until === null ? { t: "held", c, why } : { t: "held", c, why, until }));

/** A use that passed the gates here: what it is, and the question when one is shown with it. */
interface Using extends Asker {
  readonly c: number;
  readonly item: Item;
  readonly use: Use;
  readonly text?: string;
  readonly at: number;
}

export interface Uses {
  /** A `use` frame: the cheap gates here and now, a question through talk's, then the holding and the room. */
  readonly use: (p: Player, c: number, item: string, text: string | undefined, now: number, bad: () => void) => void;
}

/**
 * Items used in the live rooms. A use passes the gates cheapest first, in the socket's turn: the item
 * is one used (not worn), the player's wait since their last use of it, the room's pace (`items.room`),
 * and a question through talk's gates and moderator (`Talking.hear`). A question that cannot be judged
 * (talk `closed`, `members_only`, `resting`) is left out, and the item answers anyway; one held is
 * the use held. Then a few fibers read the holding, take a charge, draw, and tell the room `used`: a
 * charge is spent only when `used` goes out.
 */
export const using = (talks: Talking) =>
  Effect.gen(function* () {
    const tuning = yield* Tuning;
    const items = yield* Items;
    const random = yield* SecureRandom.SecureRandom;
    const queue = yield* Queue.bounded<Using>(QUEUED);
    // When each player last used each item, and when the uses still settling were made, by `player item`.
    const last = new Map<string, number>();
    const pending = new Map<string, number>();
    const rooms = new Map<string, Paced>();
    const swept = { at: Number.NEGATIVE_INFINITY };

    const sweep = (now: number): void => {
      if (now - swept.at < SWEEP_EVERY) return;
      swept.at = now;
      for (const [key, at] of last) if (now - at >= LONGEST_WAIT) last.delete(key);
      for (const [key, at] of pending) if (now - at >= SETTLES_WITHIN) pending.delete(key);
      for (const [name, pace] of rooms) if (pace.full(now)) rooms.delete(name);
    };

    const settle = (u: Using) =>
      Effect.gen(function* () {
        // A user who left the room before it settled spends nothing, and nobody is told.
        if (!stillThere(u)) return;
        if (!(yield* items.spend(u.p.identity.playerId, u.item, u.at))) return held(u.p, u.c, "not_held", null);
        const drew = u.use.draw((yield* random.intBetween(0, 2 ** 32, { halfOpen: true })) / 2 ** 32);
        last.set(keyOf(u.p.identity.playerId, u.item.id), u.at);
        const used = { item: u.item.id, ...(u.text === undefined ? {} : { text: u.text }) };
        u.room.used(u.occupant.member.id, drew === undefined ? used : { ...used, drew }, u.at, u.c);
      });

    /** A use settled: whatever became of it, the next use of the item no longer waits on it. */
    const settled = (u: Using) =>
      settle(u).pipe(
        Effect.ensuring(Effect.sync(() => pending.delete(keyOf(u.p.identity.playerId, u.item.id)))),
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.logWarning("item_use", cause),
        ),
      );

    for (let i = 0; i < SPENDERS; i++)
      yield* Effect.forkScoped(Effect.forever(Effect.flatMap(Queue.take(queue), settled)));

    const use = (p: Player, c: number, id: string, text: string | undefined, now: number, bad: () => void): void => {
      const place = p.place;
      if (p.speaks < ITEMS_FROM) return bad();
      if (place.at !== "room") return void p.send(say({ t: "error", code: "not_in_room" }));
      const data = tuning.items();
      const item = data.items.find((i) => i.id === id);
      if (item === undefined) return held(p, c, "not_held", null);
      const how = useOf(item);
      // A worn item is never used: the page knows its kind.
      if (how === null) return bad();
      const key = keyOf(p.identity.playerId, id);
      sweep(now);
      const was = last.get(key);
      const settling = pending.get(key);
      if (settling !== undefined && now - settling < SETTLES_WITHIN) return held(p, c, "waiting", null);
      if (was !== undefined && now - was < how.wait * 1000) return held(p, c, "waiting", was + how.wait * 1000);
      const room = rooms.get(place.room.name) ?? new Paced(data.room, now);
      rooms.set(place.room.name, room);
      if (!room.take(data.room, now)) return held(p, c, "slow_down", null);
      const asker: Asker = { p, occupant: place.occupant, room: place.room };
      const asked: Using = { ...asker, c, item, use: how, at: now };
      pending.set(key, now);
      const offer = (u: Using): void => {
        if (Queue.offerUnsafe(queue, u)) return;
        pending.delete(key);
        held(p, c, "slow_down", null);
      };
      if (!how.asks || text === undefined) return offer(asked);
      const heard = talks.hear(asker, text, now, (judged) =>
        Effect.suspend(() => {
          if (judged.outcome === "unkind") {
            pending.delete(key);
            return Effect.sync(() => talks.told(p, c, "unkind", judged.until));
          }
          // Shown when it passed; asked without it when it could not be judged; nothing when they left.
          if (judged.outcome === "left") return Effect.sync(() => pending.delete(key));
          return settled(judged.outcome === "said" ? { ...asked, text: judged.text } : asked);
        }),
      );
      if (heard.is === "waiting") return;
      if (heard.is === "empty" || heard.why === "closed" || heard.why === "members_only") return offer(asked);
      pending.delete(key);
      talks.told(p, c, heard.why, heard.until);
    };

    return { use } satisfies Uses;
  });
