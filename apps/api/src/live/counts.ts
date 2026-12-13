import { Duration, Effect, Metric, Schedule, type Scope } from "effect";

import { MemoryWatch } from "../memory.ts";
import { live as metrics, liveRefused, readOnAsk } from "../metrics.ts";

export type Closed = "page" | "drop" | "leaf";

type Sent = "motion" | "about";

interface Minute {
  opened: number;
  closed: number;
  movesIn: number;
  textsIn: number;
  dropped: number;
  refused: Record<string, number>;
}

const noMinute = (): Minute => ({ opened: 0, closed: 0, movesIn: 0, textsIn: 0, dropped: 0, refused: {} });

export interface Census {
  readonly players: number;
  readonly connected: number;
  readonly rooms: Readonly<Record<string, number>>;
}

export type LiveLine = Omit<Census, "rooms"> & Readonly<Minute> & { readonly rooms: number; readonly told: number };

export class LiveCounts {
  minute = noMinute();
  readonly totals = {
    opened: 0,
    closed: { page: 0, drop: 0, leaf: 0 } satisfies Record<Closed, number>,
    dropped: 0,
    handoffs: 0,
    ticks: 0,
    roomsFlushed: 0,
    sent: {
      motion: { frames: 0, bytes: 0 },
      about: { frames: 0, bytes: 0 },
    } satisfies Record<Sent, { frames: number; bytes: number }>,
  };

  opened(): void {
    this.minute.opened++;
    this.totals.opened++;
  }

  closed(how: Closed): void {
    this.minute.closed++;
    this.totals.closed[how]++;
  }

  dropped(): void {
    this.minute.dropped++;
    this.totals.dropped++;
  }

  handedOver(): void {
    this.totals.handoffs++;
  }

  ticked(roomsFlushed: number): void {
    this.totals.ticks++;
    this.totals.roomsFlushed += roomsFlushed;
  }

  sent(kind: Sent, frames: number, bytes: number): void {
    this.totals.sent[kind].frames += frames;
    this.totals.sent[kind].bytes += bytes;
  }

  refused(code: string): Effect.Effect<void> {
    return Effect.andThen(
      Effect.sync(() => {
        this.minute.refused[code] = (this.minute.refused[code] ?? 0) + 1;
      }),
      Metric.update(liveRefused({ reason: code }), 1),
    );
  }
}

export const reportLive = (
  counts: LiveCounts,
  census: () => Census,
  told: () => number,
): Effect.Effect<Effect.Effect<LiveLine>, never, Scope.Scope> =>
  Effect.gen(function* () {
    const { totals } = counts;
    const watch = yield* MemoryWatch;
    if (watch) watch.rooms = () => Object.keys(census().rooms).length;
    yield* readOnAsk(
      [
        [metrics.players, () => census().players],
        [metrics.connections, () => census().connected],
        [metrics.rooms, () => Object.keys(census().rooms).length],
      ],
      [
        [metrics.opened, () => totals.opened],
        ...(["page", "drop", "leaf"] as const).map(
          (how) => [metrics.closed({ how }), () => totals.closed[how]] as const,
        ),
        [metrics.framesDropped, () => totals.dropped],
        [metrics.handoffs, () => totals.handoffs],
        [metrics.ticks, () => totals.ticks],
        [metrics.roomsFlushed, () => totals.roomsFlushed],
        ...(["motion", "about"] as const).flatMap((kind) => [
          [metrics.framesSent({ kind }), () => totals.sent[kind].frames] as const,
          [metrics.bytesSent({ kind }), () => totals.sent[kind].bytes] as const,
        ]),
      ],
    );
    let toldBefore = told();
    const line = Effect.sync((): LiveLine => {
      // Visit room names include the owner's id. Only their count belongs in a log.
      const { players, connected, rooms } = census();
      return {
        players,
        connected,
        rooms: Object.keys(rooms).length,
        ...counts.minute,
        refused: { ...counts.minute.refused },
        told: told() - toldBefore,
      };
    });
    const report = Effect.flatMap(line, (said) => {
      counts.minute = noMinute();
      toldBefore += said.told;
      if (said.players === 0 && said.opened === 0 && Object.keys(said.refused).length === 0) return Effect.void;
      return Effect.logInfo("live").pipe(Effect.annotateLogs({ ...said }));
    });
    yield* Effect.forkScoped(Effect.repeat(Effect.delay(report, Duration.minutes(1)), Schedule.forever));
    return line;
  });
