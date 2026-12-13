// bun apps/api/test/land-refund-dry-run.ts <database path>
// What the second land refund (13-12, the lead: land stops rising at step 10) would give, on a database opened read-only:
// nothing is written, and only numbers are said (no player, no name, no id). A yard is a player's Works: its home and its
// outposts. What it paid for land is the ledger's (`coin_entries`, `PLOT_REASONS`, as paid out; entries of a player merged
// into another count for the one their yard went to); what the first refund paid back is its row (`works_land_refunds`).
// What the same land costs now is every plot it owns bought from none under the new rule (`F.landCost`). It is owed what
// it paid, less what came back, above that (`owed`, `src/world/land-refund.ts`, which pays it). A yard whose second refund
// is settled already is counted apart. Beside it, each yard's cheapest plot for sale at home, under the old rule (8% per
// 500,000 for ever) and the new, one line a yard, sorted, with no ids.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { owed, PLOT_REASONS } from "../src/world/land-refund.ts";
import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/land-refund-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });

/** The rule before 13-12: 8% a step for ever (`RISE` without `steps`), as `land.ts` had it. */
function oldRisenTo(n: number): number {
  const step = (r: number): number => Math.floor((r * F.RISE.percent) / 100);
  let [r, sum] = [1000, 0];
  const whole = Math.floor(n);
  for (let k = 0; k < whole; k++) {
    sum += r + step(r) / 2;
    r += step(r);
  }
  const f = n - whole;
  return sum + r * f + (step(r) * f * f) / 2;
}
const oldRisen = (base: number, worth: number): number =>
  Math.floor(
    (F.RISE.worth * (oldRisenTo((worth + base) / F.RISE.worth) - oldRisenTo(worth / F.RISE.worth))) / 1_000_000,
  ) * 1000;

/** The cheapest plot for sale at a yard's home, under the old rule and the new; null where none is for sale. */
function cheapestNext(y: F.Yard): { before: number; after: number } | null {
  const worth = F.risingWorth(y);
  let best: { before: number; after: number } | null = null;
  for (const p of y.land.plots) {
    if (F.plotState(y, p.plot).state !== "for sale") continue;
    const after = F.plotPrice(y, p.plot);
    const before = F.rises(p) ? oldRisen(F.basePrice(y.land, p), worth) : after;
    if (best === null || after < best.after || (after === best.after && before < best.before)) best = { before, after };
  }
  return best;
}

const tableHas = (name: string): boolean =>
  db
    .query<{ n: number }, [string]>("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name)?.n === 1;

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
if (tableHas("works_land_refunds"))
  for (const r of db
    .query<{ player: string; coins: number }, []>("SELECT player_id AS player, coins FROM works_land_refunds")
    .iterate())
    add(back, owner(r.player), r.coins);
const settled = new Set<string>(
  tableHas("works_flat_land_refunds")
    ? db
        .query<{ player: string }, []>("SELECT player_id AS player FROM works_flat_land_refunds")
        .all()
        .map((r) => owner(r.player))
    : [],
);

const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

const tally = { read: 0, unreadable: 0, bought: 0, settled: 0, owed: 0, sum: 0, most: 0, under1000: 0 };
const next: { before: number; after: number }[] = [];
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
  const n = cheapestNext(y);
  if (n !== null) next.push(n);
  if (!paid.has(player)) continue;
  tally.bought++;
  if (settled.has(player)) {
    tally.settled++;
    continue;
  }
  const due = owed(paid.get(player) ?? 0, back.get(player) ?? 0, F.landCost(y));
  if (due === 0) continue;
  tally.owed++;
  tally.sum += due;
  tally.most = Math.max(tally.most, due);
  if (due < 1000) tally.under1000++;
}

const fmt = (n: number): string => Math.round(n).toLocaleString("en-US");
console.log(
  `yards read: ${tally.read}; unreadable (wait till they read): ${tally.unreadable}; bought land: ${tally.bought}; second refund settled already: ${tally.settled}`,
);
console.log(
  `yards owed: ${tally.owed} (${tally.under1000} of them under 1,000 Coins); sum owed: ${fmt(tally.sum)} Coins; largest single refund: ${fmt(tally.most)} Coins`,
);
const sorted = next.toSorted((a, b) => a.before - b.before || a.after - b.after);
console.log(
  `cheapest plot for sale at home, old rule -> new, one line a yard with one for sale (${sorted.length}); cheaper ${sorted.filter((s) => s.after < s.before).length}, dearer ${sorted.filter((s) => s.after > s.before).length}:`,
);
for (const s of sorted) console.log(`  ${fmt(s.before)} -> ${fmt(s.after)}`);
