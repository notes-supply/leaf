import { Context, Layer } from "effect";

import type { Player } from "./player.ts";

const HEARD_KEPT_MS = 60 * 60_000;

interface Heard {
  open: number;
  closed: number;
}

// What is told so is a word that something they read has changed (core's `Nudge`), never what it is: the page reads it, and is shown only what that shows it.
export class LivePlayers extends Context.Service<
  LivePlayers,
  {
    readonly held: Map<string, Player>;
    readonly tell: (players: Iterable<string>, frame: string) => number;
    readonly told: () => number;
    readonly listening: (player: string) => void;
    readonly unheard: (player: string, now: number) => void;
    readonly acted: (player: string, now: number) => void;
    readonly awaySince: (player: string) => number | null;
  }
>()("leaf/LivePlayers") {
  static readonly layer = Layer.sync(LivePlayers, () => {
    const held = new Map<string, Player>();
    const heard = new Map<string, Heard>();
    const count = { told: 0, swept: Number.NEGATIVE_INFINITY };
    const forget = (now: number): void => {
      if (now - count.swept < HEARD_KEPT_MS) return;
      count.swept = now;
      for (const [id, h] of heard) if (h.open === 0 && now - h.closed > HEARD_KEPT_MS) heard.delete(id);
    };
    return LivePlayers.of({
      held,
      tell: (players, frame) => {
        let took = 0;
        for (const id of players) if (held.get(id)?.tell(frame) === true) took++;
        if (took > 0) count.told++;
        return took;
      },
      told: () => count.told,
      listening: (player) => {
        const h = heard.get(player);
        if (h) h.open++;
        else heard.set(player, { open: 1, closed: Number.NEGATIVE_INFINITY });
      },
      unheard: (player, now) => {
        const h = heard.get(player);
        if (h) heard.set(player, { open: Math.max(0, h.open - 1), closed: now });
        forget(now);
      },
      acted: (player, now) => {
        const h = heard.get(player);
        if (h) h.closed = now;
        else heard.set(player, { open: 0, closed: now });
      },
      awaySince: (player) => {
        const h = heard.get(player);
        return h === undefined ? Number.NEGATIVE_INFINITY : h.open > 0 ? null : h.closed;
      },
    });
  });
}
