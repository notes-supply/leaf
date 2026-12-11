/**
 * Critters trading: offers from one player to another, and the trade an accepted one is. An offer is checked against
 * both players' states when it is made and then never changes. Accepting it is the trade: the play service changes both
 * states as one (`Play.between`, running the rules' `traded`), and the offer's end and the trade kept for good are
 * written in that same transaction, so both states change and the trade is kept, or nothing is. Nothing is set aside
 * while an offer waits: of several naming one thing, the first accepted wins and the others are void when tried.
 *
 * Nothing here touches Leaf, Coins, pulled figures or town items: only critters and the four items `Thing` names move.
 */
import { DAY_MS, parsePlayerId, type PlayerId, utcDay } from "@sequoia-leaf/core";
import { CRITTERS, type State } from "@sequoia-leaf/critters";
import {
  type Moved,
  type Offer,
  offerFault,
  type Party,
  type Thing,
  TRADE_REFUSALS,
  traded,
  TRADED_ITEMS,
  type TradeWhy,
  walking,
} from "@sequoia-leaf/critters/trade.ts";
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Invalid, Missing, StateUnreadable, TradeRefused } from "../api/errors.ts";
import { knownAmong } from "../game/known.ts";
import { PlayerNames } from "../game/names.ts";
import { ctxOf, NOTHING_GIVEN, PLAYED_CRITTERS } from "../play/games.ts";
import { Play, type Playing } from "../play/service.ts";
import { PlayStore } from "../play/store.ts";
import { Tuning } from "../tuning/tuning.ts";
import { PlayerUuid } from "../wire.ts";
import type { TradeData } from "./data.ts";
import {
  type MovedShown,
  type OfferBody,
  type OfferShown,
  Party as PartyWire,
  ThingShown,
  type TradeableShown,
  type TradeShown,
  type TradesShown,
} from "./wire.ts";

type Status = (typeof OfferShown.Type)["status"];
type Ended = Exclude<Status, "waiting">;

/** Why a trade is refused, before it is said to whoever asked. */
type Refusal =
  | { readonly code: "closed" | "self" | "too_many_things" | "catching_up" }
  | { readonly code: "too_many_waiting" | "daily_limit"; readonly by: Party }
  | { readonly code: "held"; readonly why: TradeWhy; readonly by: Party }
  | { readonly code: "ended"; readonly status: Ended }
  | { readonly code: "void"; readonly why: TradeWhy; readonly by: Party };

const ENDED: Readonly<Record<Ended, string>> = {
  traded: "That offer was traded already.",
  declined: "That offer was declined.",
  withdrawn: "That offer was withdrawn.",
  void: "That offer is void.",
  expired: "That offer has run out.",
};

/** A refusal in plain words to the caller, who is the offer's `you`. */
function refused(you: Party, no: Refusal, t: TradeData): TradeRefused {
  const told = (message: string) =>
    new TradeRefused({ code: no.code === "held" ? no.why : no.code, message, ...("by" in no ? { by: no.by } : {}) });
  switch (no.code) {
    case "closed":
      return told("Trading is not open yet.");
    case "self":
      return told("You cannot trade with yourself.");
    case "too_many_things":
      return told(`A side of an offer names at most ${t.things} things.`);
    case "catching_up":
      return told("Try again in a moment.");
    case "ended":
      return told(ENDED[no.status]);
    case "void": {
      const whose = TRADE_REFUSALS[no.why][no.by === you ? "you" : "they"];
      return new TradeRefused({ code: "void", message: `That offer is void. ${whose}`, by: no.by, why: no.why });
    }
    case "too_many_waiting":
      return told(
        no.by === you
          ? `You have ${t.waiting} offers waiting already.`
          : `They have ${t.waiting} offers waiting already.`,
      );
    case "daily_limit":
      return told(
        no.by === you
          ? `You have finished ${t.daily} trades today, the most for a day.`
          : "They have finished as many trades today as a day allows.",
      );
    case "held":
      return told(TRADE_REFUSALS[no.why][no.by === you ? "you" : "they"]);
  }
}

const unreadable = new StateUnreadable({ code: "state_unreadable", message: "A player's critters do not read" });
const noSuchPlayer = new Missing({ code: "no_such_player", message: "Leaf does not know that player" });
const isWhy = (code: string): code is TradeWhy => Object.hasOwn(TRADE_REFUSALS, code);
const partyOf = (side: "a" | "b"): Party => (side === "a" ? "maker" : "taker");
const iso = (at: number) => new Date(at).toISOString();
const dayOf = (at: number) => utcDay(at) * DAY_MS;
/** How long an offer is kept once it ended without a trade, as the privacy policy says: it holds both sides' critters. */
const ENDED_KEPT = 30 * DAY_MS;
/** How often the ended offers past `ENDED_KEPT` are forgotten, at most, as talk forgets its lines. */
const FORGET_EVERY = 60 * 60_000;

const Things = Schema.fromJsonString(Schema.Array(ThingShown));
const encodeThings = Schema.encodeSync(Things);
const OfferRow = Schema.Struct({
  id: Schema.Int,
  maker: PlayerUuid,
  taker: PlayerUuid,
  gives: Things,
  takes: Things,
  madeAt: Schema.Int,
  until: Schema.Int,
  status: Schema.Literals(["waiting", "traded", "declined", "withdrawn", "void"]),
  why: Schema.NullOr(Schema.String),
  by: Schema.NullOr(PartyWire),
  endedAt: Schema.NullOr(Schema.Int),
});
type OfferRow = typeof OfferRow.Type;
const CritterMove = Schema.Struct({
  offer: Schema.Int,
  giver: PartyWire,
  thing: Schema.Literal("critter"),
  caughtBy: Schema.String,
  caughtN: Schema.Int,
  species: Schema.String,
  moonlit: Schema.BooleanFromBit,
  xp: Schema.Int,
  wasN: Schema.Int,
  nowN: Schema.Int,
});
const ItemMove = Schema.Struct({
  offer: Schema.Int,
  giver: PartyWire,
  thing: Schema.Literals(["glass", "amber", "sap", "honey"]),
  count: Schema.Int,
});
const TradeRow = Schema.Struct({ offer: Schema.Int, maker: PlayerUuid, taker: PlayerUuid, at: Schema.Int });
const Count = Schema.Struct({ n: Schema.Int });

/** The rules' things, from what an offer keeps. */
const thingsOf = (shown: readonly (typeof ThingShown.Type)[]): Thing[] =>
  shown.map((t) => (t.kind === "critter" ? { kind: "critter", n: t.n } : t));
const offerOf = (row: OfferRow): Offer => ({ gives: thingsOf(row.gives), takes: thingsOf(row.takes) });

/** What an offer shows to `at`: one waiting past its time has run out. */
const statusAt = (row: OfferRow, at: number): { readonly status: Status; readonly endedAt: number | null } =>
  row.status === "waiting" && row.until <= at ? { status: "expired", endedAt: row.until } : row;

type Hollow = ReturnType<typeof CRITTERS.view>["hollow"];
type Shown = typeof ThingShown.Type;

/**
 * A player's critters as stored, run on to `now` in memory and never written: the state, each critter as their own view
 * shows it, their bag, and the critters out on a walk; or why not, none stored or none that read. The one reading of what
 * a player could trade: the offer check, `GET /v1/game/trades/with/{player}` and Discord's trade cards all read it.
 */
export const tradeableOf = (store: PlayStore["Service"], player: PlayerId, now: number) =>
  Effect.map(store.read(player, "critters"), (found) => {
    if (Option.isNone(found)) return "missing" as const;
    const decoded = CRITTERS.decode(found.value.state);
    if (decoded === null) return "unreadable" as const;
    const ctx = ctxOf({ playerId: player, guest: found.value.guest }, now, 0, 0, NOTHING_GIVEN);
    const state: State = CRITTERS.advance(decoded, ctx);
    return { state, hollow: CRITTERS.view(state, ctx).hollow, bag: state.bag, walking: walking(state) };
  });

/** A critter as an offer shows it: as its holder's view shows it now, never with its nickname. */
const critterShown = (n: number, c: Hollow[number]): Shown => ({
  kind: "critter",
  n,
  critter: {
    species: c.species,
    form: c.form,
    level: c.level,
    moonlit: c.moonlit,
    caught: { by: c.met.by, n: c.met.n },
  },
});

/** What a side of an offer shows, each critter as its holder's view shows it now; null if one is not in the hollow. */
function shownOf(hollow: Hollow, things: readonly Thing[]): Shown[] | null {
  const shown: Shown[] = [];
  for (const t of things) {
    if (t.kind === "item") {
      shown.push(t);
      continue;
    }
    const c = hollow.find((one) => one.n === t.n);
    if (c === undefined) return null;
    shown.push(critterShown(t.n, c));
  }
  return shown;
}

/** Trading as the routes run it (`routes/trades.ts`): each answer for the player asking, as the offer's maker or taker. */
export const trading = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const play = yield* Play;
  const store = yield* PlayStore;
  const tuning = yield* Tuning;
  const names = yield* PlayerNames;

  // Offers ended without a trade (declined, withdrawn, void, or run out) go `ENDED_KEPT` after they ended, as offers are
  // read and made, at most once in `FORGET_EVERY`. One still waiting is never forgotten; one traded stays with its trade.
  const forgot = { at: Number.NEGATIVE_INFINITY };
  const forget = (at: number) =>
    Effect.suspend(() => {
      if (at - forgot.at < FORGET_EVERY) return Effect.void;
      forgot.at = at;
      const before = at - ENDED_KEPT;
      return Effect.orDie(sql`
        DELETE FROM trade_offers
        WHERE (status IN ('declined', 'withdrawn', 'void') AND ended_at < ${before})
          OR (status = 'waiting' AND until < ${before})
      `);
    });

  const COLUMNS = sql`id, maker, taker, gives, takes, made_at AS madeAt, until, status, why, by, ended_at AS endedAt`;
  const offerById = SqlSchema.findOneOption({
    Request: Schema.Int,
    Result: OfferRow,
    execute: (id) => sql`SELECT ${COLUMNS} FROM trade_offers WHERE id = ${id}`,
  });
  const offerByKey = SqlSchema.findOneOption({
    Request: Schema.Struct({ maker: Schema.String, key: Schema.String }),
    Result: OfferRow,
    execute: ({ maker, key }) => sql`SELECT ${COLUMNS} FROM trade_offers WHERE maker = ${maker} AND key = ${key}`,
  });
  const waitingOf = SqlSchema.findOne({
    Request: Schema.Struct({ party: PartyWire, player: Schema.String, at: Schema.Int }),
    Result: Count,
    execute: ({ party, player, at }) => sql`
      SELECT count(*) AS n FROM trade_offers
      WHERE ${sql(party)} = ${player} AND status = 'waiting' AND until > ${at}
    `,
  });
  const finishedSince = SqlSchema.findOne({
    Request: Schema.Struct({ player: Schema.String, since: Schema.Int }),
    Result: Count,
    execute: ({ player, since }) => sql`
      SELECT (SELECT count(*) FROM trades WHERE maker = ${player} AND at >= ${since})
        + (SELECT count(*) FROM trades WHERE taker = ${player} AND at >= ${since}) AS n
    `,
  });
  const listed = SqlSchema.findAll({
    Request: Schema.Struct({ player: Schema.String, since: Schema.Int }),
    Result: OfferRow,
    execute: ({ player, since }) => sql`
      SELECT ${COLUMNS} FROM trade_offers
      WHERE (maker = ${player} OR taker = ${player})
        AND ((status = 'waiting' AND until > ${since}) OR (status <> 'traded' AND ended_at > ${since}))
      ORDER BY id DESC LIMIT 200
    `,
  });
  const tradesOf = SqlSchema.findAll({
    Request: Schema.String,
    Result: TradeRow,
    execute: (player) => sql`
      SELECT offer, maker, taker, at FROM trades WHERE maker = ${player} OR taker = ${player}
      ORDER BY at DESC, offer DESC LIMIT 100
    `,
  });
  const tradeById = SqlSchema.findAll({
    Request: Schema.Int,
    Result: TradeRow,
    execute: (offer) => sql`SELECT offer, maker, taker, at FROM trades WHERE offer = ${offer}`,
  });
  const movesOf = SqlSchema.findAll({
    Request: Schema.Array(Schema.Int),
    Result: Schema.Union([CritterMove, ItemMove]),
    execute: (offers) => sql`
      SELECT offer, giver, thing, count, caught_by AS caughtBy, caught_n AS caughtN, species, moonlit, xp,
        was_n AS wasN, now_n AS nowN
      FROM trade_moves WHERE ${sql.in("offer", offers)} ORDER BY offer, seq
    `,
  });

  const offerAt = (id: number) => Effect.orDie(offerById(id));

  const named = (ids: readonly PlayerId[]) =>
    Effect.map(names.of(ids), (found) => (id: PlayerId) => ({ id, name: found.get(id) ?? "Someone" }));

  const offersShown = (rows: readonly OfferRow[], at: number) =>
    Effect.map(named(rows.flatMap((r) => [r.maker, r.taker])), (who) =>
      rows.map((row): typeof OfferShown.Type => {
        const { status, endedAt } = statusAt(row, at);
        const why = row.why !== null && isWhy(row.why) ? row.why : null;
        return {
          id: row.id,
          maker: who(row.maker),
          taker: who(row.taker),
          gives: row.gives,
          takes: row.takes,
          made_at: iso(row.madeAt),
          until: iso(row.until),
          status,
          ended_at: endedAt === null ? null : iso(endedAt),
          void: status === "void" && why !== null && row.by !== null ? { code: why, by: row.by } : null,
        };
      }),
    );
  const offerShown = (row: OfferRow, at: number) =>
    Effect.flatMap(offersShown([row], at), ([shown]) =>
      shown === undefined ? Effect.die(new Error("An offer was not shown")) : Effect.succeed(shown),
    );

  const tradesShown = (rows: readonly (typeof TradeRow.Type)[]) =>
    Effect.gen(function* () {
      const moves = rows.length === 0 ? [] : yield* Effect.orDie(movesOf(rows.map((r) => r.offer)));
      const who = yield* named(rows.flatMap((r) => [r.maker, r.taker]));
      return rows.map((row): typeof TradeShown.Type => ({
        offer: row.offer,
        at: iso(row.at),
        maker: who(row.maker),
        taker: who(row.taker),
        moved: moves
          .filter((m) => m.offer === row.offer)
          .map((m): typeof MovedShown.Type =>
            m.thing === "critter"
              ? {
                  kind: "critter",
                  from: m.giver,
                  species: m.species,
                  moonlit: m.moonlit,
                  xp: m.xp,
                  caught: { by: m.caughtBy, n: m.caughtN },
                  was: m.wasN,
                  now: m.nowN,
                }
              : { kind: "item", from: m.giver, item: m.thing, count: m.count },
          ),
      }));
    });
  const tradeOf = (offer: number) =>
    Effect.gen(function* () {
      const [shown] = yield* tradesShown(yield* Effect.orDie(tradeById(offer)));
      return shown ?? (yield* Effect.die(new Error(`Offer ${offer} was traded with no trade kept`)));
    });

  /**
   * An offer that is not waiting, answered as it ended: a trade made is the trade (so a retried accept is answered as
   * the first was), a void offer says why again, and any other end is `ended`. Null for one still waiting.
   */
  const answerEnded = (row: OfferRow, you: Party, at: number) =>
    Effect.gen(function* () {
      const { status } = statusAt(row, at);
      if (status === "waiting") return null;
      if (status === "traded") return yield* tradeOf(row.id);
      const t = tuning.trade();
      if (status === "void" && row.why !== null && isWhy(row.why) && row.by !== null)
        return yield* refused(you, { code: "void", why: row.why, by: row.by }, t);
      return yield* refused(you, { code: "ended", status }, t);
    });

  /** The offer's end and the trade, kept for good, in the transaction that changes both states. */
  const finish = (row: OfferRow, moved: readonly Moved[], at: number, t: TradeData) =>
    Effect.gen(function* () {
      const ended = yield* sql`
        UPDATE trade_offers SET status = 'traded', ended_at = ${at}
        WHERE id = ${row.id} AND status = 'waiting' AND until > ${at} RETURNING id
      `;
      if (ended.length === 0) return yield* Effect.fail({ stop: "ended" as const });
      for (const [by, player] of [
        ["maker", row.maker],
        ["taker", row.taker],
      ] as const) {
        const { n } = yield* Effect.orDie(finishedSince({ player, since: dayOf(at) }));
        if (n >= t.daily) return yield* Effect.fail({ stop: "daily_limit" as const, by });
      }
      yield* sql`INSERT INTO trades (offer, maker, taker, at) VALUES (${row.id}, ${row.maker}, ${row.taker}, ${at})`;
      for (const [seq, m] of moved.entries()) {
        const { critter } = m.kind === "critter" ? m : { critter: null };
        yield* m.kind === "critter" && critter !== null
          ? sql`
              INSERT INTO trade_moves (offer, seq, giver, thing, count, caught_by, caught_n, species, moonlit, xp, was_n, now_n)
              VALUES (${row.id}, ${seq}, ${m.from}, 'critter', 1, ${critter.met.by}, ${critter.met.n}, ${critter.species},
                ${critter.moonlit ? 1 : 0}, ${critter.xp}, ${critter.n}, ${m.now})
            `
          : m.kind === "item"
            ? sql`INSERT INTO trade_moves (offer, seq, giver, thing, count) VALUES (${row.id}, ${seq}, ${m.from}, ${m.item}, ${m.count})`
            : Effect.void;
      }
    }).pipe(Effect.catchTag("SqlError", Effect.die));

  /** The player's offers waiting each way, those ended lately, and their trades. */
  const mine = (player: PlayerId) =>
    Effect.gen(function* () {
      const at = yield* Clock.currentTimeMillis;
      yield* forget(at);
      const t = tuning.trade();
      const rows = yield* Effect.orDie(listed({ player, since: at - t.hours * 3_600_000 }));
      const offers = yield* offersShown(rows, at);
      const trades = yield* tradesShown(yield* Effect.orDie(tradesOf(player)));
      const { n: today } = yield* Effect.orDie(finishedSince({ player, since: dayOf(at) }));
      const waiting = (party: Party) => offers.filter((o) => o.status === "waiting" && o[party].id === player);
      return {
        open: t.open,
        limits: { waiting: t.waiting, things: t.things, daily: t.daily, hours: t.hours },
        today,
        waiting_in: waiting("taker"),
        waiting_out: waiting("maker"),
        ended: offers.filter((o) => o.status !== "waiting").slice(0, 50),
        trades,
      } satisfies typeof TradesShown.Type;
    });

  /** An offer made: checked against both players' states now, and kept as made. A retried make names the same offer. */
  const make = (maker: Playing, body: typeof OfferBody.Type) =>
    Effect.gen(function* () {
      const at = yield* Clock.currentTimeMillis;
      yield* forget(at);
      const known = yield* Effect.orDie(offerByKey({ maker: maker.playerId, key: body.id }));
      if (Option.isSome(known)) return yield* offerShown(known.value, at);
      const t = tuning.trade();
      const no = (refusal: Refusal) => Effect.fail(refused("maker", refusal, t));
      if (!t.open) return yield* no({ code: "closed" });
      const taker = parsePlayerId(body.with);
      if (taker === undefined)
        return yield* new Invalid({
          code: "invalid_offer",
          message: "with is the Leaf id of the player the offer is to",
        });
      if (taker === maker.playerId) return yield* no({ code: "self" });
      if (body.gives.length > t.things || body.takes.length > t.things) return yield* no({ code: "too_many_things" });
      const offer: Offer = { gives: body.gives, takes: body.takes };
      const fault = offerFault(offer);
      if (fault !== null) return yield* no({ code: "held", why: fault, by: "maker" });
      const held = (player: PlayerId, by: Party) =>
        Effect.gen(function* () {
          const side = yield* tradeableOf(store, player, at);
          if (side === "missing") return yield* no({ code: "held", why: "not_started", by });
          if (side === "unreadable") return yield* unreadable;
          return side;
        });
      const ours = yield* held(maker.playerId, "maker");
      const theirs = yield* held(taker, "taker");
      const check = traded(ours.state, theirs.state, offer);
      if ("refused" in check) return yield* no({ code: "held", why: check.refused, by: check.by });
      const gives = shownOf(ours.hollow, offer.gives);
      const takes = shownOf(theirs.hollow, offer.takes);
      if (gives === null || takes === null) return yield* Effect.die(new Error("An offer named a critter not shown"));
      const row = yield* sql
        .withTransaction(
          Effect.gen(function* () {
            const again = yield* offerByKey({ maker: maker.playerId, key: body.id });
            if (Option.isSome(again)) return again.value;
            for (const [by, player] of [
              ["maker", maker.playerId],
              ["taker", taker],
            ] as const)
              if ((yield* Effect.orDie(waitingOf({ party: by, player, at }))).n >= t.waiting)
                return yield* no({ code: "too_many_waiting", by });
            const until = at + t.hours * 3_600_000;
            const made = yield* sql<{ readonly id: number }>`
              INSERT INTO trade_offers (maker, key, taker, gives, takes, made_at, until, status)
              VALUES (${maker.playerId}, ${body.id}, ${taker}, ${encodeThings(gives)}, ${encodeThings(takes)}, ${at},
                ${until}, 'waiting')
              RETURNING id
            `;
            const id = made[0]?.id;
            if (id === undefined) return yield* Effect.die(new Error("An offer was not kept"));
            const kept = yield* offerById(id);
            return Option.isSome(kept) ? kept.value : yield* Effect.die(new Error("An offer kept does not read"));
          }),
        )
        .pipe(Effect.catchTag("SqlError", Effect.die), Effect.catchTag("SchemaError", Effect.die));
      return yield* offerShown(row, at);
    });

  /**
   * The taker accepts: the trade, made once. A retried accept, or one after the offer was traded, is answered with the
   * trade made. One whose sides no longer hold what it names is void, and says why.
   */
  const accept = (taker: Playing, id: number) =>
    Effect.gen(function* () {
      const at = yield* Clock.currentTimeMillis;
      const found = yield* offerAt(id);
      if (Option.isNone(found) || found.value.taker !== taker.playerId)
        return yield* new Missing({ code: "no_such_offer", message: "There is no such offer to you" });
      const row = found.value;
      const before = yield* answerEnded(row, "taker", at);
      if (before !== null) return before;
      const t = tuning.trade();
      const no = (refusal: Refusal) => Effect.fail(refused("taker", refusal, t));
      if (!t.open) return yield* no({ code: "closed" });
      const makerState = yield* store.read(row.maker, "critters");
      if (Option.isNone(makerState)) return yield* no({ code: "held", why: "not_started", by: "maker" });
      // The maker plays as their state was last written: a write keeps whether they play as a guest.
      const maker = { playerId: row.maker, guest: makerState.value.guest };
      const done = yield* play.between(maker, taker, PLAYED_CRITTERS, offerOf(row), (moved, when) =>
        finish(row, moved, when, t),
      );
      switch (done.status) {
        case "done":
          return yield* tradeOf(row.id);
        case "refused": {
          const by = partyOf(done.by);
          if (!isWhy(done.refused)) return yield* Effect.die(new Error(`A trade was refused ${done.refused}`));
          yield* Effect.orDie(sql`
            UPDATE trade_offers SET status = 'void', why = ${done.refused}, by = ${by}, ended_at = ${at}
            WHERE id = ${row.id} AND status = 'waiting'
          `);
          break;
        }
        case "stopped":
          if (done.why.stop === "daily_limit") return yield* no({ code: "daily_limit", by: done.why.by });
          break;
        case "catching_up":
          return yield* no({ code: "catching_up" });
        case "missing":
          return yield* no({ code: "held", why: "not_started", by: partyOf(done.by) });
        case "unreadable":
          return yield* unreadable;
      }
      // Void now, or ended meanwhile (traded by an accept before this one, withdrawn, or run out): answered as it ended.
      const after = yield* offerAt(row.id);
      const ended = Option.isSome(after) ? yield* answerEnded(after.value, "taker", at) : null;
      return ended ?? (yield* Effect.die(new Error(`Offer ${row.id} is still waiting after an accept`)));
    });

  /** The taker declines, or the maker withdraws: the offer ends unless it already has. Asked again, answered the same. */
  const end = (player: PlayerId, id: number, you: Party, as: "declined" | "withdrawn") =>
    Effect.gen(function* () {
      const at = yield* Clock.currentTimeMillis;
      const found = yield* offerAt(id);
      if (Option.isNone(found) || found.value[you] !== player)
        return yield* new Missing({ code: "no_such_offer", message: "There is no such offer" });
      yield* Effect.orDie(sql`
        UPDATE trade_offers SET status = ${as}, ended_at = ${at}
        WHERE id = ${id} AND status = 'waiting' AND until > ${at}
      `);
      const after = yield* offerAt(id);
      if (Option.isNone(after)) return yield* Effect.die(new Error(`Offer ${id} went`));
      if (after.value.status === as) return yield* offerShown(after.value, at);
      const { status } = statusAt(after.value, at);
      return yield* Effect.fail(
        refused(you, { code: "ended", status: status === "waiting" ? "expired" : status }, tuning.trade()),
      );
    });

  /**
   * What another player could trade now, for an offer to them: every critter in their hollow (those on a walk too, named
   * in `walking`) and each item they hold one or more of. Read only: their state is run on to now in memory, not written.
   */
  const tradeable = (asker: PlayerId, text: string) =>
    Effect.gen(function* () {
      const t = tuning.trade();
      const no = (refusal: Refusal) => Effect.fail(refused("maker", refusal, t));
      if (!t.open) return yield* no({ code: "closed" });
      const player = parsePlayerId(text);
      if (player === undefined) return yield* noSuchPlayer;
      if (player === asker) return yield* no({ code: "self" });
      const at = yield* Clock.currentTimeMillis;
      const side = yield* tradeableOf(store, player, at);
      if (side === "unreadable") return yield* unreadable;
      if (side === "missing" && !(yield* knownAmong(sql, [player], at)).has(player)) return yield* noSuchPlayer;
      if (side === "missing" || side.hollow.length === 0)
        return yield* no({ code: "held", why: "not_started", by: "taker" });
      const items = TRADED_ITEMS.flatMap((item): Shown[] =>
        side.bag[item] > 0 ? [{ kind: "item", item, count: side.bag[item] }] : [],
      );
      const who = yield* named([player]);
      return {
        player: who(player),
        things: [...side.hollow.map((c) => critterShown(c.n, c)), ...items],
        walking: side.walking,
      } satisfies typeof TradeableShown.Type;
    });

  return {
    tradeable,
    mine,
    make,
    accept,
    decline: (taker: PlayerId, id: number) => end(taker, id, "taker", "declined"),
    withdraw: (maker: PlayerId, id: number) => end(maker, id, "maker", "withdrawn"),
  };
});
