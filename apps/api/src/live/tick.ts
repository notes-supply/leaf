import { SERVER_HZ } from "@sequoia-leaf/core";
import { Clock, Context, Duration, Effect, Schedule, type Scope } from "effect";

import type { LiveCounts } from "./counts.ts";
import { noTally, type Rooms, type Tally, type Told } from "./room.ts";
import type { Street } from "./street.ts";

export const TICK = Duration.millis(Math.floor(1000 / SERVER_HZ));

export interface TickTimes extends Readonly<Tally> {
  readonly late: number;
  readonly writing: number;
  readonly rooms: number;
}

export const LiveMeter = Context.Reference<((times: TickTimes) => void) | null>("leaf/LiveMeter", {
  defaultValue: () => null,
});

const tellRoom = (snapshot: Told, tally: Tally): Effect.Effect<boolean> =>
  Effect.suspend(() => {
    const before = tally.direct + tally.queued;
    const writes = Effect.forEach(snapshot.to, (r) => r.connection.writeIf(() => snapshot.for(r), tally), {
      discard: true,
    });
    return Effect.map(writes, () => tally.direct + tally.queued > before);
  });

export const ticking = (
  rooms: Rooms,
  counts: LiveCounts,
  city: Street | null = null,
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    const meter = yield* LiveMeter;
    let nextOrder = 0;
    const clock = yield* Clock.Clock;
    const millis = () => Number(clock.monotonicTimeNanosUnsafe()) / 1e6;
    let tick = 0;
    let tickBegan: number | null = null;
    const flush = Effect.flatMap(Clock.currentTimeMillis, (now) =>
      Effect.suspend(() => {
        tick++;
        city?.tick(now);
        const snapshots: Told[] = [];
        for (const room of rooms.busy()) {
          const snapshot = room.flush(tick, now);
          if (snapshot) snapshots.push(snapshot);
        }
        const tally = noTally();
        const writes = Effect.map(
          Effect.forEach(snapshots, (snapshot) => tellRoom(snapshot, tally)),
          (told) => told.filter(Boolean).length,
        );
        const counted = Effect.map(writes, (told) => {
          counts.ticked(told);
          return told;
        });
        // Refresh the sign on the existing clock, only while someone is on the street.
        // Reading orders in its own fiber keeps the live writes off the database's queue.
        let send = counted;
        if (city?.size && now >= nextOrder) {
          nextOrder = now + 5_000;
          send = Effect.andThen(Effect.forkIn(city.refresh, scope), counted);
        }
        if (meter === null) return Effect.asVoid(send);
        const began = millis();
        const late = tickBegan === null ? 0 : began - tickBegan - Duration.toMillis(TICK);
        tickBegan = began;
        return Effect.map(send, (told) => meter({ late, writing: millis() - began, rooms: told, ...tally }));
      }),
    );
    yield* Effect.forkScoped(Effect.repeat(flush, Schedule.fixed(TICK)));
  });
