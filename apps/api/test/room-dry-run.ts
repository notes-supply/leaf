// leaf-dry: play_state works_lands merges coin_entries works_land_refunds works_flat_land_refunds works_room_refunds? -> read unreadable bought open paid previous baseline owing total most discount settled changed cheaper wrong
// Reprice only home plots, never the land of an outpost. Count money due after both earlier refunds.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { owed, PLOT_REASONS, roomOwed } from "../src/world/land-refund.ts";
import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/room-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });

/** Where each player's yard went: a merged player's into the one it was merged into, followed to the end. */
const into = new Map(
  db
    .query<{ from: string; into: string }, []>("SELECT from_id AS 'from', into_id AS 'into' FROM merges ORDER BY id")
    .all()
    .map((m) => [m.from, m.into]),
);
const owner = (player: string): string => {
  let p = player;
  for (let k = 0; k < 64 && into.has(p); k++) p = into.get(p) ?? p;
  return p;
};

const add = (m: Map<string, number>, k: string, n: number): void => void m.set(k, (m.get(k) ?? 0) + n);
const paid = new Map<string, number>();
const [reasonA, reasonB] = PLOT_REASONS;
for (const e of db
  .query<{ player: string; amount: number }, [string, string]>(
    "SELECT player_id AS player, amount FROM coin_entries WHERE reason IN (?, ?)",
  )
  .iterate(reasonA, reasonB))
  add(paid, owner(e.player), -e.amount);
const back = new Map<string, number>();

for (const r of db
  .query<{ player: string; coins: number }, []>(
    "SELECT player_id AS player, coins FROM works_land_refunds UNION ALL SELECT player_id AS player, coins FROM works_flat_land_refunds",
  )
  .iterate())
  add(back, owner(r.player), r.coins);
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

const settled = new Set(
  db.query("SELECT name FROM sqlite_master WHERE name='works_room_refunds'").get()
    ? db
        .query<{ player: string }, []>("SELECT player_id AS player FROM works_room_refunds")
        .all()
        .map((row) => owner(row.player))
    : [],
);
const tally = {
  changed: 0,
  cheaper: 0,
  wrong: 0,
  settled: 0,
  read: 0,
  unreadable: 0,
  bought: 0,
  open: 0,
  paid: 0,
  previous: 0,
  baseline: 0,
  owing: 0,
  total: 0,
  most: 0,
  discount: 0,
};
for (const { player, state } of db
  .query<{ player: string; state: string }, []>(
    "SELECT player_id AS player, state FROM play_state WHERE game = 'works'",
  )
  .iterate()) {
  const y = F.decode(state, landsOf(state, bodies(state)));
  if (y === null) {
    tally.unreadable++;
    continue;
  }
  tally.read++;
  // Check every quote in the hour comparison. Only the price column of the home land may fall.
  const left = 4_500_000 - F.homeSaving(y);
  const before = tally.cheaper;
  for (const place of [y, ...y.outposts]) {
    for (const p of place.land.plots) {
      const was = F.fullPlotPrice(place, p.plot);
      const now = F.plotPrice(place, p.plot);
      const cut = place === y && p.step >= 3 ? Math.min(left, Math.floor(was * 0.9)) : 0;
      if (now < was) tally.cheaper++;
      if (now !== was - cut) tally.wrong++;
    }
  }
  if (tally.cheaper > before) tally.changed++;

  if (!paid.has(player)) continue;
  const spent = paid.get(player) ?? 0;
  paid.delete(player);
  const returned = back.get(player) ?? 0;
  tally.bought++;
  tally.paid += spent;
  tally.previous += returned;
  if (settled.has(player)) {
    tally.settled++;
    continue;
  }
  const all = F.fullLandCost(y);
  tally.discount += F.homeSaving(y);
  tally.baseline += owed(spent, returned, all);
  const due = roomOwed(y, spent, returned);
  if (!due) continue;
  tally.owing++;
  tally.total += due;
  tally.most = Math.max(tally.most, due);
}
tally.open = paid.size;
console.log(JSON.stringify(tally));
if (tally.unreadable || tally.open || tally.wrong) process.exitCode = 1;
