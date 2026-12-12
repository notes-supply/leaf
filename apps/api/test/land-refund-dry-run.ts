// bun apps/api/test/land-refund-dry-run.ts <database path>
// What the one-time land refund (12-12, the lead) would give, on a database opened read-only: nothing is written, and
// only numbers are said (no player, no name, no id). A yard is a player's Works: its home and its outposts. What it paid
// for land is the ledger's (`coin_entries`, `PLOT_REASONS`, as paid out; entries of a player merged into another count
// for the one their yard went to). What the same land costs today is every plot it owns now bought from none under
// today's rule (`F.landCost`), in the order it owns them; the other order is said beside it. It is owed what it paid above
// that (`owed`, `src/world/land-refund.ts`, which pays it); and what the refund pays, counting only purchases before
// leaf#749 was live, is said on its own line. Felling, clearing and taking an outpost are not land and are left out (an
// outpost's plots are). Matching purchases to plots reads `activity` (`works_plot`, kept 180 days, at most 1,000 a player a day), which names each plot and its price.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";

import { owed, PLOT_REASONS, RISE_BY_WORTH } from "../src/world/land-refund.ts";
import { landsOf } from "../src/world/land.ts";

/** A plot's id with what a re-lay kept it apart by taken off (`relaidId`, `offerId` in `packages/country`). */
const baseId = (id: string): string => id.replace(/^(?:[rn]-)+/, "");

/** The plots a yard owns that had a price, by base id: what a purchase on the ledger should match. */
const pricedOwned = (y: F.Yard): string[] =>
  [y, ...y.outposts].flatMap((place) =>
    place.plots.flatMap((id) => {
      const p = place.land.plots[id];
      return p !== undefined && F.plotWorth(p) > 0 ? [baseId(p.id)] : [];
    }),
  );
/** What a yard's owned land costs today: in the order it owns it (`landCost`), and the other way round. */
const costToday = (y: F.Yard): { owned: number; reversed: number } => ({
  owned: F.landCost(y),
  reversed: [y, ...y.outposts].reduce((n, p) => n + F.ownedCost(p.land, p.plots.toReversed()), 0),
});

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/land-refund-dry-run.ts <database path>");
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
const merged = new Set<string>();

/** Coins paid for land, earned in the Works and held, and each plot purchase on the ledger, by owner. */
const paid = new Map<string, number>();
/** What it paid before leaf#749 merged (`RISE_BY_WORTH`): what the refund counts. */
const paidBefore = new Map<string, number>();
const purchases = new Map<string, number>();
const add = (m: Map<string, number>, k: string, n: number): void => void m.set(k, (m.get(k) ?? 0) + n);
const [reasonA, reasonB] = PLOT_REASONS;
const entries = db
  .query<{ player: string; amount: number; game: string | null; at: number; reason: string }, [string, string]>(
    "SELECT player_id AS player, amount, game, at, reason FROM coin_entries WHERE reason IN (?, ?)",
  )
  .all(reasonA, reasonB);
// The second design (#113) merged 2026-11-23 11:29:55 UTC: a yard of the first was brought over then (`fromFirst`), each
// plot its tier did not sell yet paid back into its till, as Coins earned, not as a plot.
const SECOND_DESIGN = Date.UTC(2026, 10, 23, 11, 29, 55);
const first = { entries: 0, players: new Set<string>(), coins: 0 };
const ledger = { entries: 0, coins: 0, legacy: 0, notWorks: 0, refunds: 0 };
for (const e of entries) {
  const o = owner(e.player);
  if (o !== e.player) merged.add(o);
  ledger.entries++;
  ledger.coins += -e.amount;
  if (e.reason !== reasonA) ledger.legacy++;
  if (e.game !== "works") ledger.notWorks++;
  if (e.amount > 0) ledger.refunds++;
  add(paid, o, -e.amount);
  if (e.at < RISE_BY_WORTH) add(paidBefore, o, -e.amount);
  add(purchases, o, 1);
  if (e.at < SECOND_DESIGN) {
    first.entries++;
    first.players.add(o);
    first.coins += -e.amount;
  }
}
const earned = new Map<string, number>();
for (const r of db
  .query<{ player: string; n: number }, [string]>(
    "SELECT player_id AS player, sum(amount) AS n FROM coin_entries WHERE game = 'works' AND reason = ? GROUP BY player_id",
  )
  .all(REASON.till))
  add(earned, owner(r.player), r.n);
const held = new Map(
  db
    .query<{ player: string; n: number }, []>("SELECT player_id AS player, balance AS n FROM coins")
    .all()
    .map((r) => [r.player, r.n]),
);

/** Each plot purchase `activity` logged, by owner: the plot's base id and its price. */
const logged = new Map<string, { plot: string; price: number }[]>();
for (const r of db
  .query<{ player: string; data: string }, []>(
    "SELECT player_id AS player, data FROM activity WHERE game = 'works' AND kind = 'works_plot'",
  )
  .all()) {
  const d: unknown = JSON.parse(r.data);
  if (typeof d !== "object" || d === null || !("plot" in d) || typeof d.plot !== "string") continue;
  const price = "price" in d && typeof d.price === "number" ? d.price : 0;
  const o = owner(r.player);
  logged.set(o, [...(logged.get(o) ?? []), { plot: baseId(d.plot), price }]);
}

const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );
const rows = db
  .query<{ player: string; state: string }, []>(
    "SELECT player_id AS player, state FROM play_state WHERE game = 'works'",
  )
  .all();

const tally = { yards: rows.length, unreadable: 0, bought: 0, noYard: 0 };
const owedTo: { coins: number; player: string }[] = [];
const short: number[] = [];
const even = { n: 0 };
const orders = { differ: 0, most: 0 };
const odd = { ownedUnpaid: 0, ownedUnpaidYards: 0, paidNotOwned: 0, paidNotOwnedYards: 0, logShort: 0 };
const yardOf = new Set<string>();
/** What the refund would pay under the cut at leaf#749, each yard owed. */
const cut: number[] = [];
for (const { player, state } of rows) {
  yardOf.add(player);
  const y = F.decode(state, landsOf(state, bodies(state)));
  if (y === null) {
    tally.unreadable++;
    continue;
  }
  const own = pricedOwned(y);
  const p = paid.get(player) ?? 0;
  if ((purchases.get(player) ?? 0) === 0 && own.length === 0) continue;
  if ((purchases.get(player) ?? 0) > 0) tally.bought++;
  const cost = costToday(y);
  const gap = Math.abs(cost.owned - cost.reversed);
  if (gap > 0) orders.differ++;
  orders.most = Math.max(orders.most, gap);
  const due = owed(p, cost.owned);
  const dueCut = owed(paidBefore.get(player) ?? 0, cost.owned);
  if (dueCut > 0) cut.push(dueCut);
  if (due > 0) owedTo.push({ coins: due, player });
  else if (p < cost.owned) short.push(cost.owned - p);
  else even.n++;
  // Owned plots with a price against the purchases activity logged, by base id.
  const log = logged.get(player) ?? [];
  const left = new Map<string, number>();
  for (const l of log) left.set(l.plot, (left.get(l.plot) ?? 0) + 1);
  let unpaid = 0;
  for (const id of own) {
    const n = left.get(id) ?? 0;
    if (n > 0) left.set(id, n - 1);
    else unpaid++;
  }
  const notOwned = [...left.values()].reduce((a, n) => a + n, 0);
  if (unpaid > 0) {
    odd.ownedUnpaid += unpaid;
    odd.ownedUnpaidYards++;
  }
  if (notOwned > 0) {
    odd.paidNotOwned += notOwned;
    odd.paidNotOwnedYards++;
  }
  if (log.reduce((a, l) => a + l.price, 0) !== p) odd.logShort++;
}
for (const o of paid.keys()) if (!yardOf.has(o)) tally.noYard++;

const fmt = (n: number): string => Math.round(n).toLocaleString("en-US");
const pct = (n: number, of: number): string => (of > 0 ? `${((100 * n) / of).toFixed(1)}%` : "n/a (none)");
const sorted = owedTo.toSorted((a, b) => a.coins - b.coins);
const total = sorted.reduce((a, o) => a + o.coins, 0);
const most = sorted.at(-1);

console.log(
  `ledger: ${ledger.entries} plot purchases, ${fmt(ledger.coins)} Coins, ${paid.size} owners; ${ledger.legacy} legacy works_plot; ${ledger.notWorks} not game works; ${ledger.refunds} positive (given back)`,
);
console.log(
  `of those, before the second design (#113, 11-23 11:30 UTC): ${first.entries} entries, ${first.players.size} owners, ${fmt(first.coins)} Coins`,
);
console.log(
  `owners with purchases merged from another player: ${merged.size}; with purchases and no yard now: ${tally.noYard}`,
);
console.log(
  `yards read: ${tally.yards}; unreadable: ${tally.unreadable}; ever bought a plot: ${tally.bought}; owed a refund: ${sorted.length}; paid exactly today's cost: ${even.n}`,
);
console.log(
  `owed: total ${fmt(total)} Coins; least ${fmt(sorted[0]?.coins ?? 0)}, middle ${fmt(sorted[sorted.length >> 1]?.coins ?? 0)}, most ${fmt(most?.coins ?? 0)}`,
);
if (most !== undefined)
  console.log(
    `the most, as a share of that yard's Coins earned in the Works: ${pct(most.coins, earned.get(most.player) ?? 0)}; of the Coins it holds now: ${pct(most.coins, held.get(most.player) ?? 0)}`,
  );
console.log(
  `it would pay, counting only purchases before leaf#749 was live (12-11 22:15 UTC): ${cut.length} yards, ${fmt(cut.reduce((a, n) => a + n, 0))} Coins`,
);
console.log(
  `paid less than today's cost (get nothing): ${short.length} yards; largest gap ${fmt(Math.max(0, ...short))} Coins`,
);
console.log(
  `today's cost in the other order: differs for ${orders.differ} yards, by at most ${fmt(orders.most)} Coins (rounding to whole thousands)`,
);
console.log(
  `does not add up: ${odd.ownedUnpaid} owned plots with a price and no logged purchase (${odd.ownedUnpaidYards} yards); ${odd.paidNotOwned} logged purchases of plots not owned now (${odd.paidNotOwnedYards} yards); ${odd.logShort} yards whose logged prices do not sum to the ledger's`,
);
