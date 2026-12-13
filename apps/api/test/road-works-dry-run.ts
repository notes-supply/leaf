// bun apps/api/test/road-works-dry-run.ts <database path>
// What the retired road upgrades (leaf#924, dark) left in production: rows in their two tables and the Coins given,
// read-only, counts only. Empty, migration 84 drops both tables.
// leaf-dry: road_coins road_goods -> coinRows goodsRows coins
import { Database } from "bun:sqlite";

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/road-works-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const one = (q: string): number => db.query<{ n: number | null }, []>(q).get()?.n ?? 0;
const counts = {
  coinRows: one("SELECT count(*) AS n FROM road_coins"),
  goodsRows: one("SELECT count(*) AS n FROM road_goods"),
  coins: one("SELECT coalesce(sum(coins), 0) AS n FROM road_coins"),
};
console.log(JSON.stringify(counts));
process.exit(counts.coinRows + counts.goodsRows === 0 ? 0 : 1);
