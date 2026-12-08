import { Context, Layer } from "effect";

import type { Outbox } from "./room.ts";

export class Watchers extends Context.Service<
  Watchers,
  {
    readonly hear: (room: string, outbox: Outbox) => () => void;
    readonly heard: (room: string) => boolean;
    readonly tell: (room: string, frame: string) => void;
    readonly told: () => number;
  }
>()("leaf/Watchers") {
  static readonly layer = Layer.sync(Watchers, () => {
    const rooms = new Map<string, Set<Outbox>>();
    let told = 0;
    return Watchers.of({
      hear: (room, outbox) => {
        const those = rooms.get(room) ?? new Set();
        those.add(outbox);
        rooms.set(room, those);
        return () => {
          those.delete(outbox);
          if (those.size === 0 && rooms.get(room) === those) rooms.delete(room);
        };
      },
      heard: (room) => rooms.has(room),
      tell: (room, frame) => {
        const those = rooms.get(room);
        if (!those) return;
        told++;
        for (const outbox of those) outbox.send(frame);
      },
      told: () => told,
    });
  });
}
