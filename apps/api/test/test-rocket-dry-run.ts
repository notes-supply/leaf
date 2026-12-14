// leaf-dry: play_state works_lands -> yards unreadable pads padsOnTest padsOnTestPast yardsPast readyPast launchedPast
// bun apps/api/test/test-rocket-dry-run.ts <database path>
// A pad never fires a launch that counts for nothing (14-12, the lead), on a database opened read-only: only counts leave
// (no player, no name, no id). Read at main's rules: the launch pads standing (homes and outposts), those set to the test
// rocket, and of those the ones whose yard has no project left that asks for a test rocket (past their project), their
// yards, how many of them hold a test rocket's parts (ready), and the test rockets they launch in the next hour.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const TICKS = 36_000;
const PAD = F.kind("launchpad");
const TEST = F.item("testrocket");
/** The goals that ask for a test rocket. */
const ASKING = F.ALL_GOALS.filter((g) => (F.GOALS[g]?.want[TEST] ?? 0) > 0);

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/test-rocket-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

const n = {
  yards: 0,
  unreadable: 0,
  pads: 0,
  padsOnTest: 0,
  padsOnTestPast: 0,
  yardsPast: 0,
  readyPast: 0,
  launchedPast: 0,
};

for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .iterate()) {
  n.yards++;
  const y = F.decode(state, landsOf(state, bodies(state)));
  if (y === null) {
    n.unreadable++;
    continue;
  }
  const past = ASKING.every((g) => y.open.done[g] === 1);
  let onTestPast = 0;
  for (const p of [y, ...y.outposts])
    for (let i = 0; i < p.kind.length; i++) {
      if (p.kind[i] !== PAD || F.pieceOf(p, i) !== i) continue;
      n.pads++;
      if (p.set[i] !== TEST) continue;
      n.padsOnTest++;
      if (!past) continue;
      onTestPast++;
      if (F.status(p, i)?.state === "working") n.readyPast++;
    }
  if (onTestPast === 0) continue;
  n.padsOnTestPast += onTestPast;
  n.yardsPast++;
  // An hour at main's rules: the test rockets these pads would launch for nothing.
  const before = y.depot[TEST] ?? 0;
  for (let t = 0; t < TICKS; t++) F.step(y);
  n.launchedPast += Math.max(0, (y.depot[TEST] ?? 0) - before);
}

console.log(JSON.stringify(n));
process.exit(n.unreadable === 0 ? 0 : 1);
