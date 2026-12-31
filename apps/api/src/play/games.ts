import {
  type Ask,
  campRoom,
  type CoinChange,
  type Ctx,
  type Done,
  fromMacro,
  type Game,
  type GameId,
  isRefused,
  type Kept,
  type LeafSpend,
  type Logged,
  type Meeting,
  newerThan,
  type PairRefused,
  type PlayerId,
  type Refused,
  type Running,
  type Standing,
  type ToClient,
  visitRoom,
} from "@sequoia-leaf/core";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts" with { type: "macro" };
import { CRITTERS, CRITTERS_VERSION } from "@sequoia-leaf/critters";
import type { Yard } from "@sequoia-leaf/factory";
import { stillAt, TICK_MS } from "@sequoia-leaf/factory/clock.ts";
import { decodeSteps, encodeSteps } from "@sequoia-leaf/factory/codec.ts";
import { applyWithPurse, clockOf, FACTORY, LEAD, viewSteps } from "@sequoia-leaf/factory/game.ts";
import { landSteps } from "@sequoia-leaf/factory/landrecord.ts";
import { keptLater } from "@sequoia-leaf/factory/later.ts";
import { type Steps, together } from "@sequoia-leaf/factory/steps.ts";
import { wireSteps } from "@sequoia-leaf/factory/wire.ts";
import { PULLS, PULLS_VERSION, readStaffCommand } from "@sequoia-leaf/pulls";
import { RAID, TABLE_VERSION } from "@sequoia-leaf/raid/game.ts";
import { TOWN, TOWN_VERSION } from "@sequoia-leaf/town";
import { Effect } from "effect";

import { type Estate, estateOf } from "../world/estate.ts";
import { yardEncoder } from "./copy.ts";

export type Attempt =
  | { readonly refused: string }
  | {
      readonly notes: readonly unknown[];
      readonly coins: readonly CoinChange[];
      readonly leaf: readonly LeafSpend[];
      readonly log: readonly Logged[];
      readonly pieces: readonly Kept[];
      readonly keep: () => void;
      readonly echo: () => unknown;
    };

export interface Opened {
  readonly pack?: () => Steps<string>;
  readonly show?: (at: Ctx, visit: boolean) => Steps<unknown>;
  readonly meets: (command: unknown) => Meeting | null;
  readonly attempt: (command: unknown, ctx: Ctx, balance: number) => Attempt;
  readonly text: () => string;
  readonly view: (ctx: Ctx) => unknown;
  readonly answer: (ctx: Ctx) => unknown;
  readonly visit: ((ctx: Ctx) => unknown) | null;
  readonly standing: () => Standing | null;
  readonly awards: (held: readonly string[]) => readonly string[];
  /** Work the state asks Leaf to do off the thread that serves (`Game.asks`): a Works design to measure. */
  readonly asks: () => readonly Ask[];
}

interface Preview {
  readonly now: number;
  readonly view: Steps<unknown>;
}

export interface Held {
  readonly preview?: (now: number, world: Ctx["world"]) => Preview | undefined;
  readonly prepare?: () => Steps<void> | null;
  readonly ticks?: (now: number, raw?: unknown) => () => { asked: number; done: number };
  readonly run: (ctx: Ctx, more: () => boolean, command?: unknown) => boolean;
  readonly open: (ctx: Ctx) => Opened;
  readonly estate?: () => Estate;
  readonly unposted: () => string | null;
  readonly post: (written: boolean) => string | null;
  readonly stored: (postcard: string | null) => void;
  readonly standing: () => Standing | null;
  readonly running: (now: number) => Running | null;
}

/**
 * A game as Leaf's play service holds it. A game that changes two players' states as one (`Game.between`) takes a
 * `Deal` and makes a `Made`: `between` runs it on two states held here, already run on to now, and on success both
 * hold their new states. Null for a game with no such change.
 */
export interface Played<Deal = never, Made = unknown> {
  readonly id: GameId;
  // The version of its rules Leaf runs (core's `rulesVersion`), made as Leaf started: every answer says it, for the page to check its own.
  readonly rules: string;
  readonly create: (ctx: Ctx) => string;
  readonly action: (command: unknown) => string | null;
  readonly chore: (command: unknown) => boolean;
  // The records stored text names: the bodies of all of them are given to `read` and `still`, whatever is kept read, so
  // that whether a read succeeds never hangs on what was read before it.
  readonly needs: (text: string) => readonly string[];
  // Stored text as held, read with the records it names: each read once from its body and kept, a record never changing.
  // A worker reads a cold home's records for just one slice. Only the serving thread keeps them for later.
  readonly read: (text: string, postcard: string | null, bodies?: Bodies, use?: "once") => Held | null;
  readonly reading?: (text: string, postcard: string | null, bodies?: Bodies) => Steps<Held | null>;
  // What anybody is shown of stored text as it was kept, at its own moment and run on to none (`Game.still`); null where it does not read.
  readonly still: (text: string, bodies?: Bodies) => Steps<{ readonly view: unknown } | null>;
  // Whether stored text is a newer Leaf's (`NEWER`), which `read` refuses: it is left exactly as it is.
  readonly newer: (text: string) => boolean;
  readonly tends: boolean;
  readonly posts: boolean;
  readonly showsDoors: boolean;
  readonly echoes: boolean;
  readonly room: (player: PlayerId) => string | null;
  // Whether a player's state is made only where their home is taken, while the world is open (a Works yard, `Play.place`):
  // until then they have none, and no other job makes one.
  readonly homed: boolean;
  readonly between: ((a: Held, b: Held, deal: Deal) => { readonly made: Made } | PairRefused) | null;
  // Stored text with what Leaf's worker made of work it asked (`Game.answered`) put on it, as text; null where it does not read.
  readonly answered: (text: string, bodies: Bodies, key: string, result: string) => string | null;
}

const doneOf = <S, N>(done: Done<S, N>) => ({
  notes: done.notes,
  coins: done.coins ?? [],
  leaf: done.leaf ?? [],
  log: done.log ?? [],
  pieces: done.keep ?? [],
});

export class StaffCommand {
  readonly id: string;
  readonly command: unknown;
  constructor(id: string, command: unknown) {
    this.id = id;
    this.command = command;
  }
}

const readerOf =
  <C>(command: (raw: unknown) => C | null, staff: (raw: unknown) => C | null) =>
  (raw: unknown): C | null =>
    raw instanceof StaffCommand ? staff(raw.command) : command(raw);

function meetsOf<State, Command>(
  game: Pick<Game<State, Command, unknown, unknown>, "meets">,
  state: State,
  command: Command | null,
): Meeting | null {
  return command === null ? null : (game.meets?.(state, command) ?? null);
}

const NEWER: Readonly<Record<GameId, (text: string) => boolean>> = {
  raid: (text) => newerThan(text, TABLE_VERSION),
  works: (text) => keptLater(text),
  town: (text) => newerThan(text, TOWN_VERSION),
  pulls: (text) => newerThan(text, PULLS_VERSION),
  critters: (text) => newerThan(text, CRITTERS_VERSION),
};

/** Records' bodies by id (the Works' land records, `works_lands`), as stored. */
export type Bodies = ReadonlyMap<string, string>;
const NO_BODIES: Bodies = new Map();
/** Records read and kept a game, at most: a Works land record is a site's land, a few hundred kilobytes read. */
const RECORDS_KEPT = 64;

interface Stages<State, Rec> {
  readonly record: (body: string, id: string) => Steps<Rec | null>;
  readonly decode: (text: string, records: ReadonlyMap<string, Rec>) => Steps<State | null>;
  readonly prepare: (state: State) => Steps<void> | null;
  readonly pack: (state: State) => Steps<string>;
  readonly show: (state: State, at: number | undefined, names: boolean) => Steps<unknown>;
}

export interface PlayedWith<State, Command, Rec = never> {
  readonly stages?: Stages<State, Rec>;
  readonly preview?: (state: State, now: number, world: Ctx["world"]) => Preview | undefined;
  readonly estate?: (state: State) => Estate;
  readonly ticks?: (state: State, now: number, command: Command | null) => () => { asked: number; done: number };
  readonly room?: (player: PlayerId) => string | null;
  readonly showsDoors?: boolean;
  readonly staff?: (raw: unknown) => Command | null;
  // For a game that checks its entire price before it mutates. A refusal must leave the state alone.
  readonly inPlace?: (state: State, command: Command, ctx: Ctx, balance: number) => Done<State, unknown> | Refused;
  readonly homed?: boolean;
}

// A late ledger refusal here is a game defect. Fail the batch so the lane discards its
// uncommitted state and the next job reads the last save.
function unpaid(): never {
  throw new Error("An in-place command spent more than it checked");
}

const choreOf = <Command>(game: { readonly chore?: (command: Command) => boolean }, command: Command | null): boolean =>
  command !== null && game.chore?.(command) === true;

export function played<State, Command, View, Note, Short, Rec, Deal = never, Made = never>(
  game: Game<State, Command, View, Note, Short, Rec, Deal, Made>,
  {
    room = () => null,
    showsDoors = false,
    staff = () => null,
    inPlace,
    homed = false,
    estate,
    ticks,
    preview,
    stages,
  }: PlayedWith<State, Command, Rec> = {},
): Played<Deal, Made> {
  const commandOf = readerOf((raw) => game.command(raw), staff);
  const needs = (text: string): readonly string[] => game.needs?.(text) ?? [];
  // Records read, the latest used last: one past `RECORDS_KEPT` lets go of the one used least lately.
  const keptRecords = new Map<string, Rec>();
  function* stateOf(text: string, bodies: Bodies, records = keptRecords): Steps<State | null> {
    const out = new Map<string, Rec>();
    for (const id of needs(text)) {
      const body = bodies.get(id);
      const rec =
        records.get(id) ??
        (body === undefined ? null : stages ? yield* stages.record(body, id) : game.record?.(id, body));
      if (rec === null || rec === undefined) return null;
      records.delete(id);
      records.set(id, rec);
      out.set(id, rec);
      if (records.size > RECORDS_KEPT) {
        const oldest = records.keys().next();
        if (!oldest.done) records.delete(oldest.value);
      }
      yield;
    }
    return stages ? yield* stages.decode(text, out) : game.decode(text, out);
  }
  // The state each held copy holds, for a change to two of them at once (`between`).
  const states = new WeakMap<Held, { readonly now: () => State; readonly set: (next: State) => void }>();
  const held = (decoded: State, stored: string | null): Held => {
    let state = decoded;
    let undo: ((then: State) => State) | null = null;
    let kept = stored;
    const current = (): State => {
      if (undo !== null) {
        state = undo(state);
        undo = null;
      }
      return state;
    };
    const unposted = (): string | null => {
      const postcard = game.postcard ? JSON.stringify(game.postcard(current())) : null;
      return postcard === kept ? null : postcard;
    };
    const opened: Opened = {
      ...(stages && {
        pack: () => stages.pack(current()),
        show: (at: Ctx, visit: boolean) => stages.show(current(), at.now, !visit),
      }),
      meets: (raw) => meetsOf(game, current(), commandOf(raw)),
      attempt: (raw, at, balance) => {
        const command = commandOf(raw);
        if (command === null) return { refused: "invalid_command" };
        const now = current();
        const before = inPlace ? null : game.encode(now);
        const answer = inPlace ? inPlace(now, command, at, balance) : game.apply(now, command, at);
        if (isRefused(answer)) {
          return { refused: answer.refused };
        }
        undo = before === null ? unpaid : (then) => game.decode(before) ?? then;
        return {
          ...doneOf(answer),
          keep: () => {
            state = answer.state;
            undo = null;
          },
          echo: () => game.echo?.(answer.state, command),
        };
      },
      text: () => game.encode(current()),
      view: (at) => game.view(current(), at),
      answer: (at) => (game.answer ? game.answer(current(), at) : game.view(current(), at)),
      visit: game.visit ? (at) => game.visit?.(current(), at) : null,
      standing: () => game.standing?.(current()) ?? null,
      awards: (owned) => game.awards?.(current(), owned) ?? [],
      asks: () => game.asks?.(current()) ?? [],
    };
    const holding: Held = {
      ...(preview && { preview: (now, world) => preview(current(), now, world) }),
      ...(stages && { prepare: () => stages.prepare(current()) }),
      ...(estate && { estate: () => estate(current()) }),
      ...(ticks ? { ticks: (now: number, raw?: unknown) => ticks(state, now, commandOf(raw)) } : {}),
      run: (ctx, more, raw) => game.tend?.(current(), ctx, more, commandOf(raw) ?? undefined) ?? false,
      open: (ctx) => {
        state = game.advance(current(), ctx);
        return opened;
      },
      unposted,
      post: (written) => {
        const postcard = written && game.postcard ? JSON.stringify(game.postcard(current())) : unposted();
        kept = postcard ?? kept;
        return postcard;
      },
      stored: (postcard) => {
        kept = postcard;
      },
      standing: opened.standing,
      running: (now) => game.running?.(current(), now) ?? null,
    };
    states.set(holding, {
      now: current,
      set: (next) => {
        state = next;
        undo = null;
      },
    });
    return holding;
  };
  function* reading(
    text: string,
    postcard: string | null,
    bodies: Bodies = NO_BODIES,
    use?: "once",
  ): Steps<Held | null> {
    const state = yield* stateOf(text, bodies, use === "once" ? new Map() : keptRecords);
    return state === null ? null : held(state, postcard);
  }
  const between = (a: Held, b: Held, deal: Deal): { readonly made: Made } | PairRefused => {
    const [x, y] = [states.get(a), states.get(b)];
    if (x === undefined || y === undefined)
      throw new Error(`A ${game.id} change to two states was handed another game's`);
    const done = game.between?.(x.now(), y.now(), deal);
    if (done === undefined) throw new Error(`${game.id} changes no two states at once`);
    if ("refused" in done) return done;
    x.set(done.a);
    y.set(done.b);
    return { made: done.made };
  };
  return {
    id: game.id,
    rules: RULES[game.id],
    create: (ctx) => game.encode(game.create(ctx)),
    action: (raw) => {
      // Only a discriminant from the game's decoder, never a field from the request.
      const command = commandOf(raw);
      if (command === null) return null;
      return typeof command === "object" && "do" in command && typeof command.do === "string" ? command.do : "command";
    },
    chore: (raw) => choreOf(game, commandOf(raw)),
    needs,
    read: (text, postcard, bodies = NO_BODIES, use) => together(reading(text, postcard, bodies, use)),
    ...(stages && { reading }),
    *still(text, bodies = NO_BODIES) {
      const state = yield* stateOf(text, bodies);
      if (state === null || !game.still) return null;
      yield;
      return { view: stages ? yield* stages.show(state, undefined, false) : game.still(state) };
    },
    newer: NEWER[game.id],
    tends: game.tend !== undefined,
    posts: game.postcard !== undefined,
    showsDoors,
    echoes: game.echo !== undefined,
    room,
    homed,
    between: game.between === undefined ? null : between,
    answered: (text, bodies, key, result) => {
      const state = together(stateOf(text, bodies));
      if (state === null) return null;
      game.answered?.(state, key, result);
      return game.encode(state);
    },
  };
}

interface Telling {
  readonly heard: (room: string) => boolean;
  readonly tell: (room: string, frame: string) => void;
}

export function toRoom(of: Played, player: PlayerId, game: Opened, ctx: Ctx, watchers: Telling) {
  const room = of.room(player);
  const visited = room !== null && watchers.heard(room);
  if (!visited) return null;
  const shown = (): string => JSON.stringify(game.visit?.(ctx) ?? null);
  const before = of.echoes ? "" : shown();
  const did: unknown[] = [];
  const ids: string[] = [];
  return {
    kept(id: string, echo: () => unknown): void {
      if (!of.echoes) return;
      did.push(echo());
      ids.push(id);
    },
    tell(rev: number, after: () => unknown): void {
      const changed = visited && !of.echoes && shown() !== before;
      const told: ToClient | null =
        did.length > 0
          ? { t: "did", rev, did, after: after(), ids, ...(room === null ? {} : { room }) }
          : changed
            ? { t: "changed", rev, ...(room === null ? {} : { room }) }
            : null;
      if (told) watchers.tell(room, JSON.stringify(told));
    },
  };
}

export type Given = Pick<Ctx, "awards" | "postcards" | "world">;
export const NOTHING_GIVEN: Given = { awards: [], postcards: {} };

export const unreadable = (game: string, player: PlayerId, rev: number, so: string) =>
  Effect.annotateLogs(Effect.logError(`The ${game} state stored for ${player} does not read; ${so}`), {
    player,
    game,
    rev,
  });

/** Logs a state that does not read, and says whether it may be let rest: never one naming a record Leaf has no body of. */
export function unread(game: Played, player: PlayerId, rev: number, text: string, bodies: Bodies) {
  const missing = game.needs(text).find((id) => !bodies.has(id));
  if (missing !== undefined) {
    const so = `it names the land record ${missing}, which Leaf does not have; it is left as it is`;
    return Effect.as(unreadable(game.id, player, rev, so), false);
  }
  const newer = game.newer(text);
  const so = newer ? "it is a newer Leaf's, left as it is" : "it is kept as it is";
  return Effect.as(unreadable(game.id, player, rev, so), !newer);
}

export const ctxOf = (
  playing: { readonly playerId: PlayerId; readonly guest: boolean },
  now: number,
  seed: number,
  room: number,
  given: Given,
): Ctx => ({ now, player: { id: playing.playerId, guest: playing.guest }, seed, room, ...given });

const RULES = fromMacro("rulesVersions", () => rulesVersions());

/** Critters as Leaf plays it, with the deal its trades take (`Play.between`). */
export const PLAYED_CRITTERS = played(CRITTERS);
const save = yardEncoder(encodeSteps);

function* prepareWires(yard: Yard): Steps<void> {
  for (const place of [yard, ...yard.outposts]) {
    if (place.wire) continue;
    yield* wireSteps(place);
    yield;
  }
}

const SAVED_YARD_MS = 75_000;

function* savedYard(yard: Yard, world: Ctx["world"]) {
  const view = yield* viewSteps(world ? { ...yard, towns: world } : yard, yard.at, true);
  return { ...view, saved: true };
}

export const GAMES: Readonly<Record<GameId, Played>> = {
  raid: played(RAID),
  works: played(
    { ...FACTORY, encode: save },
    {
      stages: {
        record: landSteps,
        decode: decodeSteps,
        pack: save.steps,
        show: (yard, at, names) => viewSteps(yard, at ?? yard.at, names),
        prepare: (yard) => (yard.wire && yard.outposts.every((o) => o.wire) ? null : prepareWires(yard)),
      },
      preview: (yard, now, world) => {
        const behind = clockOf(yard, now) - LEAD - yard.tick;
        if (behind <= LEAD || behind * TICK_MS > SAVED_YARD_MS || yard.tick >= stillAt(yard)) return;
        return { now: yard.at, view: savedYard(yard, world) };
      },
      room: (player) => visitRoom("works", player),
      inPlace: applyWithPurse,
      estate: estateOf,
      ticks: (yard, now, command) => {
        const from = yard.tick;
        const clock = clockOf(yard, now);
        const target = command ? Math.min(command.tick, clock + LEAD) : clock - LEAD;
        return () => ({ asked: Math.max(0, Math.min(stillAt(yard), target) - from), done: yard.tick - from });
      },
      homed: true,
    },
  ),
  town: played(TOWN, { room: campRoom, showsDoors: true }),
  pulls: played(PULLS, { staff: readStaffCommand }),
  critters: PLAYED_CRITTERS,
};

export const POSTING: readonly GameId[] = Object.values(GAMES).flatMap((p) => (p.posts ? [p.id] : []));
