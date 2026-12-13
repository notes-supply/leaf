// leaf-dry: play_state works_lands -> yards unreadable studying t3 t4 t5 t6 t7 t8 t9 t10 studies no_study one_study studies_median studies_max delivering stalled sells left_median left_max minutes_median minutes_max would_minutes_median would_minutes_max
// bun apps/api/test/research-dry-run.ts <database path>
// How the Works' research stands, on a database opened read-only: only counts leave (no player, no name, no id). Research
// is paid in worth (13-12): any good a Study takes counts at its worth. For each yard studying (research in its line): the
// tier of what it studies first, its Studies (home and outposts), and the worth that research still asks. Then a copy
// runs ten minutes (6,000 ticks): the worth its line was given (delivering: any; stalled: none), and the minutes the first
// research would take at that rate; and the worth it sold at the depot (sells: any), and the minutes the first would take
// were that belted into a Study instead.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const TICKS = 6000;
const MINUTES = TICKS / 600;

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/research-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

/** The worth a research has been given, whole: all it asks once it is known. */
const given = (y: F.Yard, g: number): number => (y.open.done[g] === 1 ? (F.ASK[g] ?? 0) : F.givenWorth(y.got[g])) / 10;
/** The worth of what the depot of each of the player's yards has taken in, whole. */
const sold = (y: F.Yard): number =>
  [y, ...y.outposts].reduce(
    (sum, p) => sum + F.ALL_ITEMS.reduce((s, n) => s + (p.depot[n] ?? 0) * (F.RESEARCH_WORTH[n] ?? 0), 0),
    0,
  ) / 10;
/** How many Studies the player's yards have. */
const studiesOf = (y: F.Yard): number =>
  [y, ...y.outposts].reduce((sum, p) => sum + p.kind.reduce((s: number, k) => s + (k === F.STUDY ? 1 : 0), 0), 0);

const median = (xs: readonly number[]): number => {
  const s = xs.toSorted((a, b) => a - b);
  return s.length === 0 ? 0 : (s[Math.floor(s.length / 2)] ?? 0);
};

const n = {
  yards: 0,
  unreadable: 0,
  studying: 0,
  t3: 0,
  t4: 0,
  t5: 0,
  t6: 0,
  t7: 0,
  t8: 0,
  t9: 0,
  t10: 0,
  studies: 0,
  no_study: 0,
  one_study: 0,
  delivering: 0,
  stalled: 0,
  sells: 0,
};
const counts: number[] = [];
const lefts: number[] = [];
const minutes: number[] = [];
const would: number[] = [];

for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .iterate()) {
  n.yards++;
  const lands = landsOf(state, bodies(state));
  const y = F.decode(state, lands);
  if (y === null) {
    n.unreadable++;
    continue;
  }
  const first = y.line[0];
  if (first === undefined) continue;
  n.studying++;
  const key = `t${F.GOALS[first]?.tier ?? 0}`;
  if (key in n) n[key as keyof typeof n]++;
  const studies = studiesOf(y);
  n.studies += studies;
  counts.push(studies);
  if (studies === 0) n.no_study++;
  if (studies === 1) n.one_study++;
  const left = Math.max(0, (F.ASK[first] ?? 0) / 10 - given(y, first));
  lefts.push(Math.round(left));
  // Ten minutes on a copy: what the line is given, and what the depot takes in.
  const line = [...y.line];
  const before = line.map((g) => given(y, g));
  const soldBefore = sold(y);
  for (let t = 0; t < TICKS; t++) F.step(y);
  const delivered = line.reduce((sum, g, k) => sum + given(y, g) - (before[k] ?? 0), 0);
  if (delivered > 0) {
    n.delivering++;
    minutes.push(Math.round(left / (delivered / MINUTES)));
  } else n.stalled++;
  const selling = sold(y) - soldBefore;
  if (selling > 0) {
    n.sells++;
    would.push(Math.round(left / (selling / MINUTES)));
  }
}

const out = {
  ...n,
  studies_median: median(counts),
  studies_max: Math.max(0, ...counts),
  left_median: median(lefts),
  left_max: Math.max(0, ...lefts),
  minutes_median: median(minutes),
  minutes_max: Math.max(0, ...minutes),
  would_minutes_median: median(would),
  would_minutes_max: Math.max(0, ...would),
};
console.log(JSON.stringify(out));
process.exit(n.unreadable === 0 ? 0 : 1);
