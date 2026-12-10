import { isLeaf, type Item, type ItemsData, type Kind, MAX_LEAF } from "@sequoia-leaf/core";
import { Effect, Schema } from "effect";
import { type SqlClient, SqlSchema } from "effect/sql";

import { RateSchema } from "../talk/data.ts";

const Name = /^[a-z0-9][a-z0-9-]{0,39}$/;
const Id = Schema.String.check(Schema.isPattern(Name));
const Words = (most: number) => Schema.String.check(Schema.isBetweenLength(1, most));
const Seconds = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 3600 }));
const When = Schema.String.check(
  Schema.makeFilter((at: string) => Number.isFinite(Date.parse(at)), {
    expected: "an ISO time, such as 2026-12-24T18:00:00Z",
  }),
);
const Price = Schema.Number.pipe(Schema.refine(isLeaf, { expected: `a whole number of Leaf, 1 to ${MAX_LEAF}` }));

const Base = {
  id: Id,
  name: Words(60),
  blurb: Words(300),
  price: Price,
  for: Schema.Literals(["everyone", "members"]),
  sold: Schema.NullOr(Schema.Struct({ from: Schema.optionalKey(When), until: Schema.optionalKey(When) })),
  uses: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10_000 }))),
};

const Look = { look: Id };

/** An item of a kind: the fields every item has, and its kind's own (`KindParams`). */
const kindOf = <K extends Kind, F extends Schema.Struct.Fields>(kind: K, fields: F) =>
  Schema.Struct({ ...Base, kind: Schema.Literal(kind), ...fields });

/** One item as staff write it and pages read it: the fields every item has, and its kind's own. */
export const ItemSchema: Schema.Codec<Item, unknown> = Schema.Union([
  kindOf("draw", {
    asks: Schema.Boolean,
    wait: Seconds,
    ...Look,
    lines: Schema.Array(
      Schema.Struct({ text: Words(200), weight: Schema.Finite.check(Schema.isGreaterThan(0)) }),
    ).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
  }),
  kindOf("burst", { wait: Seconds, fx: Id }),
  kindOf("plate", Look),
  kindOf("bubble", Look),
  kindOf("trail", Look),
]);

/** The `items` tuning as staff write it (`PUT /v1/game/admin/tuning/items`): the whole of it, every item, each id once. */
export const ItemsSchema: Schema.Codec<ItemsData, unknown> = Schema.Struct({
  room: RateSchema,
  items: Schema.Array(ItemSchema).check(
    Schema.isMaxLength(500),
    Schema.makeFilter((items: readonly Item[]) => {
      const seen = new Set<string>();
      for (const [i, item] of items.entries()) {
        if (seen.has(item.id)) return { path: [i, "id"], issue: `${item.id} is the id of an item before it` };
        seen.add(item.id);
      }
      return true;
    }),
  ),
});

/**
 * Refuses `items` data that would take an item somebody holds out of the data, or change its kind:
 * a held item can only go off sale (`sold: null`). Run in the write's transaction, so no purchase
 * lands between the check and the write.
 */
export const keepsHeld = (sql: SqlClient.SqlClient) => {
  const held = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ item: Schema.String, players: Schema.Int }),
    execute: () => sql`SELECT item_id AS item, count(*) AS players FROM item_holdings WHERE count > 0 GROUP BY item_id`,
  });
  return (next: ItemsData, was: ItemsData) =>
    Effect.gen(function* () {
      for (const { item, players } of yield* Effect.orDie(held(undefined))) {
        const now = next.items.find((i) => i.id === item);
        const before = was.items.find((i) => i.id === item);
        const whose = players === 1 ? "1 player holds it" : `${players} players hold it`;
        if (now === undefined)
          return yield* Effect.fail({
            field: "items",
            message: `${item}: ${whose}, so it stays; "sold": null takes it off sale`,
          });
        if (before !== undefined && before.kind !== now.kind) {
          const at = next.items.indexOf(now);
          return yield* Effect.fail({
            field: `items.${at}.kind`,
            message: `${item}: ${whose}, so it stays a ${before.kind}`,
          });
        }
      }
    });
};
