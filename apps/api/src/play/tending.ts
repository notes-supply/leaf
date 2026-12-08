/**
 * What tending a player's state comes to, worked out from the state alone, by the same functions on
 * whichever thread does it: whether it stands still, what a batch that leaves it so keeps of it
 * (`left`), and a stored state brought a slice of the way on toward a moment, as Leaf's own tend
 * brings it, on a catch-up worker (`sliceOf`, `slicer`).
 */
import { type GameId, NO_POSTCARDS, type PlayerId, type Running, type Standing } from "@sequoia-leaf/core";

import { ctxOf, type Given, type Held, NOTHING_GIVEN, type Opened, type Played } from "./games.ts";

/**
 * How long a state of a game that tends its states (`Game.tend`) may go unwritten before Leaf tends
 * it itself: long enough that one whose player's page is open, sending a command now and then, is
 * left to the page.
 */
export const TEND_AFTER = 2 * 60_000;

/** Whether a state stands still: would never go on by itself, however long. */
export const standsStill = (held: Held, player: PlayerId, guest: boolean) =>
  !held.run(ctxOf({ playerId: player, guest }, Infinity, 0, 0, NOTHING_GIVEN), () => false);

/**
 * Whether a state is Leaf's no more until it is written again: it stands still, and its postcard is
 * the one stored. One whose postcard is still to be written stays due until the batch that writes
 * it has it due as it then is, so that a write that fails is tried again.
 */
export const rests = (held: Held, player: PlayerId, guest: boolean) =>
  standsStill(held, player, guest) && held.unposted() === null;

/**
 * What a batch keeps of the state it leaves (`game`, opened from `held`, its text `text`), against
 * the text it came from (`before`): whether it changed, and if so where it stands and what it shows
 * newly won (of `given`); when it is next due a tend (never, standing still); and its postcard, when
 * that is to be written (`Held.post`, which takes it as stored).
 */
export interface Left {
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
  before: string,
  given: Given,
  player: PlayerId,
  guest: boolean,
  at: number,
): Left {
  const changed = text !== before;
  return {
    text,
    changed,
    standing: changed ? game.standing() : null,
    won: changed ? game.awards().filter((id) => !given.awards.includes(id)) : [],
    // A state that goes on by itself is Leaf's to tend once no page has kept it up for a while.
    dueAt: played.tends && !standsStill(held, player, guest) ? at + TEND_AFTER : null,
    postcard: held.post(changed),
  };
}

/**
 * A stored state to bring on to a moment (`at`), as Leaf's own tend does: its game, whose it is and
 * whether they were a guest when it was written, its text, the postcard stored with it and the
 * land records it names, whether it was stored due a tend, what its owner has won, and how much they may still earn (for the call
 * that keeps it). Only for a game that shows no doors: its postcards are none.
 */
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
  /** The land records the state names (`Played.needs`), each one's text by its id. */
  readonly records: Readonly<Record<string, string>>;
}

/**
 * A stored state to bring a slice of the way to its moment (`TendAsked.at`): at most `ms` of work,
 * and at least one step. `id` names the catch-up it is a slice of: a worker keeps a catch-up's state
 * between its slices (`slicer`), and reads the text again only for one it does not hold as that text.
 */
export interface SliceAsked extends TendAsked {
  readonly id: number;
  readonly ms: number;
}

/**
 * A slice done: a state that does not read (the play service says why and lets it be); one stored
 * due that rests (`rests`), due none until written again; one with nothing to write; or what keeping
 * it writes (`left`), with where it stood as it was given (`stood`), whether there is further to go,
 * the moment it is kept at (the asked moment once there, else the one it stands at, `Held.running`),
 * and how far it had run as the slice began and has run now (null for a game that does not say).
 */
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

/** `more` for a slice of `ms` milliseconds: at least one step, the clock read once every 32 after it. */
function within(ms: number): () => boolean {
  const until = performance.now() + ms;
  let steps = 0;
  return () => steps++ === 0 || (steps & 31) !== 0 || performance.now() < until;
}

/**
 * Brings a state a slice of the way on toward its moment and says what keeping it writes, in the
 * steps the play service takes for a tend on its own thread (running it on, and keeping it as a
 * batch of no commands keeps it). A slice short of the moment is kept at the moment it stands at, as
 * a tend to that moment would keep it: a state ends where it would however its running on is cut
 * up, and slices a game cannot say the moment of (`Held.running`) are not cut short.
 */
export function sliceOf(played: Played, held: Held, asked: SliceAsked): Sliced {
  const { player, guest, at } = asked;
  if (asked.due && rests(held, player, guest)) return { status: "rests" };
  const stood = held.standing();
  const given: Given = { awards: asked.awards, postcards: NO_POSTCARDS };
  // Running on is no call: it gets no dice, and nothing to pay.
  const running = ctxOf({ playerId: player, guest }, at, 0, 0, given);
  const from = held.running(at);
  const ran = held.run(running, () => false);
  const further = ran && held.run(running, from === null ? () => true : within(asked.ms));
  if (!ran && held.unposted() === null) return { status: "unchanged" };
  const keptAt = further ? (held.running(at)?.at ?? at) : at;
  const game = held.open(ctxOf({ playerId: player, guest }, keptAt, 0, asked.room, given));
  const kept = left(played, held, game, game.text(), asked.text, given, player, guest, keptAt);
  return { status: "kept", stood, further, at: keptAt, from, running: held.running(at), ...kept };
}

/** How many catch-ups' states a worker keeps between their slices: the one kept longest ago is let go first. */
const KEPT_STATES = 8;

/** A worker's slices (`sliceOf`), each catch-up's state kept between them, read again only where it is not held as the text given. */
export function slicer(playedOf: (game: GameId) => Played): (asked: SliceAsked) => Sliced {
  const kept = new Map<number, { readonly held: Held; readonly text: string }>();
  return (asked) => {
    const played = playedOf(asked.game);
    const was = kept.get(asked.id);
    kept.delete(asked.id);
    const records = { records: new Map(Object.entries(asked.records)) };
    const held = was?.text === asked.text ? was.held : played.read(asked.text, asked.postcard, records);
    if (held === null) return { status: "unreadable" };
    held.stored(asked.postcard);
    const sliced = sliceOf(played, held, asked);
    if (sliced.status !== "kept" || !sliced.further) return sliced;
    kept.set(asked.id, { held, text: sliced.text });
    for (const id of kept.keys()) if (kept.size > KEPT_STATES) kept.delete(id);
    return sliced;
  };
}
