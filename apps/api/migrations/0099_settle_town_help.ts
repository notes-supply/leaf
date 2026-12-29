import * as F from "@sequoia-leaf/factory";
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../src/play/coins.ts";
import { PlayerUuid } from "../src/wire.ts";
import { landsOf } from "../src/world/land.ts";

const Counts = Schema.Record(Schema.String, Schema.Natural);
const Order = Schema.Struct({
  n: Schema.Natural,
  want: Counts,
  cap: Counts,
  limit: Schema.optionalKey(Schema.Natural),
  last: Schema.Array(Schema.String),
});
const legacy = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      townHelp: Schema.optionalKey(Schema.Struct({ earned: Schema.Natural, used: Schema.Natural })),
      towns: Schema.optionalKey(
        Schema.Struct({
          orders: Schema.optionalKey(Schema.Array(Schema.NullOr(Order))),
          builds: Schema.optionalKey(Schema.Array(Schema.Array(Schema.String))),
        }),
      ),
      gifts: Schema.optionalKey(Schema.Array(Schema.Struct({ town: Schema.Natural, n: Schema.Natural, gave: Counts }))),
      routes: Schema.optionalKey(
        Schema.Array(
          Schema.Struct({
            town: Schema.optionalKey(Schema.Natural),
            carts: Schema.Natural,
            queues: Schema.Record(Schema.String, Schema.String),
          }),
        ),
      ),
    }),
  ),
);

export function townRefund(text: string, bodies: ReadonlyMap<string, string>) {
  const { townHelp, towns, gifts, routes } = legacy(text);
  const help = townHelp ? Math.ceil((townHelp.earned - townHelp.used) / 10) : 0;
  let carts = 0;
  let goods = 0;
  let freight = 0;
  const given = new Map<number, Record<string, number>>();
  if (routes?.some((r) => r.town !== undefined)) {
    const yard = F.decode(text, landsOf(text, bodies));
    if (!yard) throw Error("Cannot value the cargo of an unreadable yard");
    const tier = yard.open.tier;
    for (const { town, carts: count, queues } of routes) {
      if (town === undefined) continue;
      for (let i = F.CARTS_FIRST; i < count; i++) {
        const price = F.cartPrice(i);
        if (price === null) throw Error("Unknown cart price");
        carts += price;
      }
      const order = towns?.orders?.[town];
      const gave = given.get(town) ?? { ...gifts?.find((g) => g.town === town && g.n === order?.n)?.gave };
      given.set(town, gave);
      let total = Object.values(gave).reduce((a, b) => a + b, 0);
      const queue = (i: number) => Uint8Array.fromBase64(queues[String(i)] ?? "");
      const loads = new Set([...queue(F.CARTS_MOST + 2)].map((c) => c + 1));
      for (let i = 1; i <= count; i++) loads.add(i);
      loads.add(F.WAITING);
      for (const i of loads)
        for (const item of queue(i)) {
          if (!F.isItem(item)) throw Error("Unknown cargo");
          goods++;
          const name = F.itemName(item);
          const wanted = !!order?.want[name];
          const left = order?.limit === undefined ? (order?.cap[name] ?? 0) - (gave[name] ?? 0) : order.limit - total;
          if (wanted && left > 0) {
            gave[name] = (gave[name] ?? 0) + 1;
            total++;
            freight += F.MILLI;
            continue;
          }
          const load = F.loadHolds(item);
          const each = F.arrivalOf(load?.thing ?? item, tier);
          const rate = towns?.builds?.[town]?.includes(name)
            ? 2 * each
            : !order || wanted || order.last.includes(name)
              ? each
              : Math.floor(each / 2);
          freight += (load?.n ?? 1) * rate;
        }
    }
  }
  return { help, carts, goods, cargo: Math.ceil(freight / F.MILLI) };
}

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const coins = yield* Coins;
  const now = yield* Clock.currentTimeMillis;
  const refunds = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ player: PlayerUuid, state: Schema.String }),
    execute: () => sql`
      SELECT player_id AS player, state FROM play_state
      WHERE game = 'works' AND json_valid(state) AND
       (json_type(state, '$.townHelp') IS NOT NULL OR EXISTS (
          SELECT 1 FROM json_each(state, '$.routes') r WHERE json_type(r.value, '$.town') IS NOT NULL
       ))
    `,
  })();
  for (const { player, state } of refunds) {
    const bodies = new Map<string, string>();
    for (const id of F.landsNamed(state)) {
      const [land] = yield* sql<{ body: string }>`SELECT body FROM works_lands WHERE id = ${id}`;
      if (land) bodies.set(id, land.body);
    }
    const { help, carts, cargo } = townRefund(state, bodies);
    if (help)
      yield* coins.post(
        player,
        {
          amount: help,
          reason: "Unused town help in the Works",
          game: "works",
          key: `works:town-help:${player}`,
          free: true,
        },
        now,
      );
    if (carts + cargo)
      yield* coins.post(
        player,
        {
          amount: carts + cargo,
          reason: "Town carts and cargo in the Works",
          game: "works",
          key: `works:town-carts:${player}`,
          free: true,
        },
        now,
      );
  }
}).pipe(Effect.provide(Coins.layer));
