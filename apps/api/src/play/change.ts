/**
 * A change made to a player's state from outside its game's commands (`Play.change`): the country's,
 * a home taken or moved, an outpost taken or given up, a route joined, a cart bought. It is a job of
 * its own in the state's lane, so it comes in the lane's one order with the page's opens and batches
 * and Leaf's tends, and is done to the copy the lane holds, brought to the job's moment as an open
 * brings it: nothing can come between the state it is given and the keeping of what it made. The
 * play service knows it only as a function from that state to what to keep, and what else to write
 * in the transaction that keeps it (`Changed`).
 */
import type { Ctx, PlayerId } from "@sequoia-leaf/core";
import { Effect, Result } from "effect";

import type { CoinEntry } from "./coins.ts";
import { ctxOf, type Given, type Held, type Played } from "./games.ts";
import type { Copy, Job } from "./lanes.ts";
import { left } from "./tending.ts";
import { Lost, NOTHING_DONE, type Writing } from "./write.ts";

/** Who changes it, as the play service knows a player (`Playing`). */
interface Who {
  readonly playerId: PlayerId;
  readonly guest: boolean;
}

/**
 * The state as the lane holds it, brought to the job's moment: its text (null: there is none yet),
 * the `rev` it came from (null: not stored yet), its generation (`born`: 0 for none, or one made
 * before Leaf kept it), and the moment.
 */
export interface Changing {
  readonly text: string | null;
  readonly rev: number | null;
  readonly born: number;
  readonly at: number;
}

/**
 * What a change comes to: an answer, nothing kept; or a state to keep, its text and that text read
 * as the play service holds a state (`Held`), the Coins it moves, what else its transaction writes
 * (`also`: failing `Lost` to be tried again, or with an answer to give, nothing kept), and its answer
 * at the `rev` it is kept at.
 */
export type Changed<A> =
  | { readonly answer: A }
  | {
      readonly text: string;
      readonly held: Held;
      readonly entries: readonly CoinEntry[];
      readonly also: Effect.Effect<void, Lost | { readonly refused: A }>;
      readonly answer: (rev: number) => A;
      /** Whether it sets the state on a land (a home taken or moved): a page that read it before plays on it no more. */
      readonly places?: boolean;
    };

/** A change: from the state as the lane holds it to what to keep. `Lost` where what it read moved on. */
export type Change<A> = (now: Changing) => Effect.Effect<Changed<A>, Lost>;

/** What `Play.change` answers: the change's answer; or none, the state stored does not read. `Lost` where what is stored moved on. */
export type ChangeAnswer<A> = { readonly status: "done"; readonly answer: A } | { readonly status: "unreadable" };

/** The play service's means a change's job works with. */
export interface Means {
  readonly brought: (
    job: Job,
    maker: Who | null,
  ) => Effect.Effect<{ readonly copy: Copy; readonly given: Given } | null | undefined, Lost>;
  readonly given: (player: PlayerId, at: number) => Effect.Effect<Given>;
  readonly write: <E>(
    writing: Writing,
    also: Effect.Effect<void, E>,
  ) => Effect.Effect<{ readonly rev: number }, Lost | E>;
  readonly coded: <A>(job: Job, make: () => A) => A;
  /** Tells the state's room that what a visitor is shown changed (`Played.room`). */
  readonly tell: (played: Played, player: PlayerId, rev: number) => void;
}

/** What the job hands back to `Play.change`: an answer, or that what is stored moved on. */
type Done<A> = ChangeAnswer<A> | { readonly status: "lost" };

/** A change's state to keep. */
type Kept<A> = Extract<Changed<A>, { readonly held: Held }>;

/** The state a change is given: the lane's copy as brought to the job's moment, or none. */
const changingOf = (job: Job, copy: Copy | undefined, ctx: Ctx, means: Means): Changing =>
  copy === undefined
    ? { text: null, rev: null, born: 0, at: job.at }
    : { text: means.coded(job, () => copy.held.open(ctx).text()), rev: copy.rev, born: copy.born ?? 0, at: job.at };

/** The keeping of what a change made, over the copy it was given (none: a first state). */
function writingOf<A>(
  job: Job,
  copy: Copy | undefined,
  made: Kept<A>,
  guest: boolean,
  given: Given,
  ctx: Ctx,
): Writing {
  const { player, played } = job.lane;
  const before = copy?.text ?? made.text;
  const leftAs = left(played, made.held, made.held.open(ctx), made.text, before, given, player, guest, job.at);
  return {
    player,
    played,
    rev: copy?.rev ?? null,
    made: before,
    stood: copy?.stood ?? null,
    guest,
    at: job.at,
    left: leftAs,
    done: { ...NOTHING_DONE, entries: made.entries },
    places: made.places === true,
  };
}

/** The lane's copy once what a change made is kept at `rev`. */
function copyAfter<A>(job: Job, copy: Copy | undefined, made: Kept<A>, writing: Writing, rev: number): Copy {
  const stood = writing.left.standing ?? copy?.stood;
  // A change that sets the state on a land notes it at the `rev` it kept: the placing goes with the copy.
  const placed = writing.places === true ? rev : copy?.placed;
  return {
    rev,
    text: made.text,
    guest: writing.guest,
    born: copy?.born ?? job.at,
    at: job.at,
    held: made.held,
    unsaved: false,
    ...(stood === undefined || stood === null ? {} : { stood }),
    ...(placed === undefined ? {} : { placed }),
  };
}

/**
 * The change's job (`Change`): the lane's copy brought to the job's moment, never made (a player with
 * no state is given none); the change done to it; what it made kept over the copy's `rev`, with its
 * own writes, in one transaction; and the copy left as what was kept. Anything else (a refusal, what
 * is stored moved on) leaves nothing written, and the copy is let go.
 */
export const changing =
  <A>(means: Means, playing: Who, change: Change<A>) =>
  (job: Job) =>
    Effect.gen(function* (): Effect.fn.Return<() => Done<A>, Lost> {
      const { lane, at } = job;
      const got = yield* means.brought(job, null);
      if (got === null) return () => ({ status: "unreadable" });
      const given = got?.given ?? (yield* means.given(lane.player, at));
      const ctx = ctxOf(playing, at, 0, 0, given);
      const copy = got?.copy;
      const made = yield* change(changingOf(job, copy, ctx, means));
      if (!("held" in made)) return () => ({ status: "done", answer: made.answer });
      const writing = writingOf(job, copy, made, playing.guest, given, ctx);
      const kept = yield* Effect.result(means.write(writing, made.also));
      if (Result.isFailure(kept)) {
        lane.copy = undefined;
        const { failure } = kept;
        return () => (failure instanceof Lost ? { status: "lost" } : { status: "done", answer: failure.refused });
      }
      const { rev } = kept.success;
      lane.copy = copyAfter(job, copy, made, writing, rev);
      means.tell(lane.played, lane.player, rev);
      return () => ({ status: "done", answer: made.answer(rev) });
    });

/** What `Play.change` gives its caller of the job's answer: `Lost` failed, for the caller to try it all again. */
export const fromLine = <A>(done: Done<A>): Effect.Effect<ChangeAnswer<A>, Lost> =>
  done.status === "lost" ? Effect.fail(new Lost()) : Effect.succeed(done);
