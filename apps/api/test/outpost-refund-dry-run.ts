// leaf-dry: coin_entries merges world_outposts -> held purchases members first second third later paid refund credits credited
// Count all pre-cutover purchases, including gates since given up. Only totals leave the snapshot.
import { Database } from "bun:sqlite";

import { outpostPrices, outpostRefunds } from "../migrations/0088_works_outpost_refunds.ts";

const path = process.argv[2];
if (!path) throw new Error("Expected a snapshot path");
const db = new Database(path, { readonly: true });
// After rollout the first refund entry marks the cutover. Later purchases can share an old price.
const paidBack = db
  .query<{ first: number | null; n: number; coins: number }, []>(
    "SELECT min(id) AS first, count(*) AS n, coalesce(sum(amount), 0) AS coins FROM coin_entries WHERE game = 'works' AND reason = 'Outposts got cheaper'",
  )
  .get();
const purchases = db
  .query<{ player: string; paid: number }, [number]>(
    "SELECT player_id AS player, -amount AS paid FROM coin_entries WHERE game = 'works' AND reason = 'An outpost for the Works' AND amount < 0 AND id < ?",
  )
  .all(paidBack?.first ?? Number.MAX_SAFE_INTEGER);
const merges = db
  .query<{ previous: string; current: string }, []>("SELECT from_id AS previous, into_id AS current FROM merges")
  .all();
const refunds = outpostRefunds(purchases, merges);
const counts = outpostPrices.map(([price]) => purchases.filter((p) => p.paid === price).length);
console.log(
  JSON.stringify({
    held: db.query<{ n: number }, []>("SELECT count(*) AS n FROM world_outposts").get()?.n ?? 0,
    purchases: purchases.length,
    members: refunds.size,
    first: counts[0],
    second: counts[1],
    third: counts[2],
    later: counts.slice(3).reduce((a, b) => a + b, 0),
    paid: purchases.reduce((sum, p) => sum + p.paid, 0),
    refund: [...refunds.values()].reduce((a, b) => a + b, 0),
    credits: paidBack?.n ?? 0,
    credited: paidBack?.coins ?? 0,
  }),
);
