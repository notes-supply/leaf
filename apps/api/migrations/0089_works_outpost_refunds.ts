import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";

// Only receipts that predate this migration count. The new second and third prices are also old prices.
// Keep both schedules here so a later price change cannot change what this migration pays.
export const outpostPrices = [
  [50_000, 15_000],
  [150_000, 50_000],
  [450_000, 150_000],
  [675_000, 225_000],
  [1_012_500, 337_500],
  [1_518_750, 506_250],
  [2_278_125, 759_375],
  [3_417_188, 1_139_063],
  [5_125_782, 1_708_595],
  [7_688_673, 2_562_893],
] as const;

// Follow a purchase through any account merges. A gate given up was paid for too.
export function outpostRefunds(
  purchases: readonly { player: string; paid: number }[],
  merges: readonly { previous: string; current: string }[],
) {
  const into = new Map(merges.map((m) => [m.previous, m.current]));
  const refunds = new Map<string, number>();
  for (const { player, paid } of purchases) {
    const price = outpostPrices.find(([before]) => before === paid);
    if (!price) throw new Error("Unknown outpost price");
    let owner = player;
    for (let next = into.get(owner); next !== undefined; next = into.get(owner)) owner = next;
    refunds.set(owner, (refunds.get(owner) ?? 0) + paid - price[1]);
  }
  return refunds;
}

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const now = yield* Clock.currentTimeMillis;
  yield* sql`
    CREATE TABLE works_outpost_refunds (
      player_id TEXT PRIMARY KEY,
      coins INTEGER NOT NULL CHECK (coins > 0),
      at INTEGER NOT NULL,
      told_at INTEGER
    ) STRICT
  `;
  const purchases = yield* sql<{ player: string; paid: number }>`
    SELECT player_id AS player, -amount AS paid FROM coin_entries
    WHERE game = 'works' AND reason = 'An outpost for the Works' AND amount < 0
  `;
  const merges = yield* sql<{ previous: string; current: string }>`
    SELECT from_id AS previous, into_id AS current FROM merges
  `;
  // The balance trigger credits the purse. As with other refunds these Coins are not earnings.
  for (const [player, amount] of outpostRefunds(purchases, merges)) {
    yield* sql`INSERT INTO works_outpost_refunds (player_id, coins, at) VALUES (${player}, ${amount}, ${now})`;
    yield* sql`
      INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
      VALUES (${player}, ${amount}, 'Outposts got cheaper', 'works', ${`works:outpost-refund:${player}`}, ${now}, 0)
    `;
  }
});
