import {
  heldAfter,
  holds,
  type Item,
  type NotBought,
  notBought,
  type PlayerId,
  type Slot,
  slotOf,
  SLOTS,
} from "@sequoia-leaf/core";
import { Clock, Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlError, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { Ledger } from "../ledger/store.ts";
import { Tuning } from "../tuning/tuning.ts";
import { PlayerUuid } from "../wire.ts";

/** A player's holding of an item: the charges left (1 for an item kept for good), and the purchases made. */
export interface Holding {
  readonly item: string;
  readonly count: number;
  readonly bought: number;
}

/** A purchase, made now or before: the Leaf it took, and the holding after it. */
export interface Bought {
  readonly n: number;
  readonly paid: number;
  readonly holding: Holding;
}

/** Why a purchase was not made: the rules' reasons, or an `n` that is neither made already nor the next. */
export type NotBuying = NotBought | "not_next";

export type NotWorn = "not_held" | "wrong_slot";

/** The ledger key of a player's `n`th purchase of an item: a retry of it names the same purchase. */
export const purchaseKey = (player: PlayerId, item: string, n: number): string => `item:${player}:${item}:${n}`;

const HoldingRow = Schema.Struct({ item: Schema.String, count: Schema.Int, bought: Schema.Int });
const WornRow = Schema.Struct({ playerId: PlayerUuid, slot: Schema.Literals(SLOTS), item: Schema.String });

/**
 * What players hold and wear (`item_holdings`, `item_worn`). What is worn is held in memory too, so
 * the live rooms read it in the socket's turn. A purchase is one transaction: the ledger spend and
 * the holding.
 */
export class Items extends Context.Service<
  Items,
  {
    /** What a player wears, one item a slot, in `SLOTS` order. */
    readonly wornOf: (player: PlayerId) => readonly string[];
    readonly holdings: (player: PlayerId) => Effect.Effect<readonly Holding[]>;
    /** A player's `n`th purchase of an item: a retry of one made answers it again and changes nothing. */
    readonly buy: (player: PlayerId, guest: boolean, item: string, n: number) => Effect.Effect<Bought, NotBuying>;
    /** Wears a held item in its slot, or takes off what is there: what they wear after. */
    readonly wear: (player: PlayerId, slot: Slot, item: string | null) => Effect.Effect<readonly string[], NotWorn>;
    /** Gives an item as a purchase would, without the Leaf or a purchase counted. */
    readonly grant: (player: PlayerId, item: string) => Effect.Effect<Holding, "no_such_item">;
    /** One use of an item: false when they hold none of it; one charge less when it has charges. */
    readonly spend: (player: PlayerId, item: Item, at: number) => Effect.Effect<boolean>;
  }
>()("leaf/Items") {
  static readonly layer = Layer.effect(
    Items,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const tuning = yield* Tuning;
      const ledger = yield* Ledger;
      const { gameLeafSpending } = yield* AppConfig;
      const worn = new Map<PlayerId, ReadonlyMap<Slot, string>>();

      const allWorn = SqlSchema.findAll({
        Request: Schema.Void,
        Result: WornRow,
        execute: () => sql`SELECT player_id AS playerId, slot, item_id AS item FROM item_worn`,
      });
      for (const row of yield* Effect.orDie(allWorn(undefined)))
        worn.set(row.playerId, new Map([...(worn.get(row.playerId) ?? []), [row.slot, row.item]]));

      const wornOf = (player: PlayerId): readonly string[] => {
        const mine = worn.get(player);
        return mine === undefined ? [] : SLOTS.flatMap((slot) => mine.get(slot) ?? []);
      };

      const holdingOf = SqlSchema.findOneOption({
        Request: Schema.Struct({ player: Schema.String, item: Schema.String }),
        Result: HoldingRow,
        execute: ({ player, item }) => sql`
          SELECT item_id AS item, count, bought FROM item_holdings WHERE player_id = ${player} AND item_id = ${item}
        `,
      });
      const holding = (player: PlayerId, item: string) =>
        Effect.map(
          Effect.orDie(holdingOf({ player, item })),
          Option.getOrElse((): Holding => ({ item, count: 0, bought: 0 })),
        );
      const allHeld = SqlSchema.findAll({
        Request: Schema.String,
        Result: HoldingRow,
        execute: (player) => sql`
          SELECT item_id AS item, count, bought FROM item_holdings WHERE player_id = ${player} ORDER BY item_id
        `,
      });
      const keep = (player: PlayerId, h: Holding, at: number) => sql`
        INSERT INTO item_holdings (player_id, item_id, count, bought, at)
        VALUES (${player}, ${h.item}, ${h.count}, ${h.bought}, ${at})
        ON CONFLICT (player_id, item_id) DO UPDATE SET count = excluded.count, bought = excluded.bought, at = excluded.at
      `;
      const itemNamed = (id: string): Item | undefined => tuning.items().items.find((i) => i.id === id);

      // The data is read inside the transaction, after a staff write's: an item they take out is not bought after.
      const buy = (player: PlayerId, guest: boolean, id: string, n: number) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis;
          return yield* sql.withTransaction(
            Effect.gen(function* () {
              const was = yield* holding(player, id);
              const key = purchaseKey(player, id, n);
              if (n >= 1 && n <= was.bought) {
                const made = yield* ledger.entry(key);
                if (Option.isSome(made)) return { n, paid: -made.value.balanceDelta, holding: was };
              }
              if (n !== was.bought + 1) return yield* Effect.fail<NotBuying>("not_next");
              const item = itemNamed(id);
              const { balance } = yield* ledger.account(player);
              const no = notBought(item, at, { spending: gameLeafSpending, guest, holds: was.count, balance });
              if (no !== null || item === undefined) return yield* Effect.fail<NotBuying>(no ?? "no_such_item");
              const posted = yield* ledger.post(
                {
                  kind: "spend",
                  playerId: player,
                  amount: item.price,
                  sink: "shop",
                  idempotencyKey: key,
                  memo: item.name,
                },
                at,
              );
              if (posted.status === "rejected" && posted.reason === "insufficient_leaf")
                return yield* Effect.fail<NotBuying>("not_enough_leaf");
              if (posted.status !== "posted") return yield* Effect.die(new Error(`The ledger already had ${key}`));
              const after: Holding = { item: id, count: heldAfter(item, was.count), bought: n };
              yield* keep(player, after, at);
              return { n, paid: item.price, holding: after };
            }),
          );
        }).pipe(Effect.catchIf(SqlError.isSqlError, Effect.die));

      const wear = (player: PlayerId, slot: Slot, id: string | null) =>
        Effect.gen(function* () {
          return yield* sql.withTransaction(
            Effect.gen(function* () {
              const mine = new Map(worn.get(player));
              if (id === null) {
                yield* sql`DELETE FROM item_worn WHERE player_id = ${player} AND slot = ${slot}`;
                mine.delete(slot);
              } else {
                const item = itemNamed(id);
                if (item === undefined || !holds((yield* holding(player, id)).count))
                  return yield* Effect.fail<NotWorn>("not_held");
                if (slotOf(item) !== slot) return yield* Effect.fail<NotWorn>("wrong_slot");
                yield* sql`
                  INSERT INTO item_worn (player_id, slot, item_id) VALUES (${player}, ${slot}, ${id})
                  ON CONFLICT (player_id, slot) DO UPDATE SET item_id = excluded.item_id
                `;
                mine.set(slot, id);
              }
              // Set within the transaction, so two wears of one player's land in memory in the order they were written.
              if (mine.size === 0) worn.delete(player);
              else worn.set(player, mine);
              return wornOf(player);
            }),
          );
        }).pipe(Effect.catchIf(SqlError.isSqlError, Effect.die));

      const grant = (player: PlayerId, id: string) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis;
          return yield* sql.withTransaction(
            Effect.gen(function* () {
              const item = itemNamed(id);
              if (item === undefined) return yield* Effect.fail<"no_such_item">("no_such_item");
              const was = yield* holding(player, id);
              const after: Holding = { ...was, count: heldAfter(item, was.count) };
              yield* keep(player, after, at);
              return after;
            }),
          );
        }).pipe(Effect.catchIf(SqlError.isSqlError, Effect.die));

      const spend = (player: PlayerId, item: Item, at: number) =>
        Effect.orDie(
          item.uses === null
            ? sql`SELECT 1 FROM item_holdings WHERE player_id = ${player} AND item_id = ${item.id} AND count > 0`
            : sql`
                UPDATE item_holdings SET count = count - 1, at = ${at}
                WHERE player_id = ${player} AND item_id = ${item.id} AND count > 0
                RETURNING count
              `,
        ).pipe(Effect.map((rows) => rows.length > 0));

      return Items.of({
        wornOf,
        holdings: (player) => Effect.orDie(allHeld(player)),
        buy,
        wear,
        grant,
        spend,
      });
    }),
  );
}
