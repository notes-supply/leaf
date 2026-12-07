/**
 * Keeping a player's state in a game: the play service's one transaction, which only checks and
 * writes. What is stored is checked first (the state is still at the `rev` its copy came from, or
 * there is none yet for a new one), then the balances the batch's commands were weighed against;
 * then the state, where it stands, what it shows newly won and what it tells the town, each
 * command's answer, the Leaf it took, the Coins it paid or took, what it logged and the pieces it
 * left. What is stored having moved on, nothing is written (`Lost`). A batch keeps what its commands
 * did; a tend, a batch of none, keeps the state alone, whichever thread brought it on (`tending.ts`).
 */
import type { Balances, Leaf, Logged, PlayerId, Standing } from "@sequoia-leaf/core";
import { Data, Effect } from "effect";
import type { SqlClient } from "effect/sql";

import type { Ledger } from "../ledger/store.ts";
import type { CoinEntry, Coins } from "./coins.ts";
import type { Played } from "./games.ts";
import type { Keeping, keptPieces } from "./kept.ts";
import type { PlayStore } from "./store.ts";
import type { Left } from "./tending.ts";

/** What is stored moved on while a job worked from its copy: another Leaf wrote it, or a tool did. */
export class Lost extends Data.TaggedError("Lost") {}

/** A spend of a command's as the ledger takes it: its amount checked, and keyed for the player and the game. */
export interface Taken {
  readonly amount: Leaf;
  readonly reason: string;
  readonly key: string;
}

/** What spends come to, in Leaf. */
export const sum = (spends: readonly Taken[]): number => spends.reduce((all, spend) => all + spend.amount, 0);

/**
 * What a batch's commands did, to keep with the state: each command's answer as kept (those done or
 * refused now, not those answered from before), how many were refused, the balances they were
 * weighed against (the ledger's: null, read for none), the Leaf they took, the Coins they paid or
 * took, what they logged, and the pieces they left for others to meet.
 */
export interface Done {
  readonly answers: readonly { readonly id: string; readonly kept: string }[];
  readonly refused: number;
  readonly against: { readonly coins: number; readonly room: number; readonly leaf: number | null };
  readonly taken: readonly Taken[];
  readonly entries: readonly CoinEntry[];
  readonly logs: readonly Logged[];
  readonly pieces: readonly Keeping[];
}

/** What a batch of no commands did: nothing. */
export const NOTHING_DONE: Done = {
  answers: [],
  refused: 0,
  against: { coins: 0, room: 0, leaf: null },
  taken: [],
  entries: [],
  logs: [],
  pieces: [],
};

/**
 * One keeping of a state: whose, of which game, the `rev` it was brought on from (null for a new one,
 * made by this write as `made`), where that stood (`stood`), whether its player is a guest, the
 * moment, what it was left as (`left`), and what the commands did.
 */
export interface Writing {
  readonly player: PlayerId;
  readonly played: Played;
  readonly rev: number | null;
  readonly made: string;
  readonly stood: Standing | null;
  readonly guest: boolean;
  readonly at: number;
  readonly left: Left;
  readonly done: Done;
  /** Whether it sets the state on a land (a home taken or moved): its `rev` is noted as where it was placed (`placed`). */
  readonly places?: boolean;
}

/** What the services the transaction writes through are. */
export interface Writers {
  readonly sql: SqlClient.SqlClient;
  readonly store: PlayStore["Service"];
  readonly coins: Coins["Service"];
  readonly ledger: Ledger["Service"];
  readonly kept: Effect.Success<typeof keptPieces>;
}

/**
 * The transaction that keeps a state (`Writing`): its new `rev`, and the player's balances as it
 * leaves them, for the page. A change from outside the game's commands (`change.ts`) writes what else
 * it keeps in the same transaction (`also`), once what is stored is found where its copy came from.
 */
export const writer = ({ sql, store, coins, ledger, kept }: Writers) => {
  /** Whether the balances a batch's commands were weighed against are as they were; a batch of none weighed nothing. */
  const unmoved = (player: PlayerId, at: number, { answers, against }: Done) =>
    answers.length === 0
      ? Effect.succeed(true)
      : Effect.gen(function* () {
          if ((yield* coins.balance(player)) !== against.coins) return false;
          if ((yield* coins.room(player, at)) !== against.room) return false;
          return against.leaf === null || (yield* ledger.account(player)).balance === against.leaf;
        });
  /** Keeps each command's answer at `rev`, in order: one kept for it already means another Leaf did it at this `rev`. */
  const answered = (player: PlayerId, game: Played["id"], rev: number, answers: Done["answers"]) =>
    Effect.forEach(
      answers,
      ({ id, kept: answer }) =>
        Effect.flatMap(store.answer(player, game, id, rev, answer), (fresh) => (fresh ? Effect.void : new Lost())),
      { discard: true },
    );
  /** Takes the Leaf the commands spent: weighed against the balance this transaction checked, a refusal is a defect. */
  const spent = (player: PlayerId, at: number, taken: Done["taken"]) =>
    Effect.forEach(
      taken,
      ({ amount, reason, key }) =>
        Effect.flatMap(
          ledger.post({ kind: "spend", playerId: player, amount, sink: "shop", idempotencyKey: key, memo: reason }, at),
          (posted) =>
            posted.status === "rejected"
              ? Effect.die(new Error(`The ledger refused ${key}: ${posted.reason}`))
              : Effect.void,
        ),
      { discard: true },
    );
  return <E = never>(
    { player, played, rev, made, stood, guest, at, left, done, places = false }: Writing,
    also: Effect.Effect<void, E> = Effect.void,
  ): Effect.Effect<{ readonly rev: number; readonly purse: Balances }, Lost | E> =>
    sql
      .withTransaction(
        Effect.gen(function* () {
          // What is stored first: the copy is kept over the `rev` it came from, or as the first state.
          const first =
            rev === null
              ? store.create(player, played.id, made, guest, at, left.dueAt)
              : store.isAt(player, played.id, rev);
          if (!(yield* first)) return yield* new Lost();
          yield* also;
          // Then the balances the commands were weighed against.
          if (!(yield* unmoved(player, at, done))) return yield* new Lost();
          const next = (rev ?? 0) + (left.changed ? 1 : 0);
          if (left.changed) {
            yield* store.stand(player, played.id, rev, stood, left.standing, guest, at);
            yield* store.write(player, played.id, left.text, guest, at, left.dueAt, places);
            yield* store.award(player, left.won, at);
          }
          // What the state tells the town, kept with it whenever it is not what is stored.
          yield* store.post(player, played.id, next, left.postcard, left.dueAt);
          yield* answered(player, played.id, next, done.answers);
          if (done.answers.length > 0) yield* store.keepNewest(player, played.id);
          yield* spent(player, at, done.taken);
          for (const entry of done.entries) yield* coins.post(player, entry, at);
          yield* store.log(player, played.id, done.logs, at);
          yield* kept.keep(player, played.id, done.pieces, at);
          yield* store.count(player, done.answers.length - done.refused, done.refused, at);
          // The balances as the batch leaves them, for the page: no other answer is needed.
          return { rev: next, purse: yield* coins.balances(player) };
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die));
};
