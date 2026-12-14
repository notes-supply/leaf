// leaf-dry: play_state works_lands -> yards unreadable clerkDone refundEach refundTotal clerkStudying studyingCovered studyingBackCoins tier8Done tier7Yards tier8Yards worthHourLeast worthHourMedian worthHourMost migrationPicks
// bun apps/api/test/clerk-refund-dry-run.ts <database path>
// The order clerk costs what tier 8's cheapest research does (14-12, the lead), on a database opened read-only: only counts
// leave (no player, no name, no id). Read at main's prices: the yards that know the clerk, and the Coins each would be
// paid back (what it paid above the new price, at what the depot pays for a Star folio at its tier) and in all; the yards
// studying it now, those whose study already covers the new price, and what their read-back would pay into the till.
// Then, for the pacing call: the yards that know every tier 8 research, and of the yards at tier 7 or 8, the worth they
// make an hour (what their depots take in and their research is given, over ten minutes, times six): least, median, most.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const TICKS = 6000;
/** The clerk's price before, in Star folios, and now: tier 8's cheapest research. */
const WAS = 200_000;
const NOW = 20_000;
const STAR = F.item("star");

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/clerk-refund-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

const CLERK = F.ALL_GOALS.find((g) => F.GOALS[g]?.id === "clerk");
if (CLERK === undefined) throw new Error("no clerk");
const TIER_8 = F.ALL_GOALS.filter((g) => F.GOALS[g]?.kind === "research" && F.GOALS[g]?.tier === 8);
const STAR_WORTH = F.RESEARCH_WORTH[STAR] ?? 1;

/** What the depots of a player's yards have taken in, and its research been given, in tenths of worth. */
function made(y: F.Yard): number {
  const depots = [y, ...y.outposts].reduce(
    (sum, p) => sum + F.ALL_ITEMS.reduce((s, n) => s + (p.depot[n] ?? 0) * (F.RESEARCH_WORTH[n] ?? 0), 0),
    0,
  );
  return (
    depots + y.got.reduce((sum, got) => sum + F.givenWorth(got), 0) + y.done.reduce((s, g) => s + (F.ASK[g] ?? 0), 0)
  );
}

const median = (xs: readonly number[]): number => {
  const s = xs.toSorted((a, b) => a - b);
  return s.length === 0 ? 0 : (s[Math.floor(s.length / 2)] ?? 0);
};

const n = {
  yards: 0,
  unreadable: 0,
  clerkDone: 0,
  refundEach: 0,
  refundTotal: 0,
  clerkStudying: 0,
  studyingCovered: 0,
  studyingBackCoins: 0,
  tier8Done: 0,
  tier7Yards: 0,
  tier8Yards: 0,
};
const hours: number[] = [];

for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .iterate()) {
  n.yards++;
  const y = F.decode(state, landsOf(state, bodies(state)));
  if (y === null) {
    n.unreadable++;
    continue;
  }
  const tier = y.open.tier;
  const perFolio = F.arrivalOf(STAR, tier) / 1000;
  if (y.open.done[CLERK] === 1) {
    n.clerkDone++;
    const each = Math.floor((WAS - NOW) * perFolio);
    n.refundEach = Math.max(n.refundEach, each);
    n.refundTotal += each;
  } else if (y.got[CLERK] !== null && y.got[CLERK] !== undefined) {
    n.clerkStudying++;
    const given = F.givenWorth(y.got[CLERK]);
    if (given >= NOW * STAR_WORTH) {
      n.studyingCovered++;
      n.studyingBackCoins += Math.floor(((given - NOW * STAR_WORTH) / STAR_WORTH) * perFolio);
    }
  }
  if (TIER_8.every((g) => y.open.done[g] === 1)) n.tier8Done++;
  if (tier !== 7 && tier !== 8) continue;
  if (tier === 7) n.tier7Yards++;
  else n.tier8Yards++;
  const before = made(y);
  for (let t = 0; t < TICKS; t++) F.step(y);
  hours.push(Math.round(((made(y) - before) / 10) * 6));
}

// The players migration 87 notes as owed, by its own query: it should be the yards that know the clerk.
const picks =
  db
    .query<{ n: number }, []>(
      `SELECT count(*) AS n FROM play_state WHERE game = 'works' AND json_valid(state)
       AND EXISTS (SELECT 1 FROM json_each(state, '$.done') WHERE value = 'clerk')`,
    )
    .get()?.n ?? 0;

console.log(
  JSON.stringify({
    migrationPicks: picks,
    ...n,
    worthHourLeast: hours.length === 0 ? 0 : Math.max(0, Math.min(...hours)),
    worthHourMedian: Math.max(0, median(hours)),
    worthHourMost: Math.max(0, ...hours),
  }),
);
process.exit(n.unreadable === 0 ? 0 : 1);
