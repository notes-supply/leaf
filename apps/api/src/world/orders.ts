import { type PlayerId, postGoods, postMarks, type WorldOrder } from "@sequoia-leaf/core";
/**
 * One open order and a preview per town. The existing mix stays on file. The choices now
 * share a target. Each write tallies the server's cumulative postcard and settles a fill
 * in that same transaction, including contributors who are away. A later write can sell
 * goods already in transit, but cannot reopen a receipt or claim a second match.
 */
import type { CityOrder } from "@sequoia-leaf/country/city/neighbours.ts";
import * as F from "@sequoia-leaf/factory";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../play/coins.ts";
import { PlayerUuid } from "../wire.ts";
import { cartReceipt, countsOf } from "./cart-pay.ts";
import { WorldRegions } from "./regions.ts";

const OrderRow = Schema.Struct({
  town: Schema.Int,
  n: Schema.Int,
  want: Schema.String,
  carried: Schema.Int,
  pay: Schema.Int,
  filledAt: Schema.NullOr(Schema.Int),
});
type OrderRow = typeof OrderRow.Type;
const OpenRow = Schema.Struct({
  ...OrderRow.fields,
  previous: Schema.NullOr(Schema.String),
  others: Schema.Int,
});
type OpenRow = typeof OpenRow.Type;
const GiftRow = Schema.Struct({
  town: Schema.Int,
  n: Schema.Int,
  playerId: PlayerUuid,
  given: Schema.String,
  counted: Schema.Int,
  cartPay: Schema.Int,
  help: Schema.Int,
  paid: Schema.NullOr(Schema.Int),
  late: Schema.Int,
});
type GiftRow = typeof GiftRow.Type;
const BuiltRow = Schema.Struct({ town: Schema.Int, thing: Schema.String, sold: Schema.Int });
type BuiltRow = typeof BuiltRow.Type;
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
    readonly limit: number;
    readonly last: readonly string[];
    readonly pay: number;
    /** Coins already paid to you for goods on this order, separate from the bonus when full. */
    readonly cartPay: number;
    /** One shared target, the minimum help for a full load and the exact help for goods already counted. */
    readonly target: number;
    readonly help: number;
    readonly helpGiven: number;
    readonly anyone: boolean;
  } | null;
  readonly next: Record<string, number> | null;
  readonly filled: number;
  /** Every order receipt, including closed orders. Late sales earn depot rates and never add to this count. */
  readonly orderGoods: number;
  /** Keeps marks from before each step grew. Never paid out to a yard. */
  readonly streetCredit: number;
  /** The Coins you were paid when this town's last order you gave to filled. */
  readonly paid: { readonly n: number; readonly coins: number; readonly help: number } | null;
  /** How many of each good it builds with members have sold to its building for ever (`all`), and you (`yours`). */
  readonly built: { readonly all: Record<string, number>; readonly yours: Record<string, number> };
}

/** The map and the simulation must agree before the first cart or depot pickup starts. */
function offer(open: OpenRow) {
  const { target, want } = F.poolOf(countsOf(open.want), open.carried);
  const last = open.previous === null ? [] : Object.keys(F.tally(F.poolOf(countsOf(open.previous)).want));
  const limit = Math.max(0, target - open.others);
  return {
    target,
    want,
    order: { n: open.n, want: F.tally(want), cap: F.tally(want.map((n) => Math.min(n, limit))), limit, last },
  };
}

/** All goods already accepted, including any surplus of one choice under the earlier rules. */
function onBoard(to: readonly GiftRow[]): F.Counts {
  const given = new Float64Array(F.ITEM_COUNT);
  for (const g of to) {
    const c = countsOf(g.given);
    for (const k of F.ALL_ITEMS) given[k] = (given[k] ?? 0) + (c[k] ?? 0);
  }
  return given;
}

export class TownOrders extends Context.Service<
  TownOrders,
  {
    /** Each town's open order as a yard is told it, by the town's place; null for a town with none. Posts any order missing first. */
    readonly told: (now: number, player?: PlayerId) => Effect.Effect<readonly (WorldOrder | null)[]>;
    readonly earned: (player: PlayerId) => Effect.Effect<number>;
    /** Tallies the gifts a yard's postcard says (`postcard`, as written), inside the write's transaction: fills, pays and posts. */
    readonly keep: (player: PlayerId, postcard: string, now: number) => Effect.Effect<void>;
    /** Every town's open order, next order and filled count, as the player's page shows them. */
    readonly shown: (
      player: PlayerId,
      now: number,
    ) => Effect.Effect<{ towns: readonly TownShown[]; helpEarned: number }>;
    /** Read all the public boards together, without posting any missing orders. */
    readonly notices: Effect.Effect<readonly CityOrder[]>;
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
      const starts = yield* SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ town: Schema.Int, goods: Schema.Int, marks: Schema.Int }),
        execute: () => sql`SELECT town, goods, marks FROM town_street_start`,
      })(undefined).pipe(Effect.orDie);
      const streetCredit = new Map(starts.map((s) => [s.town, postGoods(s.marks) - s.goods]));
      const orders = SqlSchema.findAll({
        Request: Schema.NullOr(PlayerUuid),
        Result: OpenRow,
        execute: (player) => sql`
          SELECT o.town, o.n, o.want, o.carried, o.pay, o.filled_at AS filledAt, p.want AS previous,
            (SELECT coalesce(sum(g.counted), 0) FROM town_gifts g
              WHERE g.town=o.town AND g.n=o.n AND g.player_id IS NOT ${player}) AS others
          FROM town_orders o LEFT JOIN town_orders p ON p.town=o.town AND p.n=o.n-1
          WHERE o.filled_at IS NULL ORDER BY o.town, o.n
        `,
      });
      const highest = SqlSchema.findOne({
        Request: Schema.Int,
        Result: Schema.Struct({ n: Schema.Int }),
        execute: (town) => sql`SELECT coalesce(max(n), 0) AS n FROM town_orders WHERE town=${town}`,
      });
      const orderOf = SqlSchema.findOneOption({
        Request: Schema.Struct({ town: Schema.Int, n: Schema.Int }),
        Result: OrderRow,
        execute: ({ town, n }) => sql`
          SELECT town, n, want, carried, pay, filled_at AS filledAt FROM town_orders WHERE town=${town} AND n=${n}
        `,
      });
      const grants = SqlSchema.findOne({
        Request: PlayerUuid,
        Result: Schema.Struct({ earned: Schema.Int }),
        execute: (player) =>
          sql`SELECT coalesce(sum(help), 0) AS earned FROM town_gifts WHERE player_id=${player} AND help>0`,
      });
      const earned = (player: PlayerId) =>
        grants(player).pipe(
          Effect.map((r) => r.earned),
          Effect.orDie,
        );
      // An unchanged yard checks only its own receipt, even with thousands of contributors.
      const giftOf = SqlSchema.findOneOption({
        Request: Schema.Struct({ town: Schema.Int, n: Schema.Int, player: PlayerUuid }),
        Result: GiftRow,
        execute: ({ town, n, player }) => sql`
          SELECT town, n, player_id AS playerId, given, counted, cart_pay AS cartPay, help, paid, late FROM town_gifts
          WHERE town = ${town} AND n = ${n} AND player_id = ${player}
        `,
      });
      const giftsTo = SqlSchema.findAll({
        Request: Schema.Struct({ town: Schema.Int, n: Schema.Int }),
        Result: GiftRow,
        execute: ({ town, n }) => sql`
          SELECT town, n, player_id AS playerId, given, counted, cart_pay AS cartPay, help, paid, late FROM town_gifts
          WHERE town = ${town} AND n = ${n} ORDER BY player_id
        `,
      });
      // Only open orders and the member's own bonuses need individual receipts on a board.
      const boardGifts = SqlSchema.findAll({
        Request: PlayerUuid,
        Result: GiftRow,
        execute: (player) => sql`
          SELECT g.town, g.n, g.player_id AS playerId, g.given, g.counted, g.cart_pay AS cartPay, g.help, g.paid, g.late FROM town_gifts g
          JOIN town_orders o ON o.town = g.town AND o.n = g.n
          WHERE o.filled_at IS NULL OR (g.player_id = ${player} AND (g.paid > 0 OR g.help > 0)) ORDER BY g.town, g.n, g.player_id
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
      /** Draws and posts order `n` of town `town`. */
      const post = (town: number, kind: string, n: number, now: number) =>
        Effect.gen(function* () {
          const drawn = F.drawOrder({ town, kind, n });
          yield* sql`
            INSERT INTO town_orders (town, n, want, pay, givers, posted_at, sized) VALUES
            (${town}, ${n}, ${JSON.stringify(F.tally(drawn.want))}, ${drawn.pay}, 1, ${now}, 1)
            ON CONFLICT DO NOTHING
          `;
        });
      const openOf = (rows: readonly OpenRow[], town: number) => rows.filter((r) => r.town === town);
      const boards = (now: number, player: PlayerId | null) =>
        Effect.gen(function* () {
          const towns = regions.now()?.world.towns ?? [];
          const rows = yield* orders(player);
          if (towns.every((_t, place) => openOf(rows, place).length >= 2)) return rows;
          // A preview is already a posted order. Never redraw it, even with no contributors.
          return yield* sql.withTransaction(
            Effect.gen(function* () {
              const seen = yield* orders(player);
              for (const [place, t] of towns.entries()) {
                const count = openOf(seen, place).length;
                if (count >= 2) continue;
                const top = (yield* highest(place)).n;
                for (let k = 1; k <= 2 - count; k++) yield* post(place, t.kind, top + k, now);
              }
              return yield* orders(player);
            }),
          );
        });
      const told = (now: number, player?: PlayerId) =>
        Effect.gen(function* () {
          const towns = regions.now()?.world.towns ?? [];
          const rows = yield* boards(now, player ?? null);
          return towns.map((_t, place): WorldOrder | null => {
            const open = openOf(rows, place)[0];
            return open ? offer(open).order : null;
          });
        }).pipe(Effect.orDie);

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
      const fill = (o: OrderRow, gifts: readonly GiftRow[], now: number, want: F.Counts, before?: GiftRow) =>
        Effect.gen(function* () {
          yield* sql`UPDATE town_orders SET filled_at = ${now} WHERE town = ${o.town} AND n = ${o.n}`;
          const total = gifts.reduce((n, g) => n + g.counted, 0);
          for (const g of gifts) {
            // An earlier contributor may not have opened the game since the town started paying for carts.
            if (g.counted > g.cartPay) yield* payCart(o, g.playerId, g.counted, g.counted - g.cartPay, now);
            const amount = F.shareOf(o.pay, g.counted, total);
            const earlier = before?.playerId === g.playerId ? countsOf(before.given) : undefined;
            const help = F.orderHelp(want, countsOf(g.given), g.counted, earlier);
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
              UPDATE town_gifts SET cart_pay = max(cart_pay, counted), paid = ${amount}, help = ${help} WHERE town = ${o.town} AND n = ${o.n} AND player_id = ${g.playerId}
            `;
          }
          const kind = regions.now()?.world.towns[o.town]?.kind ?? "open";
          const top = (yield* highest(o.town)).n;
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
            const gave = F.untally(g.gave, 1e9);
            const had = Option.getOrUndefined(yield* giftOf({ town: o.town, n: o.n, player }));
            if (o.filledAt !== null) {
              yield* late(player, o, had, gave, tier, now);
              continue;
            }
            const { target, want } = F.poolOf(countsOf(o.want), o.carried);
            const receipt = cartReceipt(want, want, gave, had);
            if (had && receipt.coins === 0 && had.given === receipt.given) continue;
            // Another cart may have arrived after this yard set out. Honour its arrival
            // price, but never let excess on the last cart dilute earlier contributors.
            const to = yield* giftsTo({ town: o.town, n: o.n });
            const others = to.reduce((sum, gift) => sum + (gift.playerId === player ? 0 : gift.counted), 0);
            const counted = Math.max(had?.counted ?? 0, Math.min(target - others, receipt.counted));
            if (receipt.coins > 0) yield* payCart(o, player, receipt.counted, receipt.coins, now);
            yield* sql`
              INSERT INTO town_gifts (town, n, player_id, given, counted, cart_pay, at)
              VALUES (${o.town}, ${o.n}, ${player}, ${receipt.given}, ${counted}, ${receipt.counted}, ${now})
              ON CONFLICT (town, n, player_id) DO UPDATE SET
                given = excluded.given, counted = excluded.counted, cart_pay = excluded.cart_pay, at = excluded.at
            `;
            if (counted + others >= target) yield* fill(o, yield* giftsTo({ town: o.town, n: o.n }), now, want, had);
          }
          yield* built(player, card.value.built ?? [], now);
        }).pipe(Effect.orDie);

      const street = SqlSchema.findOne({
        Request: Schema.Int,
        Result: Schema.Struct({ built: Schema.Int, orderGoods: Schema.Int, received: Schema.Int }),
        execute: (town) => sql`
          SELECT (SELECT coalesce(sum(sold), 0) FROM town_built WHERE town = ${town}) AS built,
            coalesce((SELECT received FROM post_received WHERE town = ${town}), 0) AS received,
            (SELECT coalesce(sum(counted), 0) FROM town_gifts WHERE town = ${town}) AS orderGoods
        `,
      });
      const marks = (town: number) =>
        street(town).pipe(
          Effect.map(({ built: sold, orderGoods, received }) =>
            postMarks(received, sold + orderGoods + (streetCredit.get(town) ?? 0)),
          ),
          Effect.orDie,
        );

      const shown = (player: PlayerId, now: number) =>
        Effect.gen(function* () {
          const rows = yield* boards(now, player);
          const gifts = yield* boardGifts(player);
          const credited = new Map((yield* trade(undefined)).map((r) => [r.town, r.goods]));
          const towns = regions.now()?.world.towns ?? [];
          const [all, mine] = [yield* builtAll(undefined), yield* builtBy(player)];
          const builtAt = (rows: readonly BuiltRow[], town: number): Record<string, number> =>
            Object.fromEntries(rows.filter((r) => r.town === town && r.sold > 0).map((r) => [r.thing, r.sold]));
          const boardsShown = towns.map((_t, place): TownShown => {
            const [open, next] = openOf(rows, place);
            const to = open === undefined ? [] : gifts.filter((g) => g.town === place && g.n === open.n);
            const posted = open && offer(open);
            const given = onBoard(to);
            const yours = to.find((g) => g.playerId === player);
            const paid = gifts
              .filter((g) => g.town === place && g.playerId === player && ((g.paid ?? 0) > 0 || g.help > 0))
              .reduce<GiftRow | undefined>((best, g) => (best === undefined || g.n > best.n ? g : best), undefined);
            return {
              town: place,
              order:
                !open || !posted
                  ? null
                  : {
                      ...posted.order,
                      given: F.tally(given),
                      members: to.filter((g) => g.counted > 0).length,
                      yours: yours === undefined ? {} : F.tally(countsOf(yours.given)),
                      target: posted.target,
                      help: Math.min(
                        ...F.ALL_ITEMS.filter((k) => posted.want[k]).map((k) => F.helpFor(k, posted.target)),
                      ),
                      helpGiven: yours ? F.orderHelp(posted.want, countsOf(yours.given), yours.counted) : 0,
                      pay: open.pay,
                      cartPay: yours?.cartPay ?? 0,
                      anyone: true,
                    },
              next: next === undefined ? null : F.tally(F.poolOf(countsOf(next.want), next.carried).want),
              filled: (open?.n ?? 1) - 1,
              orderGoods: credited.get(place) ?? 0,
              streetCredit: streetCredit.get(place) ?? 0,
              paid: paid === undefined ? null : { n: paid.n, coins: paid.paid ?? 0, help: paid.help },
              built: { all: builtAt(all, place), yours: builtAt(mine, place) },
            };
          });
          // The same snapshot as the receipts, including earlier fills the card no longer lists.
          const helpEarned = gifts.reduce((sum, g) => sum + (g.playerId === player ? g.help : 0), 0);
          return { towns: boardsShown, helpEarned };
        }).pipe(Effect.orDie);

      const builds = () => (regions.now()?.world.towns ?? []).map((t) => F.buildsOfKind(t.kind));

      // Read the open order the loading dock sees. Looking at a sign never posts a new one.
      const totals = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ town: Schema.Int, goods: Schema.Int, received: Schema.Int }),
        execute: () => sql`
          SELECT town, sum(goods) AS goods, sum(received) AS received FROM (
            SELECT town, sum(counted) AS goods, 0 AS received FROM town_gifts GROUP BY town
            UNION ALL SELECT town, sum(sold), 0 FROM town_built GROUP BY town
            UNION ALL SELECT town, 0, received FROM post_received
          ) GROUP BY town
        `,
      });
      const notices = Effect.all([orders(null), totals(undefined)]).pipe(
        Effect.map(([rows, amounts]) => {
          const tradeTotals = new Map(amounts.map((r) => [r.town, r]));
          return (regions.now()?.world.towns ?? []).map((_t, town): CityOrder => {
            const amount = tradeTotals.get(town);
            const shared = postMarks(amount?.received ?? 0, (amount?.goods ?? 0) + (streetCredit.get(town) ?? 0));
            const open = openOf(rows, town)[0];
            if (!open) return { filled: 0, marks: shared };
            const { order, target } = offer(open);
            const goods = new Intl.ListFormat("en").format(
              Object.keys(order.want).map((name) => {
                const item = F.itemNamed(name);
                return item === null ? name : (F.ITEM_INFO[item]?.many ?? name);
              }),
            );
            return { filled: open.n - 1, marks: shared, goods, left: Math.max(0, target - open.others) };
          });
        }),
        Effect.orDie,
      );
      return TownOrders.of({ told, earned, keep, shown, marks, builds, notices });
    }),
  );
}
