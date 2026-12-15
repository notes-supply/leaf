// leaf-dry: town_orders town_gifts town_built post_received -> towns marks goods receipts help partial missing
// Replay the migration on anonymous amounts in memory. Compare each street and its
// partial load with the old rules, and each grant with the untouched receipt.
import { Database } from "bun:sqlite";

import { SqliteClient } from "@effect/sql-sqlite-bun";
import { postGoods, postMarks } from "@sequoia-leaf/core";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import streetStart from "../migrations/0094_town_street.ts";

const path = process.argv[2];
if (!path) throw new Error("Missing snapshot");
const db = new Database(path, { readonly: true });
const streets = db
  .query<{ town: number; sold: number; orders: number; letters: number; filled: number }, []>(
    `
  SELECT DISTINCT o.town,
    (SELECT coalesce(sum(sold),0) FROM town_built WHERE town=o.town) AS sold,
    (SELECT coalesce(sum(counted),0) FROM town_gifts WHERE town=o.town) AS orders,
    coalesce((SELECT received FROM post_received WHERE town=o.town),0) AS letters,
    (SELECT count(filled_at) FROM town_orders WHERE town=o.town) AS filled
  FROM town_orders o`,
  )
  .all();
const gifts = db
  .query<{ town: number; counted: number; help: number }, []>(
    "SELECT town, counted, help FROM town_gifts ORDER BY town, n",
  )
  .all();
db.close();
const totals = { towns: streets.length, marks: 0, goods: 0, receipts: gifts.length, help: 0, partial: 0, missing: 0 };
const check = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE town_built (town INTEGER, sold INTEGER)`;
  yield* sql`CREATE TABLE town_gifts (town INTEGER, counted INTEGER, help INTEGER)`;
  yield* sql`CREATE TABLE town_orders (town INTEGER, filled_at INTEGER)`;
  for (const town of streets) {
    yield* sql`INSERT INTO town_built VALUES (${town.town}, ${town.sold})`;
    for (let i = 0; i < town.filled; i++) yield* sql`INSERT INTO town_orders VALUES (${town.town}, 1)`;
  }
  for (const gift of gifts) yield* sql`INSERT INTO town_gifts ${sql.insert(gift)}`;
  yield* streetStart;
  const starts = yield* sql<{
    town: number;
    goods: number;
    marks: number;
  }>`SELECT town, goods, marks FROM town_street_start`;
  for (const t of streets) {
    const start = starts.find((s) => s.town === t.town);
    const goods = t.sold + t.orders;
    const marks = Math.floor(goods / 10) + 9 * t.filled;
    totals.goods += goods;
    totals.marks += marks + t.letters;
    totals.partial += goods % 10;
    if (
      !start ||
      start.goods !== goods - (goods % 10) ||
      postMarks(t.letters, goods - start.goods + postGoods(start.marks)) !== marks + t.letters
    )
      totals.missing++;
  }
  const after = yield* sql<{ help: number; counted: number }>`SELECT help, counted FROM town_gifts ORDER BY rowid`;
  for (const [i, g] of gifts.entries()) {
    totals.help += g.help;
    if (after[i]?.help !== g.help || after[i]?.counted !== g.counted) totals.missing++;
  }
});
await Effect.runPromise(check.pipe(Effect.provide(SqliteClient.layer({ filename: ":memory:" }))));
console.log(JSON.stringify(totals));
if (totals.missing) process.exitCode = 1;
