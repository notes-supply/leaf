// leaf-dry: play_state works_lands merges coin_entries works_land_refunds works_flat_land_refunds -> read unreadable bought open paid previous baseline owing total most discount
// Reprice only home plots, never the land of an outpost. Count money due after both earlier refunds.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { owed, PLOT_REASONS } from "../src/world/land-refund.ts";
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

const tally = {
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

  if (!paid.has(player)) continue;
  const spent = paid.get(player) ?? 0;
  paid.delete(player);
  const returned = back.get(player) ?? 0;
  tally.bought++;
  tally.paid += spent;
  tally.previous += returned;
  const all = F.landCost(y);
  const eligible = y.plots.filter(id => (y.land.plots[id]?.step ?? 0)>=3);
  const home = F.ownedCost(y.land, eligible);
  const discount = Math.floor((Math.min(home, 5_000_000) * 9) / 10);
  tally.discount += discount;
  tally.baseline += owed(spent, returned, all);
  const due = Math.min(discount, owed(spent, returned, all - discount));
  if (!due) continue;
  tally.owing++;
  tally.total += due;
  tally.most = Math.max(tally.most, due);
}
tally.open = paid.size;
console.log(JSON.stringify(tally));
if (tally.unreadable || tally.open) process.exitCode = 1;
