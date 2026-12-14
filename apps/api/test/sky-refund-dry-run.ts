// leaf-dry: play_state coin_entries merges -> members flights launches coins mismatches
// ./leaf gate HEAD --dry sky-refund. Reconcile every island flight with the ledger, including linked accounts.
import { Database } from "bun:sqlite";

import { nextFlight, readSky } from "@sequoia-leaf/factory/islands.ts";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";

const path = process.argv[2];
if (!path) throw new Error("Expected a snapshot path");
const db = new Database(path, { readonly: true });
const paid = new Map(
  db
    .query<{ player: string; flights: number; coins: number }, [string]>(
      `WITH RECURSIVE flights(player, amount) AS (
         SELECT player_id, -amount FROM coin_entries WHERE game = 'works' AND reason = ?
         UNION ALL SELECT m.into_id, f.amount FROM flights f JOIN merges m ON m.from_id = f.player
       )
       SELECT player, count(*) AS flights, sum(amount) AS coins FROM flights
       WHERE NOT EXISTS (SELECT 1 FROM merges WHERE from_id = player) GROUP BY player`,
    )
    .all(REASON.sky)
    .map((row) => [row.player, row]),
);
const counts = { members: 0, flights: 0, launches: 0, coins: 0, mismatches: 0 };
const yards = db.query<{ player: string; sky: string; spent: number }, []>(
  `SELECT player_id AS player, json_extract(state, '$.sky') AS sky,
          coalesce(json_extract(state, '$.launches.spent.any'), 0) AS spent
   FROM play_state WHERE game = 'works' AND json_type(state, '$.sky') IS NOT NULL`,
);
for (const { player, sky, spent } of yards.iterate()) {
  const saved = readSky(JSON.parse(sky));
  if (!saved) throw new Error("Unreadable island record");
  const flights = saved.flights.length;
  let coins = 0;
  let launches = 0;
  for (let n = 0; n < flights; n++) {
    const flight = nextFlight(n);
    coins += flight.price;
    launches += flight.launches;
  }
  const bill = paid.get(player);
  if (bill?.flights !== flights || bill.coins !== coins || spent < launches) counts.mismatches++;
  paid.delete(player);
  counts.members++;
  counts.flights += flights;
  counts.launches += launches;
  counts.coins += coins;
}
counts.mismatches += paid.size;
console.log(JSON.stringify(counts));
if (counts.mismatches) process.exitCode = 1;
