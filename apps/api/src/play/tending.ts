import {
  type GameId,
  NO_POSTCARDS,
  type PlayerId,
  type Running,
  type Standing,
  type WorldGiven,
} from "@sequoia-leaf/core";
import { Context } from "effect";

import type { Estate } from "../world/estate.ts";
import { ctxOf, type Given, type Held, NOTHING_GIVEN, type Opened, type Played } from "./games.ts";

// A state that runs on is written again this long after it was last written, by the sweep (every `TEND_EVERY`): what is saved is at most about a minute behind, so a restart catches nobody up for long.
export const TEND_AFTER = 50_000;
export const TEND_EVERY = "10 seconds";

/**
 * How Leaf keeps a watched state live (`Play`): every `everyMs` it runs on in memory, unwritten, each
 * state a page asked for in the last `watchedMs` or whose room has a page in it, so a command meets a
 * state at most about a second behind. At most `most` states are kept, each holding its copy (a large
 * yard is about 1.5 MB decoded); a state past that is not kept and is caught up as before. Keeping
 * takes at most `msASecond` of the serving thread a second; what is left goes first the next second.
 * Null keeps none (the tests' own Leaf, unless a test asks).
 */
export interface KeptLive {
  readonly everyMs: number;
  readonly watchedMs: number;
  readonly most: number;
  readonly msASecond: number;
}
export const KeptLive = Context.Reference<KeptLive | null>("leaf/KeptLive", {
  defaultValue: () => ({ everyMs: 1000, watchedMs: 75_000, most: 64, msASecond: 40 }),
});

export const standsStill = (held: Held, player: PlayerId, guest: boolean) =>
  !held.run(ctxOf({ playerId: player, guest }, Infinity, 0, 0, NOTHING_GIVEN), () => false);

export const rests = (held: Held, player: PlayerId, guest: boolean) =>
  standsStill(held, player, guest) && held.unposted() === null;

export interface Left {
  readonly estate?: Estate;
  readonly text: string;
  readonly changed: boolean;
  readonly standing: Standing | null;
  readonly won: readonly string[];
  readonly dueAt: number | null;
  readonly postcard: string | null;
}
export function left(
  played: Played,
  held: Held,
  game: Opened,
  text: string,
  before: { readonly text: string; readonly rev?: number | null },
  given: Given,
  player: PlayerId,
  guest: boolean,
  at: number,
): Left {
  const changed = text !== before.text;
  return {
    text,
    changed,
    ...(held.estate && (changed || before.rev === null) && { estate: held.estate() }),
    standing: changed ? game.standing() : null,
    won: changed ? game.awards(given.awards).filter((id) => !given.awards.includes(id)) : [],
    dueAt: played.tends && !standsStill(held, player, guest) ? at + TEND_AFTER : null,
    postcard: held.post(changed),
  };
}

export interface TendAsked {
  readonly game: GameId;
  readonly player: PlayerId;
  readonly guest: boolean;
  readonly text: string;
  readonly postcard: string | null;
  readonly due: boolean;
  readonly at: number;
  readonly awards: readonly string[];
  readonly room: number;
}

export interface SliceAsked extends TendAsked {
  readonly id: number;
  readonly ms: number;
  readonly lands?: readonly { readonly id: string; readonly body: string }[];
  readonly world?: WorldGiven | null;
}

export type Sliced =
  | { readonly status: "unreadable" }
  | { readonly status: "rests" }
  | { readonly status: "unchanged" }
  | ({
      readonly status: "kept";
      readonly stood: Standing | null;
      readonly further: boolean;
      readonly at: number;
      readonly from: Running | null;
      readonly running: Running | null;
    } & Left);

export function within(ms: number): () => boolean {
  const until = performance.now() + ms;
  let steps = 0;
  return () => steps++ === 0 || (steps & 31) !== 0 || performance.now() < until;
}

export function sliceOf(played: Played, held: Held, asked: SliceAsked): Sliced {
  const { player, guest, at } = asked;
  if (asked.due && rests(held, player, guest)) return { status: "rests" };
  const stood = held.standing();
  const given: Given = { awards: asked.awards, postcards: NO_POSTCARDS };
  const running = ctxOf({ playerId: player, guest }, at, 0, 0, given);
  const from = held.running(at);
  const ran = held.run(running, () => false);
  const further = ran && held.run(running, from === null ? () => true : within(asked.ms));
  if (!ran && held.unposted() === null) return { status: "unchanged" };
  const keptAt = further ? (held.running(at)?.at ?? at) : at;
  // Travel and pay for the elapsed ticks under the earlier roads and orders.
  // Refresh only at the target, as when Play opens a yard on the serving thread.
  const opening = !further && asked.world ? { ...given, world: asked.world } : given;
  const game = held.open(ctxOf({ playerId: player, guest }, keptAt, 0, asked.room, opening));
  const kept = left(played, held, game, game.text(), asked, given, player, guest, keptAt);
  return { status: "kept", stood, further, at: keptAt, from, running: held.running(at), ...kept };
}

const KEPT_STATES = 8;

export function slicer(playedOf: (game: GameId) => Played): (asked: SliceAsked) => Sliced {
  const kept = new Map<number, { readonly held: Held; readonly text: string }>();
  return (asked) => {
    const played = playedOf(asked.game);
    // The home and its outposts belong to this turn alone. A later turn can
    // run on any worker from the saved text and the same immutable records.
    if (asked.lands) {
      const bodies = new Map(asked.lands.map(({ id, body }) => [id, body]));
      const held = played.read(asked.text, asked.postcard, bodies, "once");
      return held === null ? { status: "unreadable" } : sliceOf(played, held, asked);
    }
    const was = kept.get(asked.id);
    kept.delete(asked.id);
    const held = was?.text === asked.text ? was.held : played.read(asked.text, asked.postcard);
    if (held === null) return { status: "unreadable" };
    held.stored(asked.postcard);
    const sliced = sliceOf(played, held, asked);
    if (sliced.status !== "kept" || !sliced.further) return sliced;
    kept.set(asked.id, { held, text: sliced.text });
    for (const id of kept.keys()) if (kept.size > KEPT_STATES) kept.delete(id);
    return sliced;
  };
}
