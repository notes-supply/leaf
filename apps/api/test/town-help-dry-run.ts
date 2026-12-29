/* https://github.com/notes-supply/leaf/blob/main/docs/yard-gate.md
// leaf-dry: play_state coin_entries -> yards orders gifts built pickups help owed coins receipts paid
*/
import { Database } from "bun:sqlite";

const path = process.argv[2];
if (!path) throw new Error("Missing snapshot");
const db = new Database(path, { readonly: true });
const counts = db
  .query(
    `
  WITH yards AS (
    SELECT state, json_extract(state, '$.townHelp.earned') - json_extract(state, '$.townHelp.used') AS left,
           c.amount AS paid
    FROM play_state p LEFT JOIN coin_entries c ON c.key = 'works:town-help:' || p.player_id
    WHERE p.game = 'works'
  )
  SELECT count(*) AS yards, count(json_type(state, '$.towns.orders')) AS orders,
         count(json_type(state, '$.gifts')) AS gifts, count(json_type(state, '$.built')) AS built,
         count(json_type(state, '$.townPickup')) AS pickups, count(left) AS help,
         count(*) FILTER (WHERE left > 0 AND paid IS NULL) AS owed,
         coalesce(sum((left + 9) / 10) FILTER (WHERE left > 0 AND paid IS NULL), 0) AS coins,
         count(paid) AS receipts, coalesce(sum(paid), 0) AS paid
  FROM yards
`,
  )
  .get();
db.close();
console.log(JSON.stringify(counts));
