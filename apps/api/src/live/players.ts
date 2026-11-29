import { Context, Layer } from "effect";

import type { Player } from "./player.ts";

/** How long Leaf remembers when a player's listener closed: longer than any wait an open table counts (`CLOCK.alone`). */
const HEARD_KEPT_MS = 60 * 60_000;

/** A player's listeners on this Leaf: how many are open, and when the last one closed. */
interface Heard {
  open: number;
  closed: number;
}

/**
 * Every player Live holds, by their Leaf id, in the one map Live keeps them in (`held`: Live alone
 * adds to it and forgets from it, as `Player` says); and the way the rest of Leaf tells one of them
 * something of their own (`tell`), on every connection they have open now: their presence one, in
 * whatever room it is, and their listener. What is told so is a word that something they read has
 * changed (core's `Nudge`), never what it is: the page reads it, and is shown only what that shows
 * it. A player with no connection just now is told nothing, and reads again as their page connects
 * again. In memory, in this process, as Live's rooms are.
 *
 * It also keeps when each player last had a listener open (`awaySince`): the raid page holds one
 * while the member is at a live table, so that is whether they are there, for an open table whose
 * starter is away (the raid's `sitting/lobby.ts`). One this Leaf never heard has been away for ever,
 * as far as it knows: the sittings count from when they started.
 */
export class LivePlayers extends Context.Service<
  LivePlayers,
  {
    /** Live's players, by Leaf id. Only Live changes it. */
    readonly held: Map<string, Player>;
    /** Says a frame to each of these players on every connection they have open; gives back how many players took it. */
    readonly tell: (players: Iterable<string>, frame: string) => number;
    /** How many frames have been told since Leaf started, each counted once however many took it. */
    readonly told: () => number;
    /** A listener of the player's opened. Only Live calls it. */
    readonly listening: (player: string) => void;
    /** A listener of the player's closed, at a moment. Only Live calls it. */
    readonly unheard: (player: string, now: number) => void;
    /** Null while the player has a listener open; else when their last closed, or -Infinity for never on this Leaf. */
    readonly awaySince: (player: string) => number | null;
  }
>()("leaf/LivePlayers") {
  static readonly layer = Layer.sync(LivePlayers, () => {
    const held = new Map<string, Player>();
    const heard = new Map<string, Heard>();
    const count = { told: 0, swept: Number.NEGATIVE_INFINITY };
    /** Forgets, now and then, those whose last listener closed longer ago than any wait counts. */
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
      awaySince: (player) => {
        const h = heard.get(player);
        return h === undefined ? Number.NEGATIVE_INFINITY : h.open > 0 ? null : h.closed;
      },
    });
  });
}
