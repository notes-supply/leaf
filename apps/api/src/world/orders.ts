/**
 * The towns' orders (REASONS.md #1): each town of the world has one order open and the next shown in advance
 * (`town_orders`), drawn by the rules (`drawOrder`) from what the guild's active yards can make and how many there are.
 * A yard is told every town's open order as Leaf opens it (`told`, `Ctx.world.orders`); its town routes give toward
 * them, and its postcard says what it has given (`gifts`). Each keep tallies those gifts in its own transaction
 * (`keep`): each good that counts pays 1 Coin on arrival. When the order fills, each member also receives a bonus by
 * their share of what counted (no more of each good than the most one member may give), and the order after the next is
 * drawn. Gifts to an order that has filled (a yard that ran on while its owner was away, not yet told) are paid at the
 * depot's worth instead. Every Coins entry is keyed by the order and the member, so a keep tried again pays nothing twice.
 * A member gives no more than their share of each good for an order's first hours (`F.TOWN_ORDERS.shareHours`, from when
 * it opened: posted, or the order before it filled, whichever is later); after that anyone may give all it still wants,
 * so one member can finish it (`F.capAt`).
 *
 * Each town also builds for ever with the goods of its kind (`F.TOWN_BUILDS`), which a yard is told with the orders
 * (`builds`); the rules pay for those at the town. The postcard says how many of each the yard has sold to each town's
 * building for ever (`built`), and each keep raises the member's count to it (`town_built`), never lowering it: a save
 * told again or late adds nothing. A town's count of a thing is the sum of its members'. No Coins move here for it.
 */
import { type PlayerId, postMarks, type WorldOrder } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../play/coins.ts";
import { PlayerUuid } from "../wire.ts";
import { cartReceipt, countsOf } from "./cart-pay.ts";
import { WorldRegions } from "./regions.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const OrderRow = Schema.Struct({
  town: Schema.Int,
  n: Schema.Int,
  want: Schema.String,
  pay: Schema.Int,
  givers: Schema.Int,
  filledAt: Schema.NullOr(Schema.Int),
  openedAt: Schema.Int,
  sized: Schema.Int,
});
type OrderRow = typeof OrderRow.Type;
const GiftRow = Schema.Struct({
  town: Schema.Int,
  n: Schema.Int,
  playerId: PlayerUuid,
  given: Schema.String,
  counted: Schema.Int,
  cartPay: Schema.Int,
  paid: Schema.NullOr(Schema.Int),
  late: Schema.Int,
});
type GiftRow = typeof GiftRow.Type;
const BuiltRow = Schema.Struct({ town: Schema.Int, thing: Schema.String, sold: Schema.Int });
type BuiltRow = typeof BuiltRow.Type;
const Active = Schema.Struct({ also: Schema.NullOr(Schema.String) });
/** The gifts a yard's postcard says, the tier it has reached, and what it has sold to towns' building. */
const Card = Schema.fromJsonString(
  Schema.Struct({
    gifts: Schema.optional(
      Schema.Array(
        Schema.Struct({ town: Schema.Int, n: Schema.Int, gave: Schema.Record(Schema.String, Schema.Number) }),
      ),
    ),
    tier: Schema.optional(Schema.Int),
    built: Schema.optional(
      Schema.Array(Schema.Struct({ town: Schema.Int, sold: Schema.Record(Schema.String, Schema.Number) })),
    ),
  }),
);

/** A town's open order as a page shows it: what it wants, what all who gave have given toward it, how many gave, and yours. */
export interface TownShown {
  readonly town: number;
  readonly order: {
    readonly n: number;
    readonly want: Record<string, number>;
    readonly given: Record<string, number>;
    readonly members: number;
    readonly yours: Record<string, number>;
    readonly cap: Record<string, number>;
    readonly pay: number;
    /** Coins already paid to you for goods on this order, separate from the bonus when full. */
    readonly cartPay: number;
    /** Whether its first hours are over, so any member may give whatever it still wants (`F.capAt`). */
    readonly anyone: boolean;
  } | null;
  readonly next: Record<string, number> | null;
  readonly filled: number;
  /** Every order receipt, including closed orders. Late sales earn depot rates and never add to this count. */
  readonly orderGoods: number;
  /** The Coins you were paid when this town's last order you gave to filled. */
  readonly paid: { readonly n: number; readonly coins: number } | null;
  /** How many of each good it builds with members have sold to its building for ever (`all`), and you (`yours`). */
  readonly built: { readonly all: Record<string, number>; readonly yours: Record<string, number> };
}

/** Count exactly the goods on the board, including a member's cap and the last part of a want. */
function onBoard(want: F.Counts, cap: F.Counts, to: readonly GiftRow[]): F.Counts {
  const given = new Float64Array(F.ITEM_COUNT);
  for (const g of to) {
    const c = countsOf(g.given);
    for (const k of F.ALL_ITEMS) given[k] = (given[k] ?? 0) + Math.min(c[k] ?? 0, cap[k] ?? 0);
  }
  for (const k of F.ALL_ITEMS) given[k] = Math.min(given[k] ?? 0, want[k] ?? 0);
  return given;
}

export class TownOrders extends Context.Service<
  TownOrders,
  {
    /** Each town's open order as a yard is told it, by the town's place; null for a town with none. Posts any order missing first. */
    readonly told: (now: number) => Effect.Effect<readonly (WorldOrder | null)[]>;
    /** Tallies the gifts a yard's postcard says (`postcard`, as written), inside the write's transaction: fills, pays and posts. */
    readonly keep: (player: PlayerId, postcard: string, now: number) => Effect.Effect<void>;
    /** Every town's open order, next order and filled count, as the player's page shows them. */
    readonly shown: (player: PlayerId, now: number) => Effect.Effect<readonly TownShown[]>;
    /** A single square as the keeper or a delivery sees it, without reading every town's board. */
    readonly marks: (town: number) => Effect.Effect<number>;
    /** The goods each town of the world builds with, by the town's place, by name (`F.TOWN_BUILDS`), as a yard is told them. */
    readonly builds: () => readonly (readonly string[])[];
  }
>()("leaf/TownOrders") {
  static readonly layer = Layer.effect(
    TownOrders,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const coins = yield* Coins;
      const regions = yield* WorldRegions;
      const orders = SqlSchema.findAll({
        Request: Schema.Void,
        Result: OrderRow,
        execute: () => sql`
          SELECT o.town, o.n, o.want, o.pay, o.givers, o.filled_at AS filledAt, o.sized,
            max(o.posted_at, coalesce((SELECT p.filled_at FROM town_orders p WHERE p.town = o.town AND p.n = o.n - 1), 0)) AS openedAt
          FROM town_orders o ORDER BY o.town, o.n
        `,
      });
      const orderOf = SqlSchema.findOneOption({
        Request: Schema.Struct({ town: Schema.Int, n: Schema.Int }),
        Result: OrderRow,
        execute: ({ town, n }) => sql`
          SELECT o.town, o.n, o.want, o.pay, o.givers, o.filled_at AS filledAt, o.sized,
            max(o.posted_at, coalesce((SELECT p.filled_at FROM town_orders p WHERE p.town = o.town AND p.n = o.n - 1), 0)) AS openedAt
          FROM town_orders o WHERE o.town = ${town} AND o.n = ${n}
        `,
      });
      // An unchanged yard checks only its own receipt, even with thousands of contributors.
      const giftOf = SqlSchema.findOneOption({
        Request: Schema.Struct({ town: Schema.Int, n: Schema.Int, player: PlayerUuid }),
        Result: GiftRow,
        execute: ({ town, n, player }) => sql`
          SELECT town, n, player_id AS playerId, given, counted, cart_pay AS cartPay, paid, late FROM town_gifts
          WHERE town = ${town} AND n = ${n} AND player_id = ${player}
        `,
      });
      const giftsTo = SqlSchema.findAll({
        Request: Schema.Struct({ town: Schema.Int, n: Schema.Int }),
        Result: GiftRow,
        execute: ({ town, n }) => sql`
          SELECT town, n, player_id AS playerId, given, counted, cart_pay AS cartPay, paid, late FROM town_gifts
          WHERE town = ${town} AND n = ${n} ORDER BY player_id
        `,
      });
      // Only open orders and the member's own bonuses need individual receipts on a board.
      const boardGifts = SqlSchema.findAll({
        Request: PlayerUuid,
        Result: GiftRow,
        execute: (player) => sql`
          SELECT g.town, g.n, g.player_id AS playerId, g.given, g.counted, g.cart_pay AS cartPay, g.paid, g.late FROM town_gifts g
          JOIN town_orders o ON o.town = g.town AND o.n = g.n
          WHERE o.filled_at IS NULL OR (g.player_id = ${player} AND g.paid > 0) ORDER BY g.town, g.n, g.player_id
        `,
      });
      // One total per town, even when two carts brought the last few together. A late sale never raises counted.
      const trade = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ town: Schema.Int, goods: Schema.Int }),
        execute: () => sql`
          SELECT town, sum(counted) AS goods FROM town_gifts GROUP BY town
        `,
      });
      const builtBy = SqlSchema.findAll({
        Request: PlayerUuid,
        Result: BuiltRow,
        execute: (player) => sql`SELECT town, thing, sold FROM town_built WHERE player_id = ${player}`,
      });
      const builtAll = SqlSchema.findAll({
        Request: Schema.Void,
        Result: BuiltRow,
        execute: () => sql`SELECT town, thing, sum(sold) AS sold FROM town_built GROUP BY town, thing`,
      });
      const active = SqlSchema.findAll({
        Request: Schema.Int,
        Result: Active,
        execute: (since) => sql`
          SELECT st.also FROM world_homes h
          JOIN play_state s ON s.player_id = h.player_id AND s.game = 'works'
          LEFT JOIN standings st ON st.player_id = h.player_id AND st.game = 'works'
          WHERE s.updated_at >= ${since}
        `,
      });
      /** The tier each of the guild's active yards has reached (`Open.tier`, as its standing keeps it): 0 where none is kept. */
      const guild = (now: number) =>
        Effect.map(active(now - F.TOWN_ORDERS.activeDays * DAY_MS), (rows) =>
          rows.map((r) => {
            try {
              const t: unknown = r.also === null ? null : Reflect.get(JSON.parse(r.also) ?? {}, "tier");
              return typeof t === "number" ? t : 0;
            } catch {
              return 0;
            }
          }),
        );
      /** Draws and posts order `n` of town `town`. */
      const post = (town: number, kind: string, n: number, now: number) =>
        Effect.gen(function* () {
          const drawn = F.drawOrder({ town, kind, n, tiers: yield* guild(now) });
          yield* sql`
            INSERT INTO town_orders (town, n, want, pay, givers, posted_at, sized) VALUES
            (${town}, ${n}, ${JSON.stringify(F.tally(drawn.want))}, ${drawn.pay}, ${drawn.givers}, ${now}, 1)
            ON CONFLICT DO NOTHING
          `;
        });
      /** Draws order `n` of town `town` again, shown but not yet open, drawn by its worth before and given nothing. */
      const redraw = (town: number, kind: string, n: number, now: number) =>
        Effect.gen(function* () {
          const drawn = F.drawOrder({ town, kind, n, tiers: yield* guild(now) });
          yield* sql`
            UPDATE town_orders SET want = ${JSON.stringify(F.tally(drawn.want))}, pay = ${drawn.pay},
              givers = ${drawn.givers}, sized = 1
            WHERE town = ${town} AND n = ${n} AND sized = 0 AND filled_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM town_gifts g WHERE g.town = ${town} AND g.n = ${n})
          `;
        });
      /** A town's orders shown in advance and drawn by their worth before (`sized` 0): drawn again by what the yards make. */
      const unsized = (rows: readonly OrderRow[], town: number): OrderRow[] =>
        openOf(rows, town)
          .slice(1)
          .filter((r) => r.sized === 0);
      /** Every town of the world with an open order and the next shown: those missing posted. */
      const ensure = (now: number) =>
        Effect.gen(function* () {
          const towns = regions.now()?.world.towns ?? [];
          const rows = yield* orders(undefined);
          for (const [place, t] of towns.entries()) {
            const mine = rows.filter((r) => r.town === place);
            const open = mine.filter((r) => r.filledAt === null).length;
            const top = mine.reduce((m, r) => Math.max(m, r.n), 0);
            for (let k = open; k < 2; k++) yield* post(place, t.kind, top + 1 + (k - open), now);
            for (const r of unsized(rows, place)) yield* redraw(place, t.kind, r.n, now);
          }
        });
      /** Each town's open orders, the first open first, from the rows. */
      const openOf = (rows: readonly OrderRow[], town: number): OrderRow[] =>
        rows.filter((r) => r.town === town && r.filledAt === null);
      const told = (now: number) =>
        Effect.gen(function* () {
          const towns = regions.now()?.world.towns ?? [];
          let rows = yield* orders(undefined);
          if (towns.some((_t, place) => openOf(rows, place).length < 2 || unsized(rows, place).length > 0)) {
            yield* sql.withTransaction(ensure(now));
            rows = yield* orders(undefined);
          }
          return towns.map((_t, place): WorldOrder | null => {
            const open = openOf(rows, place)[0];
            if (open === undefined) return null;
            const want = countsOf(open.want);
            const last = rows.find((r) => r.town === place && r.n === open.n - 1);
            const lastGoods = last === undefined ? [] : Object.keys(F.tally(countsOf(last.want)));
            const cap = F.capAt(want, open.givers, open.openedAt, now);
            return { n: open.n, want: F.tally(want), cap: F.tally(cap), last: lastGoods };
          });
        }).pipe(Effect.orDie);

      /** Whether the members' gifts to an order make all it wants. */
      const made = (want: F.Counts, cap: F.Counts, gifts: readonly GiftRow[]): boolean => {
        return F.ALL_ITEMS.every((k) => {
          const w = want[k] ?? 0;
          if (w <= 0) return true;
          const given = gifts.reduce((n, g) => n + Math.min(countsOf(g.given)[k] ?? 0, cap[k] ?? 0), 0);
          return given >= w;
        });
      };
      /** 1 Coin per good the order counts. Key the receipt by the running count, never by a cart or a retry. */
      const payCart = (o: OrderRow, player: PlayerId, counted: number, amount: number, now: number) =>
        coins.post(
          player,
          {
            amount,
            reason: "Goods for a town order",
            game: "works",
            key: `works:town-cart:${o.town}:${o.n}:${player}:${counted}`,
            free: true,
          },
          now,
        );
      /** Fills an order: each member who gave paid by their share of what counted; the order after the next drawn. */
      const fill = (o: OrderRow, gifts: readonly GiftRow[], now: number) =>
        Effect.gen(function* () {
          yield* sql`UPDATE town_orders SET filled_at = ${now} WHERE town = ${o.town} AND n = ${o.n}`;
          const total = gifts.reduce((n, g) => n + g.counted, 0);
          for (const g of gifts) {
            // An earlier contributor may not have opened the game since the town started paying for carts.
            if (g.counted > g.cartPay) yield* payCart(o, g.playerId, g.counted, g.counted - g.cartPay, now);
            const amount = F.shareOf(o.pay, g.counted, total);
            if (amount > 0)
              yield* coins.post(
                g.playerId,
                {
                  amount,
                  reason: "A town's order filled",
                  game: "works",
                  key: `works:town:${o.town}:${o.n}:${g.playerId}`,
                  free: true,
                },
                now,
              );
            yield* sql`
              UPDATE town_gifts SET cart_pay = counted, paid = ${amount} WHERE town = ${o.town} AND n = ${o.n} AND player_id = ${g.playerId}
            `;
          }
          const kind = regions.now()?.world.towns[o.town]?.kind ?? "open";
          const top = (yield* orders(undefined)).filter((r) => r.town === o.town).reduce((m, r) => Math.max(m, r.n), 0);
          yield* post(o.town, kind, top + 1, now);
        });
      /**
       * Gifts to an order that filled before the yard was told: each thing more than it had given at the last keep, at
       * the depot's worth. Their worth is added up in thousandths of a Coin (`late`), and each keep pays the whole Coins
       * of that total less those paid before, so how the gifts are sliced into keeps never changes the pay.
       */
      const late = (
        player: PlayerId,
        o: OrderRow,
        had: GiftRow | undefined,
        gave: F.Counts,
        tier: number,
        now: number,
      ) =>
        Effect.gen(function* () {
          const before = had === undefined ? new Float64Array(F.ITEM_COUNT) : countsOf(had.given);
          let worth = 0;
          let more = 0;
          for (const k of F.ALL_ITEMS) {
            const extra = Math.max(0, (gave[k] ?? 0) - (before[k] ?? 0));
            more += extra;
            worth += extra * F.arrivalOf(k, tier);
          }
          if (more === 0) return;
          const was = had?.late ?? 0;
          const total = was + Math.round(worth);
          const amount = Math.floor(total / F.MILLI) - Math.floor(was / F.MILLI);
          if (amount > 0)
            yield* coins.post(
              player,
              {
                amount,
                reason: "Goods for a filled town order",
                game: "works",
                key: `works:town-late:${o.town}:${o.n}:${player}:${total}`,
                free: true,
              },
              now,
            );
          yield* sql`
            INSERT INTO town_gifts (town, n, player_id, given, counted, paid, late, at)
            VALUES (${o.town}, ${o.n}, ${player}, ${JSON.stringify(F.tally(gave))}, 0, 0, ${total}, ${now})
            ON CONFLICT (town, n, player_id) DO UPDATE SET given = excluded.given, late = excluded.late, at = excluded.at
          `;
        });
      /**
       * What a yard's postcard says it has sold to towns' building for ever: each count of a real thing above the
       * member's kept raises it to that; one at or below it (a save told again, or late) changes nothing.
       */
      const built = (player: PlayerId, said: readonly { town: number; sold: Record<string, number> }[], now: number) =>
        Effect.gen(function* () {
          const had = new Map((yield* builtBy(player)).map((r) => [`${r.town}:${r.thing}`, r.sold]));
          for (const b of said) {
            if (b.town < 0) continue;
            for (const [thing, sold] of Object.entries(F.tally(F.untally(b.sold, F.BUILT_MOST)))) {
              if (sold <= (had.get(`${b.town}:${thing}`) ?? 0)) continue;
              yield* sql`
                INSERT INTO town_built (town, thing, player_id, sold, at) VALUES (${b.town}, ${thing}, ${player}, ${sold}, ${now})
                ON CONFLICT (town, thing, player_id) DO UPDATE SET sold = max(sold, excluded.sold), at = excluded.at
              `;
            }
          }
        });
      const decodeCard = Schema.decodeUnknownOption(Card);
      const keep = (player: PlayerId, postcard: string, now: number) =>
        Effect.gen(function* () {
          const card = decodeCard(postcard);
          if (Option.isNone(card)) return;
          const tier = card.value.tier ?? 1;
          for (const g of card.value.gifts ?? []) {
            const found = yield* orderOf({ town: g.town, n: g.n });
            if (Option.isNone(found)) continue;
            const o = found.value;
            const want = countsOf(o.want);
            const gave = F.untally(g.gave, 1e9);
            const had = Option.getOrUndefined(yield* giftOf({ town: o.town, n: o.n, player }));
            if (o.filledAt !== null) {
              yield* late(player, o, had, gave, tier, now);
              continue;
            }
            const cap = F.capAt(want, o.givers, o.openedAt, now);
            const { given, counted, coins: amount } = cartReceipt(want, cap, gave, had);
            if (had && amount === 0 && had.given === given) continue;
            if (amount > 0) yield* payCart(o, player, counted, amount, now);
            yield* sql`
              INSERT INTO town_gifts (town, n, player_id, given, counted, cart_pay, at)
              VALUES (${o.town}, ${o.n}, ${player}, ${given}, ${counted}, ${counted}, ${now})
              ON CONFLICT (town, n, player_id) DO UPDATE SET
                given = excluded.given, counted = excluded.counted, cart_pay = excluded.cart_pay, at = excluded.at
            `;
            const after = yield* giftsTo({ town: o.town, n: o.n });
            if (made(want, cap, after)) yield* fill(o, after, now);
          }
          yield* built(player, card.value.built ?? [], now);
        }).pipe(Effect.orDie);

      const street = SqlSchema.findOne({
        Request: Schema.Int,
        Result: Schema.Struct({ built: Schema.Int, filled: Schema.Int, orderGoods: Schema.Int, received: Schema.Int }),
        execute: (town) => sql`
          SELECT (SELECT coalesce(sum(sold), 0) FROM town_built WHERE town = ${town}) AS built,
            coalesce((SELECT received FROM post_received WHERE town = ${town}), 0) AS received,
            (SELECT coalesce(sum(counted), 0) FROM town_gifts WHERE town = ${town}) AS orderGoods,
            count(filled_at) AS filled
          FROM town_orders WHERE town = ${town}
        `,
      });
      const marks = (town: number) =>
        street(town).pipe(
          Effect.map(({ built: sold, filled, orderGoods, received }) => postMarks(received, sold, filled, orderGoods)),
          Effect.orDie,
        );

      const shown = (player: PlayerId, now: number) =>
        Effect.gen(function* () {
          yield* told(now);
          const rows = yield* orders(undefined);
          const gifts = yield* boardGifts(player);
          const credited = new Map((yield* trade(undefined)).map((r) => [r.town, r.goods]));
          const towns = regions.now()?.world.towns ?? [];
          const [all, mine] = [yield* builtAll(undefined), yield* builtBy(player)];
          const builtAt = (rows: readonly BuiltRow[], town: number): Record<string, number> =>
            Object.fromEntries(rows.filter((r) => r.town === town && r.sold > 0).map((r) => [r.thing, r.sold]));
          return towns.map((_t, place): TownShown => {
            const [open, next] = openOf(rows, place);
            const to = open === undefined ? [] : gifts.filter((g) => g.town === place && g.n === open.n);
            const want = open === undefined ? new Float64Array(F.ITEM_COUNT) : countsOf(open.want);
            const cap = open === undefined ? F.capOf(want, 1) : F.capAt(want, open.givers, open.openedAt, now);
            const given = onBoard(want, cap, to);
            const yours = to.find((g) => g.playerId === player);
            const paid = gifts
              .filter((g) => g.town === place && g.playerId === player && (g.paid ?? 0) > 0)
              .reduce<GiftRow | undefined>((best, g) => (best === undefined || g.n > best.n ? g : best), undefined);
            return {
              town: place,
              order:
                open === undefined
                  ? null
                  : {
                      n: open.n,
                      want: F.tally(want),
                      given: F.tally(given),
                      members: to.filter((g) => g.counted > 0).length,
                      yours: yours === undefined ? {} : F.tally(countsOf(yours.given)),
                      cap: F.tally(cap),
                      pay: open.pay,
                      cartPay: yours?.cartPay ?? 0,
                      anyone: now >= F.sharedUntil(open.openedAt),
                    },
              next: next === undefined ? null : F.tally(countsOf(next.want)),
              filled: rows.filter((r) => r.town === place && r.filledAt !== null).length,
              orderGoods: credited.get(place) ?? 0,
              paid: paid === undefined ? null : { n: paid.n, coins: paid.paid ?? 0 },
              built: { all: builtAt(all, place), yours: builtAt(mine, place) },
            };
          });
        }).pipe(Effect.orDie);

      const builds = () => (regions.now()?.world.towns ?? []).map((t) => F.buildsOfKind(t.kind));

      return TownOrders.of({ told, keep, shown, marks, builds });
    }),
  );
}
