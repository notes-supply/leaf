// Time is Leaf's (`Ctx.now`) and so are the dice (`Ctx.seed`): a state holds its own random stream, which `apply` draws from and moves on, and which `view` never shows.
import type { GameId } from "./games.ts";
import type { Postcard, Postcards } from "./postcard.ts";

export { GAME_IDS, type GameId, gameId } from "./games.ts";

export interface Ctx {
  readonly now: number;
  readonly player: { readonly id: string; readonly guest: boolean };
  readonly seed: number;
  readonly room: number;
  // Leaf keeps each award, and never takes one away.
  readonly awards: readonly string[];
  readonly postcards: Postcards;
  readonly met?: Met;
  // What Leaf tells a Works yard of the world it stands in; none for another game, or a yard on no site.
  readonly world?: WorldGiven;
}

// Each town of the world by its place: its name, the road from a Works home's gate to it in tiles (null where none
// joins them), its order (null for none), and the goods it builds with for ever, by name. And the roads between the
// member's own Works yards (`between`): one for each two of their yards a road joins, either way the same; none told
// where it is absent.
export interface WorldGiven {
  readonly names: readonly string[];
  readonly ways: readonly (number | null)[];
  readonly orders?: readonly (WorldOrder | null)[];
  /** Total town help earned by this member, in tenths of worth. */
  readonly townHelp?: number;
  /** Sketches recorded during actual visits to Guild City's makers. */
  readonly makerNotes?: readonly string[];
  readonly builds?: readonly (readonly string[])[];
  readonly between?: readonly YardWay[];
}

// A road between two of a member's Works yards, by their sites (null for the home), its length in road tiles from one
// yard's gate to the other's: what a cart route between their docks is as long as. Leaf works it out from the world's
// roads; the rules never read the world.
export interface YardWay {
  readonly a: number | null;
  readonly b: number | null;
  readonly length: number;
}

// A town's order as Leaf tells a yard: its number, how many of each thing it wants and the most this member may give of
// each (by the thing's name), and the goods of the order before it.
export interface WorldOrder {
  readonly n: number;
  readonly want: Readonly<Record<string, unknown>>;
  readonly cap: Readonly<Record<string, unknown>>;
  readonly limit?: number;
  readonly last: readonly string[];
}

export interface Kept {
  readonly slot: string;
  readonly data: unknown;
  readonly held?: true;
}

export interface Meeting {
  readonly slot: string;
  readonly avoid: readonly string[];
  readonly held?: true;
}

export interface Met {
  readonly player: string;
  readonly name: string;
  readonly data: unknown;
  readonly of: number;
}

export const SLOT = /^[a-z0-9_.:-]{1,64}$/;
export const KEPT_BYTES = 16 * 1024;

export interface CoinChange {
  readonly amount: number;
  readonly reason: string;
  readonly key: string;
  readonly free?: true;
}

export type LeafFor = "everyone" | "members";

export const mayBuy = (forWhom: LeafFor, guest: boolean): boolean => forWhom === "everyone" || !guest;

export interface LeafSpend {
  readonly amount: number;
  readonly reason: string;
  readonly key: string;
  readonly for: LeafFor;
}

export interface Logged {
  readonly kind: string;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface Done<S, N> {
  readonly state: S;
  readonly notes: readonly N[];
  readonly coins?: readonly CoinChange[];
  readonly leaf?: readonly LeafSpend[];
  readonly log?: readonly Logged[];
  readonly keep?: readonly Kept[];
}

export interface Standing {
  readonly score: number;
  readonly also: Readonly<Record<string, number>>;
  readonly counts?: readonly string[];
}

export interface Placed extends Standing {
  readonly place: number;
}

export interface Running {
  readonly at: number;
  readonly until: number;
}

export interface Refused {
  readonly refused: string;
}

/** Both players' states after one change to the two (`Game.between`), and what it made. */
export interface Both<S, Made> {
  readonly a: S;
  readonly b: S;
  readonly made: Made;
}

/** Why a change to two players' states was not made, and whose state refused it. */
export interface PairRefused extends Refused {
  readonly by: "a" | "b";
}

// A record is a text Leaf keeps for good under an id and never changes, such as the land a Works yard stands on.
// `between` changes two players' states as one (a trade): Leaf runs both on to now first, and writes both or neither.
export interface Game<State, Command, View, Note, Short = never, Rec = never, Deal = never, Made = never> {
  readonly id: GameId;
  create(ctx: Ctx): State;
  advance(state: State, ctx: Ctx): State;
  tend?(state: State, ctx: Ctx, more: () => boolean, command?: Command): boolean;
  running?(state: State, now: number): Running;
  apply(state: State, command: Command, ctx: Ctx): Done<State, Note> | Refused;
  meets?(state: State, command: Command): Meeting | null;
  view(state: State, ctx: Ctx): View;
  answer?(state: State, ctx: Ctx): Short;
  visit?(state: State, ctx: Ctx): View;
  still?(state: State): View;
  echo?(state: State, command: Command): unknown;
  needs?(text: string): readonly string[];
  record?(id: string, body: string): Rec | null;
  decode(text: string, records?: ReadonlyMap<string, Rec>): State | null;
  encode(state: State): string;
  command(v: unknown): Command | null;
  chore?(command: Command): boolean;
  standing?(state: State): Standing;
  awards?(state: State, held?: readonly string[]): readonly string[];
  postcard?(state: State): Postcard;
  between?(a: State, b: State, deal: Deal): Both<State, Made> | PairRefused;
  /**
   * Work the state asks Leaf to do off the thread that serves (a Works design to measure), each by a key, with what
   * the worker is handed as text; Leaf does at most one at a time for a player, and asks again once it lands.
   */
  asks?(state: State): readonly Ask[];
  /** What Leaf's worker made of work the state asked (`asks`), as text, put on the state by its key. */
  answered?(state: State, key: string, result: string): void;
}

/** Work a game's state asks Leaf to do off the thread that serves (`Game.asks`). */
export interface Ask {
  readonly key: string;
  readonly work: string;
}

// Stored text of a version above this Leaf's was written by a newer Leaf in a deploy: left exactly as it is, never written, ended or rested.
export function newerThan(text: string, version: number): boolean {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return false;
  }
  if (typeof raw !== "object" || raw === null || !("v" in raw)) return false;
  const { v } = raw;
  return typeof v === "number" && Number.isInteger(v) && v > version;
}

export const isRefused = <S, N>(answer: Done<S, N> | Refused): answer is Refused => "refused" in answer;

export const MOST_COMMANDS = 32;
// The most commands one request may carry: a page going away sends everything Leaf has not answered at once, in order, in one request that outlives it, since two such requests may arrive in either order.
export const MOST_FLUSHED = 4 * MOST_COMMANDS;

export const COMMAND_ID = /^[A-Za-z0-9_.:-]{1,64}$/;

export const playPath = (game: GameId): string => `/v1/game/play/${game}`;

export const CATCHING_UP = { header: "leaf-accepts", value: "catching-up" } as const;

export function catchingSaid(
  done: number,
  of: number,
): { readonly done: number; readonly of: number; readonly unit: "hours" | "minutes" } {
  const [unit, ms] = of >= 2 * 3_600_000 ? (["hours", 3_600_000] as const) : (["minutes", 60_000] as const);
  const all = Math.max(1, Math.round(of / ms));
  return { done: Math.min(all, Math.floor(done / ms)), of: all, unit };
}
export const landPath = <Id extends string>(id: Id): `/land/${Id}` => `/land/${id}`;
export const visitPath = (game: GameId, player: string): string => `${playPath(game)}/of/${encodeURIComponent(player)}`;
