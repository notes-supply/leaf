// bun apps/api/test/fell-refund-dry-run.ts <database path>
// What the felling refund (13-12, the lead: a redwood costs no more than the tenth did) would give, on a database opened
// read-only: nothing is written, and only numbers are said, with a player as the first 8 characters of their id. A
// yard's redwoods felled are counted from its save as kept, one tile a redwood (`felled`, the home's and each
// outpost's), with no yard read. What it paid is the ledger's (`coin_entries`, `FELL_REASONS`), entries of a player
// merged into another counted for the one their yard went to. It is owed what it paid above what the redwoods it felled
// cost today (`owed`, `F.felledCost` per place), as `world/land-refund.ts` pays it. A yard whose felling is paid for
// more redwoods than its save holds (one moved since, say) is counted apart, with what it would be paid. Small enough to
// run under the pod's watchdog: it decodes nothing.
import { Database } from "bun:sqlite";

import { felledCost } from "@sequoia-leaf/factory/build.ts";
import { FELLING } from "@sequoia-leaf/factory/content/plots.ts";

import { FELL_REASONS, owed } from "../src/world/land-refund.ts";

const path = process.argv[2] ?? process.env.DB;
if (path === undefined) throw new Error("Usage: bun apps/api/test/fell-refund-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (Array.isArray(v) ? v.length : 0);

/** Where each player's yard went: a merged player's into the one it was merged into, followed to the end. */
const into = new Map(
  db
    .query<{ from: string; into: string }, []>("SELECT from_id AS 'from', into_id AS 'into' FROM merges ORDER BY id")
    .all()
    .map((m) => [m.from, m.into]),
);
const holder = (id: string): string => {
  let at = id;
  for (let k = 0; k < 16 && into.has(at); k++) at = into.get(at) ?? at;
  return at;
};

/** What each yard's holder paid for felling, and in how many entries. */
const paid = new Map<string, { coins: number; n: number }>();
for (const r of db
  .query<{ player: string; coins: number; n: number }, string[]>(
    `SELECT player_id AS player, -sum(amount) AS coins, count(*) AS n FROM coin_entries
     WHERE reason IN (${FELL_REASONS.map(() => "?").join(", ")}) GROUP BY player_id`,
  )
  .all(...FELL_REASONS)) {
  const h = holder(r.player);
  const had = paid.get(h) ?? { coins: 0, n: 0 };
  paid.set(h, { coins: had.coins + r.coins, n: had.n + r.n });
}

const tableHas = (name: string): boolean =>
  db
    .query<{ n: number }, [string]>("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name)?.n === 1;
const settled = new Set(
  tableHas("works_fell_refunds")
    ? db
        .query<{ player: string }, []>("SELECT player_id AS player FROM works_fell_refunds")
        .all()
        .map((r) => r.player)
    : [],
);

const n = { yards: 0, unread: 0, felling: 0, pastTen: 0, owed: 0, coins: 0, settled: 0, fewer: 0, fewerCoins: 0 };
let most = { id: "", coins: 0 };
const rows: string[] = [];
for (const { player, state } of db
  .query<{ player: string; state: string }, []>(
    "SELECT player_id AS player, state FROM play_state WHERE game = 'works' ORDER BY player_id",
  )
  .all()) {
  n.yards++;
  let raw: unknown;
  try {
    raw = JSON.parse(state);
  } catch {
    raw = null;
  }
  if (!isRec(raw)) {
    n.unread++;
    continue;
  }
  const places = [
    count(raw.felled),
    ...(Array.isArray(raw.outposts) ? raw.outposts : []).map((o) => count(isRec(o) ? o.felled : null)),
  ];
  const trees = places.reduce((a, b) => a + b, 0);
  const p = paid.get(player);
  if (p === undefined || p.n === 0) continue;
  n.felling++;
  if (settled.has(player)) {
    n.settled++;
    continue;
  }
  if (places.some((t) => t > FELLING.risesFor)) n.pastTen++;
  const cost = places.reduce((a, t) => a + felledCost(t), 0);
  const back = owed(p.coins, 0, cost);
  if (p.n > trees) {
    n.fewer++;
    n.fewerCoins += back;
  }
  if (back > 0) {
    n.owed++;
    n.coins += back;
    if (back > most.coins) most = { id: player.slice(0, 8), coins: back };
  }
  rows.push(`${player.slice(0, 8)} felled ${places.join("+")} paid ${p.coins} in ${p.n} back ${back}`);
}

console.log(
  `Works yards: ${n.yards}; unreadable ${n.unread}; that paid for felling ${n.felling}; settled already ${n.settled}.`,
);
console.log(
  `Felled more than ${FELLING.risesFor} at a place: ${n.pastTen}. Owed: ${n.owed} yards, ${n.coins} Coins in all.`,
);
console.log(`Largest single return: ${most.coins} Coins (${most.id || "none"}).`);
console.log(
  `Paid for more redwoods than the save holds: ${n.fewer} yards, ${n.fewerCoins} Coins of what they would be paid.`,
);
for (const r of rows.toSorted()) console.log(r);
