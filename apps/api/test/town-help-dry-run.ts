/* https://github.com/notes-supply/leaf/blob/main/docs/yard-gate.md
// leaf-dry: play_state works_lands coin_entries town_gifts -> pending yards orders gifts built pickups records spent helpYards help routes carts goods cargo receipts paid
*/
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { townRefund } from "../migrations/0099_settle_town_help.ts";

const path = process.argv[2];
if (!path) throw new Error("Missing snapshot");
const db = new Database(path, { readonly: true });
const counts = db
  .query<Record<string, number>, []>(
    `
  SELECT (SELECT count(*) FROM (SELECT player_id,sum(help) AS awarded FROM town_gifts WHERE help>0 GROUP BY player_id) g
           LEFT JOIN play_state p ON p.player_id=g.player_id AND p.game='works'
           WHERE awarded > coalesce(json_extract(p.state,'$.townHelp.earned'),0)) AS pending,
         count(*) AS yards, count(json_type(state, '$.towns.orders')) AS orders,
         count(json_type(state, '$.gifts')) AS gifts, count(json_type(state, '$.built')) AS built,
         count(json_type(state, '$.townPickup')) AS pickups, count(json_type(state, '$.townHelp')) AS records,
         count(*) FILTER (WHERE json_extract(state,'$.townHelp.earned') = json_extract(state,'$.townHelp.used')) AS spent
  FROM play_state WHERE game = 'works'
`,
  )
  .get();
const paid = db
  .query<Record<string, number>, []>(
    "SELECT count(*) AS receipts, coalesce(sum(amount),0) AS paid FROM coin_entries WHERE key LIKE 'works:town-help:%' OR key LIKE 'works:town-carts:%'",
  )
  .get();
const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const sums = { helpYards: 0, help: 0, routes: 0, carts: 0, goods: 0, cargo: 0 };
for (const { state, routes } of db
  .query<{ state: string; routes: number }, []>(
    `
  SELECT state, (SELECT count(*) FROM json_each(state,'$.routes') r WHERE json_type(r.value,'$.town') IS NOT NULL) AS routes
  FROM play_state WHERE game = 'works' AND (routes > 0 OR json_type(state,'$.townHelp') IS NOT NULL)
`,
  )
  .iterate()) {
  const bodies = new Map(F.landsNamed(state).map((id) => [id, land.get(id)?.body ?? ""]));
  const refund = townRefund(state, bodies);
  sums.routes += routes;
  if (refund.help) sums.helpYards++;
  sums.help += refund.help;
  sums.carts += refund.carts;
  sums.goods += refund.goods;
  sums.cargo += refund.cargo;
}
db.close();
console.log(JSON.stringify({ ...counts, ...sums, ...paid }));
