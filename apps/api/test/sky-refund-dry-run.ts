// leaf-dry: play_state coin_entries merges works_sky_refunds? -> members flights launches coins refundedMembers refundedLaunches refundedCoins mismatches
// ./leaf gate HEAD --dry sky-refund. Reconcile every island flight with the ledger, including linked accounts.
import { Database } from "bun:sqlite";

import { readSky, skyRefund } from "@sequoia-leaf/factory/islands.ts";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";
import { levelsCost } from "@sequoia-leaf/factory/tracks.ts";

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
const migrated = db.query("SELECT 1 FROM sqlite_master WHERE name = 'works_sky_refunds'").get() !== null;
const refunded = new Map<string, { coins: number; launches: number }>();
if (migrated) {
  const receipts = db.query<{ player: string; coins: number; launches: number }, []>(
    `SELECT r.player_id AS player, sum(e.amount) AS coins, sum(r.launches) AS launches
     FROM works_sky_refunds r JOIN coin_entries e ON e.key = r.entry
     WHERE e.game = 'works' AND e.earned = 0 GROUP BY r.player_id`,
  );
  for (const receipt of receipts.iterate()) refunded.set(receipt.player, receipt);
}
const counts = {
  members: 0,
  flights: 0,
  launches: 0,
  coins: 0,
  refundedMembers: refunded.size,
  refundedLaunches: 0,
  refundedCoins: 0,
  mismatches: 0,
};
for (const receipt of refunded.values()) {
  counts.refundedLaunches += receipt.launches;
  counts.refundedCoins += receipt.coins;
}
const yards = db.query<{ player: string; sky: string; spent: number; crates: number }, []>(
  `SELECT player_id AS player, json_extract(state, '$.sky') AS sky,
          coalesce(json_extract(state, '$.launches.spent.any'), 0) AS spent,
          coalesce(json_extract(state, '$.launches.levels.crates'), 0) AS crates
   FROM play_state WHERE game = 'works' AND json_type(state, '$.sky') IS NOT NULL`,
);
for (const { player, sky, spent, crates } of yards.iterate()) {
  const saved = readSky(JSON.parse(sky));
  if (!saved) throw new Error("Unreadable island record");
  const flights = saved.flights.length;
  const { coins, launches } = skyRefund(flights);
  const bill = paid.get(player);
  const receipt = refunded.get(player);
  if (
    bill?.flights !== flights ||
    bill.coins !== coins ||
    spent !== levelsCost(crates) + (migrated ? 0 : launches) ||
    (migrated && (receipt?.coins !== coins || receipt.launches !== launches))
  )
    counts.mismatches++;
  paid.delete(player);
  refunded.delete(player);
  counts.members++;
  counts.flights += flights;
  counts.launches += launches;
  counts.coins += coins;
}
counts.mismatches += paid.size + refunded.size;
console.log(JSON.stringify(counts));
if (counts.mismatches) process.exitCode = 1;
