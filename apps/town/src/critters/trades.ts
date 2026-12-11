/**
 * Critters' trades as Leaf gives them (`apps/api/src/trade/wire.ts`): the offers waiting each way, those ended
 * lately and the trades finished, an offer made, and one accepted, declined or withdrawn. Leaf decides every
 * one and words every refusal; this reads what it sends and asks.
 */
import { type Thing, TRADED_ITEMS, type TradedItem } from "@sequoia-leaf/critters/trade.ts";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";

export interface Who {
  readonly id: string;
  readonly name: string;
}
/** Who a critter is for good: who caught it, and their number for it then. */
export interface Caught {
  readonly by: string;
  readonly n: number;
}
/** A critter in an offer as it showed when the offer was made. Never its nickname. */
export interface CritterShown {
  readonly species: string;
  readonly form: string;
  readonly level: number;
  readonly moonlit: boolean;
  readonly caught: Caught;
}
/** One thing an offer names, as Leaf shows it: a critter by its holder's number, or a count of one item. */
export type ThingShown =
  | { readonly kind: "critter"; readonly n: number; readonly critter: CritterShown }
  | { readonly kind: "item"; readonly item: TradedItem; readonly count: number };

export type Party = "maker" | "taker";
export const STATUSES = ["waiting", "traded", "declined", "withdrawn", "void", "expired"] as const;
export type Status = (typeof STATUSES)[number];

export interface OfferShown {
  readonly id: number;
  readonly maker: Who;
  readonly taker: Who;
  readonly gives: readonly ThingShown[];
  readonly takes: readonly ThingShown[];
  readonly madeAt: number;
  readonly until: number;
  readonly status: Status;
  readonly endedAt: number | null;
  /** A void offer's why: the code of what one side no longer held, and whose it was. */
  readonly void: { readonly code: string; readonly by: Party } | null;
}

/** One thing a trade moved, from the maker or the taker. */
export type MovedShown =
  | {
      readonly kind: "critter";
      readonly from: Party;
      readonly species: string;
      readonly moonlit: boolean;
      readonly xp: number;
      readonly caught: Caught;
      readonly was: number;
      readonly now: number;
    }
  | { readonly kind: "item"; readonly from: Party; readonly item: TradedItem; readonly count: number };

export interface TradeShown {
  readonly offer: number;
  readonly at: number;
  readonly maker: Who;
  readonly taker: Who;
  readonly moved: readonly MovedShown[];
}

export interface TradesShown {
  /** Whether trading is open: shut, offers already made can still be read and ended, and none can be made. */
  readonly open: boolean;
  readonly limits: {
    readonly waiting: number;
    readonly things: number;
    readonly daily: number;
    readonly hours: number;
  };
  /** Trades finished today (UTC), of `limits.daily`. */
  readonly today: number;
  readonly waitingIn: readonly OfferShown[];
  readonly waitingOut: readonly OfferShown[];
  readonly ended: readonly OfferShown[];
  readonly trades: readonly TradeShown[];
}

const whole = (v: unknown, least = 0): v is number => typeof v === "number" && Number.isInteger(v) && v >= least;
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.some((x) => x === v);
const PARTIES = ["maker", "taker"] as const;

function listOf<T>(v: unknown, read: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const x of v) {
    const one = read(x);
    if (one === null) return null;
    out.push(one);
  }
  return out;
}
/** A moment Leaf sends as text, in milliseconds. */
function moment(v: unknown): number | null {
  const at = typeof v === "string" ? Date.parse(v) : Number.NaN;
  return Number.isNaN(at) ? null : at;
}
const who = (v: unknown): Who | null =>
  isRecord(v) && text(v.id) && typeof v.name === "string" ? { id: v.id, name: v.name } : null;
const caught = (v: unknown): Caught | null =>
  isRecord(v) && text(v.by) && whole(v.n, 1) ? { by: v.by, n: v.n } : null;

export function readThing(v: unknown): ThingShown | null {
  if (!isRecord(v)) return null;
  if (v.kind === "item")
    return oneOf(TRADED_ITEMS, v.item) && whole(v.count, 1) ? { kind: "item", item: v.item, count: v.count } : null;
  const c = v.critter;
  if (v.kind !== "critter" || !whole(v.n, 1) || !isRecord(c)) return null;
  const by = caught(c.caught);
  if (!text(c.species) || !text(c.form) || !whole(c.level, 1) || typeof c.moonlit !== "boolean" || !by) return null;
  return {
    kind: "critter",
    n: v.n,
    critter: { species: c.species, form: c.form, level: c.level, moonlit: c.moonlit, caught: by },
  };
}

export function readOffer(v: unknown): OfferShown | null {
  if (!isRecord(v) || !whole(v.id, 1) || !oneOf(STATUSES, v.status)) return null;
  const [maker, taker] = [who(v.maker), who(v.taker)];
  const [gives, takes] = [listOf(v.gives, readThing), listOf(v.takes, readThing)];
  const [madeAt, until] = [moment(v.made_at), moment(v.until)];
  const endedAt = v.ended_at === null ? null : moment(v.ended_at);
  if (!maker || !taker || !gives || !takes || madeAt === null || until === null) return null;
  if (v.ended_at !== null && endedAt === null) return null;
  const no = v.void;
  if (no !== null && !(isRecord(no) && text(no.code) && oneOf(PARTIES, no.by))) return null;
  return {
    id: v.id,
    maker,
    taker,
    gives,
    takes,
    madeAt,
    until,
    status: v.status,
    endedAt,
    void: isRecord(no) && text(no.code) && oneOf(PARTIES, no.by) ? { code: no.code, by: no.by } : null,
  };
}

function moved(v: unknown): MovedShown | null {
  if (!isRecord(v) || !oneOf(PARTIES, v.from)) return null;
  if (v.kind === "item")
    return oneOf(TRADED_ITEMS, v.item) && whole(v.count, 1)
      ? { kind: "item", from: v.from, item: v.item, count: v.count }
      : null;
  const by = caught(v.caught);
  if (v.kind !== "critter" || !text(v.species) || typeof v.moonlit !== "boolean" || !whole(v.xp) || !by) return null;
  return whole(v.was, 1) && whole(v.now, 1)
    ? {
        kind: "critter",
        from: v.from,
        species: v.species,
        moonlit: v.moonlit,
        xp: v.xp,
        caught: by,
        was: v.was,
        now: v.now,
      }
    : null;
}

export function readTrade(v: unknown): TradeShown | null {
  if (!isRecord(v) || !whole(v.offer, 1)) return null;
  const [maker, taker, at, things] = [who(v.maker), who(v.taker), moment(v.at), listOf(v.moved, moved)];
  return maker && taker && at !== null && things ? { offer: v.offer, at, maker, taker, moved: things } : null;
}

/** Everything of a player's trades; null for anything Leaf's trade routes could not have sent. */
export function readTrades(v: unknown): TradesShown | null {
  if (!isRecord(v) || typeof v.open !== "boolean" || !whole(v.today)) return null;
  const l = v.limits;
  if (!isRecord(l) || !whole(l.waiting) || !whole(l.things, 1) || !whole(l.daily) || !whole(l.hours, 1)) return null;
  const waitingIn = listOf(v.waiting_in, readOffer);
  const waitingOut = listOf(v.waiting_out, readOffer);
  const ended = listOf(v.ended, readOffer);
  const trades = listOf(v.trades, readTrade);
  if (!waitingIn || !waitingOut || !ended || !trades) return null;
  return {
    open: v.open,
    limits: { waiting: l.waiting, things: l.things, daily: l.daily, hours: l.hours },
    today: v.today,
    waitingIn,
    waitingOut,
    ended,
    trades,
  };
}

/** What another player could trade now (`GET /v1/game/trades/with/{player}`): their critters and what their bag trades, and which of those critters are out on a walk. */
export interface Holding {
  readonly player: Who;
  readonly things: readonly ThingShown[];
  readonly walking: readonly number[];
}
export function readHolding(v: unknown): Holding | null {
  if (!isRecord(v)) return null;
  const [player, things, walking] = [who(v.player), listOf(v.things, readThing), listOf(v.walking, wholeOf)];
  return player && things && walking ? { player, things, walking } : null;
}
const wholeOf = (v: unknown): number | null => (whole(v, 1) ? v : null);

/** What Leaf answered: the thing asked for, or why not, in Leaf's own words. */
export type Asked<T> = { readonly ok: T } | { readonly refused: string };
const UNREACHED = "Leaf could not be reached. Try again in a moment.";
const sentence = (words: string): string => (/[.!?]$/.test(words) ? words : `${words}.`);

/** Leaf's answer read: what it sent, or the words it refused with (a refusal is a 4xx with a `message`). */
export function answered<T>(
  said: { readonly status: number; readonly body: unknown },
  read: (v: unknown) => T | null,
): Asked<T> {
  const got = said.status === 200 ? read(said.body) : null;
  if (got !== null) return { ok: got };
  const words = isRecord(said.body) ? said.body.message : undefined;
  const refusal = said.status >= 400 && said.status < 500 && typeof words === "string" && words !== "";
  return { refused: refusal ? sentence(words) : UNREACHED };
}

async function post<T>(path: string, body: unknown, read: (v: unknown) => T | null): Promise<Asked<T>> {
  const said = await ask(path, {
    method: "POST",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  return answered(said, read);
}

const PATH = "/v1/game/trades";
export async function askTrades(): Promise<TradesShown | null> {
  const said = await ask(PATH);
  return said.status === 200 ? readTrades(said.body) : null;
}
/** Makes an offer to `them`. `id` is this page's own for it, so a send tried again names the same offer. */
export const makeOffer = (
  id: string,
  them: string,
  gives: readonly Thing[],
  takes: readonly Thing[],
): Promise<Asked<OfferShown>> => post(PATH, { id, with: them, gives, takes }, readOffer);
export const acceptOffer = (offer: number): Promise<Asked<TradeShown>> =>
  post(`${PATH}/${offer}/accept`, undefined, readTrade);
export const declineOffer = (offer: number): Promise<Asked<OfferShown>> =>
  post(`${PATH}/${offer}/decline`, undefined, readOffer);
export const withdrawOffer = (offer: number): Promise<Asked<OfferShown>> =>
  post(`${PATH}/${offer}/withdraw`, undefined, readOffer);
/** What `player` could trade now, for an offer to them; refused while trading is shut or they have not started. */
export const askHolding = async (player: string): Promise<Asked<Holding>> =>
  answered(await ask(`${PATH}/with/${encodeURIComponent(player)}`), readHolding);
