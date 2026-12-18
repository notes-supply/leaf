import {
  type Balances,
  type CoinChange,
  COMMAND_ID,
  type Ctx,
  isLeaf,
  LOGGED,
  type Logged,
  mayBuy,
  MOST_FLUSHED,
  type PairRefused,
  type PlayerId,
} from "@sequoia-leaf/core";
import { Cause, Clock, Context, Data, Deferred, Effect, Exit, Fiber, Layer, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient, SqlSchema } from "effect/sql";

import { Allowances } from "../allowance.ts";
import { AppConfig } from "../config.ts";
import { Ledger } from "../ledger/store.ts";
import { Watchers } from "../live/watchers.ts";
import { MemoryWatch, retained } from "../memory.ts";
import { playOutcome, worksBufferGrowth } from "../metrics.ts";
import { WorldClaims } from "../world/claims.ts";
import { TownOrders } from "../world/orders.ts";
import { writerWatch } from "../writer-watch.ts";
import { Asked } from "./asked.ts";
import { budget } from "./budget.ts";
import { type Behind, catchingUp, CatchupPace, dueAway, readingOf } from "./catching.ts";
import { CatchupWorkers } from "./catchup.ts";
import { type CoinEntry, coinKey, Coins, payable } from "./coins.ts";
import { Copies } from "./copies.ts";
import {
  type Attempt,
  type Bodies,
  ctxOf,
  GAMES,
  type Given,
  type Held,
  type Opened,
  type Played,
  toRoom,
  unread,
} from "./games.ts";
import { type Keeping, keptPieces } from "./kept.ts";
import {
  type Copy,
  type Job,
  jobTimes,
  keyOf,
  type Kind,
  type Lane,
  measured,
  onWorkers,
  PlayMeter,
  storedCopy,
} from "./lanes.ts";
import { PlayPace } from "./pace.ts";
import { PlayStore, type StoredAt } from "./store.ts";
import { KeptLive, left, rests } from "./tending.ts";
import { during, RequestPlay } from "./timing.ts";
import { inTurns } from "./turns.ts";
import { type Lost, NOTHING_DONE, sum, type Taken, writer } from "./write.ts";

const ALLOWANCES_KEPT = 1000;
const DIFFERENCES = { rate: 1 / 60, burst: 1 } as const;
export { SLICE_NS } from "./budget.ts";
const TRIES = 3;
// Recent pages first. A release mustn't turn into a sweep of away yards.
const RESUME_MOST = 6;
export const HELD_TEXT_BYTES = 4 * 1024 * 1024;

type Work<A> = (job: Job) => Effect.Effect<(() => A) | Effect.Effect<A>, Lost>;

interface Shared<A> {
  readonly answers: Map<string, Deferred.Deferred<A>>;
  readonly key: string;
}

interface Kept {
  readonly player: PlayerId;
  readonly played: Played;
  asked: number;
  copy: Copy | undefined;
}

/**
 * A state set on another land (`place`): its text there and that land's record (none: no new land, as an outpost given
 * up), the Coins the rules moved doing it (`coins`, an outpost's price), and `stays` where the state stands where it
 * stood (an outpost taken or given up: no placing counted); or why not, said to the player.
 */
export type ToPlace =
  | {
      readonly text: string;
      readonly record?: { readonly id: string; readonly body: string };
      readonly coins?: readonly CoinChange[];
      readonly stays?: true;
    }
  | { readonly refused: string; readonly why: string };
/** What a placing came to: the state set on its land and written at `rev`, or why not. */
export type Placed =
  | { readonly status: "placed"; readonly rev: number }
  | { readonly status: "refused"; readonly code: string; readonly why: string }
  | { readonly status: "unreadable" };
/** Why a placing's `hold` held no site (`code`, as the claim answers it): nothing of the placing is written. */
export class Unheld extends Data.TaggedError("Unheld")<{ readonly code: string; readonly why: string }> {}

export interface Playing {
  readonly playerId: PlayerId;
  readonly guest: boolean;
}

export type Result =
  { readonly id: string; readonly notes: readonly unknown[] } | { readonly id: string; readonly refused: string };
const KeptAnswer = Schema.Union([
  Schema.Struct({ notes: Schema.Array(Schema.Unknown) }),
  Schema.Struct({ refused: Schema.String }),
]);
const readKept = Schema.decodeUnknownSync(Schema.fromJsonString(KeptAnswer));
const keptOf = (result: Result): string =>
  JSON.stringify("refused" in result ? { refused: result.refused } : { notes: result.notes });

export interface Shown {
  readonly rev: number;
  readonly now: number;
  readonly view: unknown;
  readonly purse: Balances;
  /** The placing the state stands on (`onOf`), or null for a state never placed: a batch played on another is not done. */
  readonly on: string | null;
}

/** A state opened; or none to open: unreadable, or none yet for a player whose state is made where their home is taken (`Played.homed`). */
export type Opening =
  ({ readonly status: "open" } & Shown) | { readonly status: "unreadable" } | { readonly status: "homeless" };

export type Visiting =
  Exclude<Opening, { readonly status: "homeless" }> | { readonly status: "nothing" } | { readonly status: "slow" };

export type Batch =
  | ({ readonly status: "done"; readonly results: readonly Result[] } & Shown)
  | { readonly status: "unreadable" }
  | { readonly status: "homeless" }
  | { readonly status: "invalid"; readonly why: string }
  | { readonly status: "slow" }
  | { readonly status: "moved" };

/**
 * What one change to two players' states came to (`Play.between`), `by` naming whose state stopped it: done, with what
 * it made and what `also` gave; refused by the game; stopped by `also` (nothing written); or not tried, a state
 * catching up on the workers, never made, or not read.
 */
export type Between<M, A, E> =
  | { readonly status: "done"; readonly made: M; readonly also: A }
  | { readonly status: "refused"; readonly refused: string; readonly by: Side }
  | { readonly status: "stopped"; readonly why: E }
  | { readonly status: "catching_up" | "missing" | "unreadable"; readonly by: Side };
type Side = "a" | "b";
const SIDES: readonly Side[] = ["a", "b"];

interface Sent {
  readonly action: string;
  readonly id: string;
  readonly command: unknown;
}

/** The placing a state stands on (`Shown.on`): its count of placings, which a page names with its batches; null for none. */
const onOf = (copy: Copy): string | null => (copy.placed > 0 ? String(copy.placed) : null);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const ofState = (born: number, key: string): string => (born === 0 ? key : `${born}:${key}`);

export { type JobTimes, type Kind, PlayMeter } from "./lanes.ts";

const failed = (player: PlayerId, game: string, defect: unknown) =>
  Effect.annotateLogs(Effect.logError(`Tending the ${game} state of ${player} failed`, defect), { player, game });

function sentOf(played: Played, commands: readonly unknown[]): readonly Sent[] | string {
  if (commands.length > MOST_FLUSHED) return `A batch holds at most ${MOST_FLUSHED} commands`;
  const sent: Sent[] = [];
  for (const command of commands) {
    if (!isRecord(command) || typeof command.id !== "string" || !COMMAND_ID.test(command.id)) {
      return "Every command needs an id of its own: up to 64 letters, digits and _ . : -";
    }
    const { id } = command;
    if (sent.some((other) => other.id === id)) return "Two commands in the batch have the same id";
    const action = played.action(command);
    if (action === null) return `Command ${id} is not one of the game's`;
    sent.push({ id, command, action });
  }
  return sent;
}

// A command may take Leaf (`Done.leaf`), never pay it in.
// Leaf does a page's commands in order with the game's rules, and keeps a batch in one transaction.
// A key the ledger has seen is not taken again, and the command stands.
// A stored state that will not read is left as it is: the player and the game are logged, and nothing is done.
// A batch is done whatever becomes of its request; any other job whose caller has gone while it waited is never done.
export class Play extends Context.Service<
  Play,
  {
    readonly open: (playing: Playing, played: Played, differs?: number) => Effect.Effect<Opening>;
    readonly read: (playing: Playing, played: Played, differs?: number) => Effect.Effect<Opening | Behind>;
    readonly send: (
      playing: Playing,
      played: Played,
      commands: readonly unknown[],
      on?: string | null,
    ) => Effect.Effect<Batch>;
    readonly visit: (
      player: PlayerId,
      played: Played,
      caller: Playing,
      told?: boolean,
    ) => Effect.Effect<Visiting | Behind>;
    readonly tend: (games: readonly Played[]) => Effect.Effect<Effect.Effect<void>>;
    readonly handOver: Effect.Effect<void>;
    readonly resume: Effect.Effect<void>;
    readonly beforePictures: (player: PlayerId) => Effect.Effect<void>;
    /**
     * Runs `effect` in the player's lane for the game, after every job before it there and before any after: a change
     * to what the state stands on (a home given up) that a placing must not cross.
     */
    readonly inLane: <A>(playing: Playing, played: Played, effect: Effect.Effect<A>) => Effect.Effect<A>;
    /**
     * Sets the player's state on another land, in its lane: run on to now (made, for a player who has none), set there
     * by `to` (the lane waiting on it: a land made in a worker), and written in one transaction with `hold` (failing `Unheld`: nothing is written), the land's record
     * kept, and one more placing counted (`Copy.placed`).
     */
    readonly place: (
      playing: Playing,
      played: Played,
      to: (text: string, bodies: Bodies) => Effect.Effect<ToPlace>,
      hold: Effect.Effect<void, Unheld>,
    ) => Effect.Effect<Placed>;
    /**
     * One change to `a`'s and `b`'s states of a game (`Game.between`, such as a trade) under both their lanes, taken in
     * one order, by player id, so two such changes never wait on each other: both states run on to now, the change made,
     * and both written in one transaction with `also`'s writes, or nothing written. A state the workers would catch up
     * first is not changed (`catching_up`). It is done whatever becomes of its request, as a batch is.
     */
    readonly between: <D, M, A, E>(
      a: Playing,
      b: Playing,
      played: Played<D, M>,
      deal: D,
      also: (made: M, at: number) => Effect.Effect<A, E>,
    ) => Effect.Effect<Between<M, A, E>>;
  }
>()("leaf/Play") {
  static readonly layer = Layer.effect(
    Play,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* PlayStore;
      const coins = yield* Coins;
      const ledger = yield* Ledger;
      const kept = yield* keptPieces;
      const asking = yield* Asked;
      // What the state asks Leaf to do off the thread that serves, once it is written (`asked.ts`): one ask a player.
      const offerAsks = (playing: Playing, played: Played, game: Opened) =>
        Effect.suspend(() => {
          const [ask] = game.asks();
          return ask === undefined
            ? Effect.void
            : asking.offer({ playing: { playerId: playing.playerId, guest: playing.guest }, played, ask });
        });
      const { gameLeafSpending, worldOpen } = yield* AppConfig;
      // A state made only where its home is taken (`Played.homed`) is made, while the world is open, by the take alone.
      const mayMake = (played: Played, placing: boolean): boolean => placing || !(worldOpen && played.homed);
      const claims = yield* WorldClaims;
      // What a game is given as it is played; a state made only where its home is taken is told its home's roads to the towns too.
      const lessons = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ notes: Schema.fromJsonString(Schema.Array(Schema.String)) }),
        execute: (player) => sql`SELECT coalesce(json_extract(journal,'$.book.notes'),'[]') AS notes
          FROM works_travellers WHERE player_id=${player}`,
      });
      const worldFor = (player: PlayerId, at: number, trading = true) =>
        Effect.gen(function* () {
          const world = yield* claims.towns(player);
          if (!world) return null;
          const makerNotes = (yield* lessons(player).pipe(Effect.orDie))[0]?.notes ?? [];
          if (!trading) {
            const townHelp = yield* towns.earned(player);
            return world.between || townHelp || makerNotes.length
              ? { names: [], ways: [], ...(world.between ? { between: world.between } : {}), townHelp, makerNotes }
              : null;
          }
          return {
            ...world,
            orders: yield* towns.told(at, player),
            townHelp: yield* towns.earned(player),
            makerNotes,
            builds: towns.builds(),
          };
        });
      const givenTo = (played: Played, player: PlayerId, doors: boolean, at: number) =>
        Effect.gen(function* () {
          const given = yield* store.given(player, doors, at);
          const world = played.homed ? yield* worldFor(player, at) : null;
          return world === null ? given : { ...given, world };
        });
      const random = yield* SecureRandom.SecureRandom;
      const clock = yield* Clock.Clock;
      const watchers = yield* Watchers;
      const meter = yield* PlayMeter;
      const catchups = yield* CatchupWorkers;
      const catchupPace = yield* CatchupPace;
      const towns = yield* TownOrders;
      const write = writer({ sql, store, coins, ledger, kept, gifts: towns.keep });
      const scope = yield* Effect.scope;
      const dice = random.intBetween(0, 0xffffffff);
      const pace = yield* PlayPace;
      const keptLive = yield* KeptLive;
      const differed = new Allowances([DIFFERENCES], ALLOWANCES_KEPT);
      const lanes = new Map<string, Lane>();
      // The states kept live (`KeptLive`), at most `most`: when a page last asked for each, and its copy while no lane has it. One
      // without a copy (none loaded yet, or its last job lost it) is not kept until a job loads it; one past `most` is never kept.
      const liveCopies = new Map<string, Kept>();
      let closing = false;
      const takeKept = (key: string): Copy | undefined => {
        const live = liveCopies.get(key);
        const copy = live?.copy;
        if (live !== undefined) live.copy = undefined;
        return copy;
      };
      const asked = (key: string, player: PlayerId, played: Played, at: number) => {
        const live = liveCopies.get(key);
        if (live !== undefined) live.asked = at;
        else if (keptLive !== null && liveCopies.size < keptLive.most)
          liveCopies.set(key, { player, played, asked: at, copy: undefined });
      };
      let arrivals = 0;
      const copies = new Copies<Copy>(HELD_TEXT_BYTES);
      const watch = yield* MemoryWatch;
      if (watch) watch.play = retained(lanes, liveCopies, copies);

      const nanos = () => clock.monotonicTimeNanosUnsafe();
      const slice = yield* budget(nanos, scope);
      const { inSqlite, coded } = jobTimes(nanos);

      const copyOf = (job: Job, maker: Playing | null, placing = false) =>
        Effect.gen(function* () {
          const { lane, at } = job;
          const { player, played } = lane;
          const seen = yield* inSqlite(job, store.storedAt(player, played.id));
          // Only a handover asks for a cold keep. Leave an overdue yard
          // to the normal catch-up path, even if the restart took a while.
          if (job.kind === "keep" && !Option.exists(seen, (s) => s.dueAt !== null && s.dueAt > at)) return undefined;
          const storedAt = yield* afterAway(job, seen);
          if (Option.isSome(storedAt) && lane.copy?.rev === storedAt.value.rev) {
            lane.copy.held.stored(storedAt.value.postcard);
            return lane.copy;
          }
          const found = Option.isNone(storedAt) ? Option.none() : yield* inSqlite(job, store.read(player, played.id));
          if (Option.isNone(found)) {
            if (lane.copy?.rev !== null) lane.copy = undefined;
            if (!mayMake(played, placing)) return (lane.copy = undefined);
            if (lane.copy !== undefined || maker === null) return lane.copy;
            yield* coins.open(player, at);
            const ctx = ctxOf(maker, at, yield* dice, 0, yield* givenTo(played, player, false, at));
            const text = coded(job, () => played.create(ctx));
            const held = coded(job, () => played.read(text, null));
            return (
              held &&
              (lane.copy = { rev: null, text, guest: maker.guest, born: null, at, held, unsaved: true, placed: 0 })
            );
          }
          lane.copy = undefined;
          const { rev, state: text, guest, dueAt, postcard } = found.value;
          // Every record it names, read or not: a record is parsed once and kept (`Played.read`), but a read never hangs on that.
          const bodies = yield* inSqlite(job, store.lands(played.needs(text)));
          // Keep the new state private until the last step succeeds. Other
          // jobs in this lane still wait for the whole read and settlement.
          const held = played.reading
            ? yield* inTurns(played.reading(text, postcard, bodies), "load", job)
            : coded(job, () => played.read(text, postcard, bodies));
          const rest =
            job.kind !== "keep" &&
            (held === null
              ? yield* unread(played, player, rev, text, bodies)
              : dueAt !== null && rests(held, player, guest));
          if (dueAt !== null && rest) yield* inSqlite(job, store.rest(player, played.id, rev, held !== null));
          return held && (lane.copy = storedCopy(found.value, held, at));
        });

      const runOn = (job: Job, copy: Copy, given: Given, command?: unknown) =>
        Effect.gen(function* () {
          const ctx = ctxOf({ playerId: job.lane.player, guest: copy.guest }, copy.at, 0, 0, given);
          if (!copy.held.run(ctx, () => false, command)) return;
          copy.unsaved = true;
          const wire = copy.held.prepare?.();
          if (wire) yield* inTurns(wire, "wiring", job);
          if (watch && copy.held.ticks) job.ticks = copy.held.ticks(copy.at, command);
          try {
            for (let more = true; more;) more = yield* slice(job, (time) => copy.held.run(ctx, time, command));
          } finally {
            delete job.ticks;
          }
        });

      const now = () => clock.currentTimeMillisUnsafe();
      const away = catchingUp({
        catchups,
        store,
        coins,
        worldFor,
        write,
        inSqlite,
        coded,
        nanos,
        now,
        pace: catchupPace,
      });
      const afterAway = (job: Job, seen: Option.Option<StoredAt>) =>
        Effect.flatMap(away(job, seen), (went) =>
          went && job.lane.copy?.rev !== Option.getOrUndefined(seen)?.rev
            ? inSqlite(job, store.storedAt(job.lane.player, job.lane.played.id))
            : Effect.succeed(seen),
        );
      const reading = readingOf(lanes, catchups, catchupPace, now);

      const brought = (job: Job, maker: Playing | null, placing = false) =>
        Effect.gen(function* () {
          const copy = yield* copyOf(job, maker, placing);
          if (!copy) return copy;
          const given = yield* givenTo(
            job.lane.played,
            job.lane.player,
            job.kind === "open" && job.lane.played.showsDoors,
            job.at,
          );
          job.behind = Math.max(0, job.at - copy.at);
          copy.at = Math.max(copy.at, job.at);
          yield* runOn(job, copy, given);
          return { copy, given };
        });

      const batch = (job: Job, copy: Copy, playing: Playing, sent: readonly Sent[], seed: number) =>
        Effect.gen(function* () {
          const { player, played } = job.lane;
          const { at } = copy;
          const born = copy.born ?? at;
          const given = yield* givenTo(played, player, played.showsDoors, at);
          const against = { coins: yield* coins.balance(player), room: yield* coins.room(player, at) };
          let leaf: number | null = null;
          let { coins: balance, room } = against;
          const ctx = (roll: number, mayEarn: number): Ctx => ctxOf(playing, at, roll, mayEarn, given);
          const stood = copy.stood ?? null;
          const game = copy.held.open(ctx(seed, room));
          const results: Result[] = [];
          const answers: { readonly id: string; readonly result: Result }[] = [];
          const entries: CoinEntry[] = [];
          const taken: Taken[] = [];
          const logs: Logged[] = [];
          const leaving: Keeping[] = [];
          const told = toRoom(played, player, game, ctx(0, room), watchers);
          const weigh = (id: string, did: Exclude<Attempt, { readonly refused: string }>) =>
            Effect.gen(function* () {
              if (did.leaf.length > 0 && !gameLeafSpending) return { id, refused: "leaf_closed" };
              if (!did.leaf.every((spend) => mayBuy(spend.for, playing.guest))) return { id, refused: "members_only" };
              const spends: Taken[] = [];
              for (const { amount, reason, key } of did.leaf) {
                if (!isLeaf(amount)) return yield* Effect.die(new Error(`A ${played.id} command took ${amount} Leaf`));
                const spend = { amount, reason, key: `play:${played.id}:${player}:${ofState(born, key)}` };
                if (!taken.some((t) => t.key === spend.key) && !(yield* ledger.isRecorded(spend.key)))
                  spends.push(spend);
              }
              if (spends.length > 0 && sum(spends) + sum(taken) > (leaf ??= (yield* ledger.account(player)).balance))
                return { id, refused: "not_enough_leaf" };
              const amounts = payable(did.coins, balance, room);
              if (amounts === null) return { id, refused: "not_enough_coins" };
              did.keep();
              told?.kept(id, did.echo);
              taken.push(...spends);
              for (const { amount, reason } of spends)
                logs.push({ kind: LOGGED.leafSpent, data: { leaf: amount, reason } });
              for (const [n, change] of did.coins.entries()) {
                const amount = amounts[n] ?? 0;
                const key = coinKey(played.id, player, born, change.key);
                if (amount === 0 || entries.some((e) => e.key === key) || (yield* coins.posted(key))) continue;
                const free = change.free === true;
                entries.push({ amount, reason: change.reason, game: played.id, key, free });
                balance += amount;
                room -= free ? 0 : Math.max(0, amount);
              }
              logs.push(...did.log);
              leaving.push(...(yield* kept.of(played.id, player, did.pieces)));
              return { id, notes: did.notes };
            });
          const buffers = played.id === "works" && sent.length > 0 ? process.memoryUsage().arrayBuffers : null;
          for (const { id, command, action } of sent) {
            job.action = action;
            const before = yield* store.answered(player, played.id, id);
            if (Option.isSome(before)) {
              results.push({ id, ...readKept(before.value) });
              continue;
            }
            yield* runOn(job, copy, given, command);
            const attempt = game.attempt(
              command,
              yield* kept.meet(played.id, game.meets(command), ctx(yield* dice, room)),
              balance,
            );
            const result = "refused" in attempt ? { id, refused: attempt.refused } : yield* weigh(id, attempt);
            results.push(result);
            answers.push({ id, result });
          }
          const text = game.pack ? yield* inTurns(game.pack(), "save", job) : coded(job, () => game.text());
          const began = nanos();
          const leftAs = left(played, copy.held, game, text, copy, given, player, playing.guest, at);
          writerWatch.spent("settle", nanos() - began);
          const { standing } = leftAs;
          const refused = answers.filter((a) => "refused" in a.result).length;
          const keptAnswers = answers.map(({ id, result }) => ({ id, kept: keptOf(result) }));
          const done = {
            answers: keptAnswers,
            refused,
            against: { ...against, leaf },
            taken,
            entries,
            logs,
            pieces: leaving,
          };
          const { rev, purse } = yield* inSqlite(
            job,
            write({
              player,
              played,
              rev: copy.rev,
              made: copy.text,
              stood,
              guest: playing.guest,
              at,
              left: leftAs,
              done,
            }),
          );
          Object.assign(copy, { rev, text, guest: playing.guest, born, unsaved: false, stood: standing ?? stood });
          yield* offerAsks(playing, played, game);
          yield* playOutcome(played.id, "taken", answers.length - refused);
          yield* playOutcome(played.id, "refused", refused);
          let answered: unknown;
          const view = () => (answered ??= game.answer(ctx(0, room)));
          told?.tell(rev, view);
          if (buffers !== null) yield* worksBufferGrowth(buffers);
          return { now: at, rev, results, view, purse, on: onOf(copy) };
        });

      const settle = (job: Job) =>
        Effect.suspend(() => {
          const { jobs, copy, player } = job.lane;
          return jobs.length > 1 || !copy || (!copy.unsaved && copy.held.unposted() === null)
            ? Effect.void
            : Effect.asVoid(batch(job, copy, { playerId: player, guest: copy.guest }, [], 0));
        });

      // A lane's jobs run one at a time, in the order they came; the lane is seen empty and let go in one step, so a job that comes meanwhile is in its line or finds none.
      const drain = (lane: Lane) =>
        Effect.gen(function* () {
          for (let job = lane.jobs[0]; job !== undefined; job = lane.jobs[0]) {
            // A second job (for example a trade's other yard) belongs to this caller,
            // even when an earlier request started the drain.
            yield* job.request ? Effect.provideService(job.run, RequestPlay, job.request) : job.run;
            lane.jobs.shift();
            if (lane.jobs.length > 0) yield* Effect.yieldNow;
          }
          lanes.delete(lane.key);
          const live = liveCopies.get(lane.key);
          if (lane.copy === undefined || lane.copy.rev === null) return;
          // A state kept live keeps its copy, run on and unwritten, out of the cache that pushes copies out.
          if (live !== undefined) live.copy = lane.copy;
          else copies.put(lane.key, lane.copy);
        }).pipe(Effect.onExit(() => Effect.sync(() => lane.jobs.forEach((job) => job.stop()))));

      const line = <A>(kind: Kind, player: PlayerId, played: Played, work: Work<A>, shared?: Shared<A>) =>
        Effect.gen(function* () {
          const request = kind === "tend" || kind === "keep" ? null : yield* RequestPlay;
          const key = keyOf(player, played);
          const idle = lanes.get(key);
          const lane = idle ?? {
            key,
            player,
            played,
            jobs: [],
            copy: takeKept(key) ?? copies.take(key),
            wanted: -Infinity,
            catching: undefined,
          };
          const done = Deferred.makeUnsafe<A>();
          shared?.answers.set(shared.key, done);
          const unshare = () => void shared?.answers.delete(shared.key);
          const again = <B>(effect: Effect.Effect<B, Lost>) =>
            effect.pipe(
              Effect.onError(() => Effect.sync(() => void (lane.copy = undefined))),
              Effect.retry({ times: TRIES - 1 }),
              Effect.orDie,
              Effect.exit,
            );
          const job: Job = {
            ...(kind === "open" && { opened: Effect.asVoid(Effect.exit(Deferred.await(done))) }),
            request,
            kind,
            lane,
            seq: ++arrivals,
            at: clock.currentTimeMillisUnsafe(),
            arrived: nanos(),
            waited: 0n,
            simulated: 0n,
            behind: 0,
            coded: 0n,
            sqlite: 0n,
            gone: false,
            run: Effect.suspend(() => {
              const started = nanos();
              job.waited += started - job.arrived;
              request?.end("lane", started);
              request?.begin("play", started);
              // A keep is never settled: keeping a state live never writes it (the sweep does, `TEND_AFTER`).
              const settled = Effect.flatMap(work(job), (then) =>
                Effect.andThen(
                  kind === "keep" ? Effect.void : settle(job),
                  typeof then === "function" ? Effect.sync(then) : then,
                ),
              );
              const doing =
                job.gone && kind !== "keep"
                  ? Effect.asVoid(again(settle(job)))
                  : Effect.map(again(settled), (exit) => void Deferred.doneUnsafe(done, exit));
              return Effect.ensuring(doing, Effect.andThen(Effect.sync(unshare), measured(job, nanos, meter)));
            }),
            stop: () => {
              unshare();
              Deferred.doneUnsafe(done, Exit.interrupt());
            },
          };
          request?.begin("lane", job.arrived);
          lane.jobs.push(job);
          if (kind !== "tend" && kind !== "keep" && played.tends) asked(key, player, played, job.at);
          if (idle === undefined) {
            lanes.set(key, lane);
            yield* Effect.forkIn(drain(lane), scope);
          }
          return Deferred.await(done).pipe(Effect.onError(() => Effect.sync(() => void (job.gone = kind !== "batch"))));
        });

      const ask = <A>(kind: Kind, player: PlayerId, played: Played, work: Work<A>, shared?: Shared<A>) =>
        Effect.uninterruptibleMask((restore) => Effect.flatMap(line(kind, player, played, work, shared), restore));
      const sending = new Map<string, Deferred.Deferred<Batch>>();

      // A state held here (kept live, or left by its last job) runs on here; only one Leaf no longer holds is caught up on the workers.
      const tending: Work<void> = (job) =>
        Effect.flatMap(job.lane.copy === undefined ? away(job) : Effect.succeed(false), (done) =>
          done
            ? Effect.void
            : Effect.asVoid(
                Effect.andThen(
                  slice(job, () => false),
                  brought(job, null),
                ),
              ),
        ).pipe(Effect.as(() => {}));

      // A keep runs a copy held here on to now, unwritten. It reads no stored state, asks no worker, and is never settled (`line`).
      const keeping: Work<void> = (job) =>
        Effect.gen(function* () {
          const copy = job.lane.copy;
          if (copy === undefined) return () => {};
          const given = yield* givenTo(job.lane.played, job.lane.player, false, job.at);
          job.behind = Math.max(0, job.at - copy.at);
          copy.at = Math.max(copy.at, job.at);
          yield* runOn(job, copy, given);
          return () => {};
        });

      const handOver = Effect.gen(function* () {
        if (!keptLive) return;
        closing = true;
        const at = now();
        const watched = [...liveCopies.values()]
          .filter((live) => live.played === GAMES.works)
          .map(({ player: playerId, asked: last }) => {
            const room = GAMES.works.room(playerId);
            return { playerId, askedAt: room && watchers.heard(room) ? at : last };
          })
          .filter(({ askedAt }) => at - askedAt <= keptLive.watchedMs)
          .toSorted((a, b) => b.askedAt - a.askedAt)
          .slice(0, RESUME_MOST);
        yield* store.handOver(watched);
        // Write only completed keeps, one ordinary revision-checked settlement
        // at a time. A keep in progress can finish. Never queue behind a
        // player or a worker, or run another tick just for the handover.
        for (const { playerId } of watched) {
          const key = keyOf(playerId, GAMES.works);
          const lane = lanes.get(key);
          if (lane ? lane.jobs.some((j) => j.kind !== "keep") : !liveCopies.get(key)?.copy?.unsaved) continue;
          yield* ask("tend", playerId, GAMES.works, () => Effect.succeed(() => {}));
        }
      });

      const resume = Effect.gen(function* () {
        if (!keptLive) return;
        const watched = yield* store.resume;
        for (const { playerId, askedAt } of watched.toSorted((a, b) => b.askedAt - a.askedAt)) {
          if (closing || liveCopies.size >= keptLive.most) break;
          const key = keyOf(playerId, GAMES.works);
          if (now() - askedAt > keptLive.watchedMs || liveCopies.has(key) || lanes.has(key)) continue;
          // A page arriving mid-read joins the same lane and checks the revision
          // again. Keep its newer timestamp. A skipped read takes no live slot.
          yield* ask("keep", playerId, GAMES.works, (job) =>
            Effect.map(brought(job, null), (got) => () => {
              if (got && !liveCopies.has(key)) asked(key, playerId, GAMES.works, askedAt);
            }),
          );
        }
      });

      // Every `everyMs`: a state no page asked for in `watchedMs`, with nobody in its room, is let go to the cache (and the sweep);
      // then each kept state with a copy and nothing in its lane is run on to now, one after another, those not reached last time
      // first, then the nearest asked, until `msASecond` is spent. A keep that fails is the next tend's to log.
      if (keptLive !== null)
        yield* Effect.forkIn(
          Effect.gen(function* () {
            let unreached = new Set<string>();
            for (;;) {
              yield* Effect.sleep(keptLive.everyMs);
              if (closing) return;
              const at = clock.currentTimeMillisUnsafe();
              for (const [key, live] of liveCopies) {
                const room = live.played.room(live.player);
                if (at - live.asked <= keptLive.watchedMs || (room !== null && watchers.heard(room))) continue;
                liveCopies.delete(key);
                if (live.copy !== undefined) copies.put(key, live.copy);
              }
              const nearest = [...liveCopies]
                .filter(([key]) => !unreached.has(key))
                .toSorted(([, a], [, b]) => b.asked - a.asked);
              const order = [...[...unreached].filter((key) => liveCopies.has(key)), ...nearest.map(([key]) => key)];
              const began = nanos();
              unreached = new Set();
              for (const [n, key] of order.entries()) {
                if (closing) return;
                if (Number(nanos() - began) / 1e6 >= keptLive.msASecond) {
                  unreached = new Set(order.slice(n));
                  break;
                }
                const live = liveCopies.get(key);
                if (live?.copy === undefined || lanes.has(key)) continue;
                yield* Effect.exit(Effect.flatten(line("keep", live.player, live.played, keeping)));
              }
            }
          }),
          scope,
        );

      // Whether a state is one the workers would catch up before a job could change it.
      const awayDue = (job: Job) =>
        catchups === null || !onWorkers(job.lane.played)
          ? Effect.succeed(false)
          : Effect.map(inSqlite(job, store.storedAt(job.lane.player, job.lane.played.id)), (seen) =>
              dueAway(job, seen),
            );

      // Both states brought to now, each in its own lane (both held), changed by the game, and written as one.
      const paired = <D, M, A, E>(
        jobs: Readonly<Record<Side, Job>>,
        playing: Readonly<Record<Side, Playing>>,
        change: (a: Held, b: Held, deal: D) => { readonly made: M } | PairRefused,
        deal: D,
        also: (made: M, at: number) => Effect.Effect<A, E>,
      ) =>
        Effect.gen(function* () {
          type Answer = Between<M, A, E>;
          for (const side of SIDES)
            if (yield* awayDue(jobs[side])) return (): Answer => ({ status: "catching_up", by: side });
          const a = yield* brought(jobs.a, null);
          if (!a) return (): Answer => ({ status: a === undefined ? "missing" : "unreadable", by: "a" });
          const b = yield* brought(jobs.b, null);
          if (!b) return (): Answer => ({ status: b === undefined ? "missing" : "unreadable", by: "b" });
          const got = { a, b };
          const at = Math.max(a.copy.at, b.copy.at);
          for (const side of SIDES) {
            got[side].copy.at = at;
            yield* runOn(jobs[side], got[side].copy, got[side].given);
          }
          const opened = {
            a: a.copy.held.open(ctxOf(playing.a, at, 0, 0, a.given)),
            b: b.copy.held.open(ctxOf(playing.b, at, 0, 0, b.given)),
          };
          const done = coded(jobs.b, () => change(a.copy.held, b.copy.held, deal));
          if ("refused" in done) return (): Answer => ({ status: "refused", refused: done.refused, by: done.by });
          // The copies hold the change from here: unwritten, both are let go, so whatever runs next reads what is stored.
          const letGo = Effect.sync(() => {
            jobs.a.lane.copy = undefined;
            jobs.b.lane.copy = undefined;
          });
          const leftOf = (side: Side) => {
            const { copy, given } = got[side];
            const { playerId, guest } = playing[side];
            const text = coded(jobs[side], () => opened[side].text());
            const { played } = jobs[side].lane;
            return { text, left: left(played, copy.held, opened[side], text, copy, given, playerId, guest, at) };
          };
          const after = { a: leftOf("a"), b: leftOf("b") };
          const writing = (side: Side) => {
            const { copy } = got[side];
            const { playerId: player, guest } = playing[side];
            const { played } = jobs[side].lane;
            const stood = copy.stood ?? null;
            return write({
              player,
              played,
              rev: copy.rev,
              made: copy.text,
              stood,
              guest,
              at,
              left: after[side].left,
              done: NOTHING_DONE,
            });
          };
          const written = yield* inSqlite(
            jobs.b,
            sql
              .withTransaction(
                Effect.gen(function* () {
                  const revs = { a: (yield* writing("a")).rev, b: (yield* writing("b")).rev };
                  const extra = yield* Effect.mapError(also(done.made, at), (why) => ({
                    _tag: "Stopped" as const,
                    why,
                  }));
                  return { revs, extra };
                }),
              )
              .pipe(
                Effect.catchTag("SqlError", Effect.die),
                Effect.onError(() => letGo),
                Effect.map((wrote) => ({ wrote })),
                Effect.catchTag("Stopped", ({ why }) => Effect.succeed({ stopped: why })),
              ),
          );
          if ("stopped" in written) return (): Answer => ({ status: "stopped", why: written.stopped });
          const { revs, extra } = written.wrote;
          for (const side of SIDES) {
            const { copy } = got[side];
            const { text, left: leftAs } = after[side];
            Object.assign(copy, {
              rev: revs[side],
              text,
              guest: playing[side].guest,
              born: copy.born ?? at,
              unsaved: false,
              stood: leftAs.standing ?? copy.stood,
            });
          }
          return (): Answer => ({ status: "done", made: done.made, also: extra });
        });

      const opening = (playing: Playing, played: Played, differs?: number) =>
        ask("open", playing.playerId, played, (job) =>
          Effect.gen(function* () {
            const got = yield* brought(job, playing);
            if (!got) return (): Opening => ({ status: got === undefined ? "homeless" : "unreadable" });
            const room = yield* coins.room(playing.playerId, job.at);
            const ctx = (seed: number): Ctx => ctxOf(playing, job.at, seed, room, got.given);
            const seed = yield* dice;
            const purse = yield* coins.balances(playing.playerId);
            return Effect.gen(function* () {
              const game = got.copy.held.open(ctx(seed));
              const view = game.show ? yield* inTurns(game.show(ctx(0), false), "view", job) : game.view(ctx(0));
              return {
                status: "open",
                rev: got.copy.rev ?? 0,
                now: job.at,
                view,
                purse,
                on: onOf(got.copy),
              } satisfies Opening;
            });
          }),
        ).pipe(
          Effect.ensuring(
            Effect.suspend(() =>
              differs === undefined ||
              !differed.take(keyOf(playing.playerId, played), clock.currentTimeMillisUnsafe(), [1])
                ? Effect.void
                : Effect.logWarning(`A page's copy of the ${played.id} state was not Leaf's`).pipe(
                    Effect.annotateLogs({ player: playing.playerId, game: played.id, tick: differs }),
                  ),
            ),
          ),
        );
      return Play.of({
        handOver,
        resume,
        // A page asks for its own yard and its neighbours together. Give
        // its open first use of the codec, but never queue the map behind
        // a long catch-up or make one player's pictures wait on another.
        beforePictures: (player) => {
          const pending = lanes.get(keyOf(player, GAMES.works))?.jobs.find((j) => j.opened && !j.gone);
          return pending?.opened ? Effect.asVoid(Effect.timeoutOption(pending.opened, 250)) : Effect.void;
        },
        open: opening,
        read: (playing, played, differs) => reading(keyOf(playing.playerId, played), opening(playing, played, differs)),
        send: (playing, played, commands, on) =>
          Effect.gen(function* () {
            const sent = sentOf(played, commands);
            if (typeof sent === "string") {
              yield* playOutcome(played.id, "invalid", commands.length);
              return { status: "invalid", why: sent } satisfies Batch;
            }
            let fresh = 0;
            for (const { id } of sent)
              if (Option.isNone(yield* store.answered(playing.playerId, played.id, id))) fresh++;
            if (!pace.take(playing.playerId, yield* Clock.currentTimeMillis, [1, fresh])) {
              yield* playOutcome(played.id, "slow", sent.length);
              return { status: "slow" } satisfies Batch;
            }
            const same = JSON.stringify([keyOf(playing.playerId, played), sent.map((one) => one.id)]);
            const inLine = sent.length > 0 ? sending.get(same) : undefined;
            if (inLine !== undefined) return yield* during("sameBatch", Deferred.await(inLine));
            const failing = playOutcome(played.id, "failed", sent.length);
            const answered = yield* ask(
              "batch",
              playing.playerId,
              played,
              (job) =>
                Effect.gen(function* () {
                  job.action = sent[0]?.action ?? "empty";
                  const got = yield* brought(job, playing);
                  if (!got) return (): Batch => ({ status: got === undefined ? "homeless" : "unreadable" });
                  // A batch the page played on another land than the state now stands on (its home moved since): none of it is done.
                  if (on !== undefined && on !== onOf(got.copy)) return (): Batch => ({ status: "moved" });
                  const done = yield* batch(job, got.copy, playing, sent, yield* dice);
                  return (): Batch => ({ status: "done", ...done, view: done.view() });
                }),
              sent.length > 0 ? { answers: sending, key: same } : undefined,
            ).pipe(Effect.onError((cause) => (Cause.hasInterruptsOnly(cause) ? Effect.void : failing)));
            if (answered.status === "unreadable") yield* failing;
            return answered;
          }),
        visit: (player, played, caller, tells = false) =>
          Effect.gen(function* () {
            if (!pace.take(caller.playerId, yield* Clock.currentTimeMillis, [1, 0])) {
              return { status: "slow" } satisfies Visiting;
            }
            const visiting = ask("visit", player, played, (job) =>
              Effect.gen(function* () {
                const got = yield* brought(job, null);
                if (!got) return (): Visiting => ({ status: got === null ? "unreadable" : "nothing" });
                const ctx = (seed: number): Ctx => ctxOf(caller, job.at, seed, 0, got.given);
                const seed = yield* dice;
                const purse = yield* coins.balances(caller.playerId);
                return Effect.gen(function* () {
                  const { visit, show } = got.copy.held.open(ctx(seed));
                  if (visit === null) return { status: "nothing" } satisfies Visiting;
                  return {
                    status: "open",
                    rev: got.copy.rev ?? 0,
                    now: job.at,
                    view: show ? yield* inTurns(show(ctx(0), true), "view", job) : visit(ctx(0)),
                    purse,
                    on: onOf(got.copy),
                  } satisfies Visiting;
                });
              }),
            );
            return yield* tells ? reading(keyOf(player, played), visiting) : visiting;
          }),
        inLane: (playing, played, effect) =>
          ask("batch", playing.playerId, played, () => Effect.map(effect, (a) => () => a)),
        place: (playing, played, to, hold) =>
          ask("batch", playing.playerId, played, (job) =>
            Effect.gen(function* () {
              const got = yield* brought(job, playing, true);
              if (!got) return (): Placed => ({ status: "unreadable" });
              const { copy, given } = got;
              // A state this placing made, refused, is let go of unwritten: nobody has one but where a home is taken.
              const refused = (code: string, why: string) => {
                if (copy.rev === null) job.lane.copy = undefined;
                return (): Placed => ({ status: "refused", code, why });
              };
              const { playerId: player, guest } = playing;
              const ctx = ctxOf(playing, copy.at, 0, 0, given);
              const standing = coded(job, () => copy.held.open(ctx).text());
              const bodies = yield* inSqlite(job, store.lands(played.needs(standing)));
              const placing = yield* to(standing, bodies);
              if ("refused" in placing) return refused(placing.refused, placing.why);
              const { record } = placing;
              const lands = record === undefined ? bodies : new Map([...bodies, [record.id, record.body]]);
              const held = coded(job, () => played.read(placing.text, null, lands));
              if (held === null) return refused("not_placed", "It does not read there");
              // The Coins the rules moved, weighed and keyed as a batch's are: the write checks the purse has not moved since.
              const born = copy.born ?? copy.at;
              const changes = placing.coins ?? [];
              const against =
                changes.length === 0
                  ? NOTHING_DONE.against
                  : {
                      coins: yield* inSqlite(job, coins.balance(player)),
                      room: yield* inSqlite(job, coins.room(player, copy.at)),
                      leaf: null,
                    };
              const amounts = payable(changes, against.coins, against.room);
              if (amounts === null) return refused("not_enough_coins", "Not enough Coins");
              const entries: CoinEntry[] = [];
              for (const [n, change] of changes.entries()) {
                const amount = amounts[n] ?? 0;
                const key = coinKey(played.id, player, born, change.key);
                if (amount === 0 || (yield* inSqlite(job, coins.posted(key)))) continue;
                entries.push({ amount, reason: change.reason, game: played.id, key, free: change.free === true });
              }
              const game = held.open(ctx);
              const text = coded(job, () => game.text());
              const leftAs = left(played, held, game, text, copy, given, player, guest, copy.at);
              const counted = placing.stays === true ? 0 : 1;
              // Inside the write's transaction, after its rev is checked: the site held, the land kept, one more placing counted.
              const also = Effect.gen(function* () {
                yield* hold;
                if (record !== undefined) yield* store.keepLand(record.id, record.body, copy.at);
                if (counted > 0)
                  yield* sql`UPDATE play_state SET placed = placed + 1 WHERE player_id = ${player} AND game = ${played.id}`.pipe(
                    Effect.orDie,
                  );
              });
              const writing = { player, played, rev: copy.rev, made: copy.text, stood: copy.stood ?? null, guest };
              const written = yield* inSqlite(
                job,
                write({ ...writing, at: copy.at, left: leftAs, done: { ...NOTHING_DONE, against, entries } }, also),
              ).pipe(Effect.catchTag("Unheld", (unheld) => Effect.succeed(unheld)));
              if (written instanceof Unheld) return refused(written.code, written.why);
              // A yard made by this claim is born as it was written; its placings count this one.
              Object.assign(copy, {
                rev: written.rev,
                text,
                held,
                guest,
                born,
                placed: copy.placed + counted,
                unsaved: false,
                stood: leftAs.standing ?? copy.stood,
              });
              yield* offerAsks(playing, played, game);
              return (): Placed => ({ status: "placed", rev: written.rev });
            }),
          ),
        between: <D, M, A, E>(
          a: Playing,
          b: Playing,
          played: Played<D, M>,
          deal: D,
          also: (made: M, at: number) => Effect.Effect<A, E>,
        ): Effect.Effect<Between<M, A, E>> => {
          const change = played.between;
          if (change === null) return Effect.die(new Error(`${played.id} changes no two states at once`));
          if (a.playerId === b.playerId) return Effect.die(new Error("A change to two states named one player twice"));
          // The lower player id's lane first, always: two changes that share both lanes never each hold one.
          const first: Side = a.playerId < b.playerId ? "a" : "b";
          const playing = { a, b };
          return ask("batch", playing[first].playerId, played, (outer) =>
            Effect.map(
              ask("batch", playing[first === "a" ? "b" : "a"].playerId, played, (inner) =>
                paired(first === "a" ? { a: outer, b: inner } : { a: inner, b: outer }, playing, change, deal, also),
              ),
              (answer) => () => answer,
            ),
          );
        },
        tend: (games) =>
          Effect.gen(function* () {
            const began = yield* Clock.currentTimeMillis;
            const ends: Effect.Effect<void>[] = [];
            for (const played of games) {
              if (!played.tends && !played.posts) continue;
              for (const player of yield* store.due(played.id, began)) {
                if (lanes.get(keyOf(player, played))?.jobs.some((job) => job.kind === "tend")) continue;
                const tended = yield* line("tend", player, played, tending);
                ends.push(Effect.catchDefect(tended, (defect) => failed(player, played.id, defect)));
              }
            }
            const ended = Effect.gen(function* () {
              yield* Effect.all(ends, { discard: true });
              const took = (yield* Clock.currentTimeMillis) - began;
              if (ends.length > 0)
                yield* Effect.annotateLogs(Effect.logInfo("tended"), { states: ends.length, took_ms: took });
            });
            return Fiber.join(yield* Effect.forkIn(ended, scope));
          }),
      });
    }),
  );
}
