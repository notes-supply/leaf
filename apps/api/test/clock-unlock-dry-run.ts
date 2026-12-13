// bun apps/api/test/clock-unlock-dry-run.ts <database path>
// What unlocking the clock gives the Works' yards the day it ships (`packages/factory/src/clocks.ts`), on a database opened
// read-only: nothing is written, and only numbers are said (no player, no name, no id). The drawing board gives clocks
// below 100% at once; Overclocking, new research, gives clocks above it and 12 overclock slots; Three more lights gives 12
// slots and the foundry 24, waiting for that research; Mainspring, a new track, 4 a level for heavy launches. It counts
// the yards that can set a clock below 100% at once, the yards holding either work (slots waiting), and each yard's
// heavy launches not yet spent, with the Mainspring levels they would buy on day one. Nothing is taken from any yard:
// the unlocks only open what was shut (the goldens and stored rows hold every yard's text). Exits 1 if a yard is unreadable.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** The most levels of a track that `n` launches raise it to from none: level n costs n, so n(n + 1) / 2 in all. */
const levelsFor = (n: number): number => Math.floor((Math.sqrt(8 * n + 1) - 1) / 2);

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/clock-unlock-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );
const rows = db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .all();

const [threelights, foundry] = [F.goal("threelights"), F.goal("foundry")];
const heavy = F.LAUNCH_KINDS.indexOf("heavy");
const n = { yards: rows.length, unreadable: 0, underclock: 0, threelights: 0, foundry: 0, waiting: 0 };
const banked: number[] = [];
for (const { state } of rows) {
  const raw: unknown = JSON.parse(state);
  const y = isRec(raw) ? F.decode(state, landsOf(state, bodies(state))) : null;
  if (!isRec(raw) || y === null) {
    n.unreadable++;
    continue;
  }
  if (y.open.underclock) n.underclock++;
  if (y.done.includes(threelights)) n.threelights++;
  if (y.done.includes(foundry)) n.foundry++;
  if (y.open.slots > 0 && !y.open.overclock) n.waiting++;
  const unspent = (y.launches.ever[heavy] ?? 0) - (y.launches.spent[heavy] ?? 0);
  if (unspent > 0) banked.push(unspent);
}

console.log(`Works yards read: ${n.yards}; unreadable ${n.unreadable}.`);
console.log(`Clocks below 100% at once (the drawing board): ${n.underclock}.`);
console.log(
  `Holding Three more lights: ${n.threelights}; the foundry: ${n.foundry}; slots waiting for Overclocking: ${n.waiting}.`,
);
const sorted = banked.toSorted((a, b) => b - a);
console.log(
  sorted.length === 0
    ? "Heavy launches unspent: none."
    : `Heavy launches unspent, by yard: ${sorted.join(", ")}; Mainspring levels on day one: ${sorted.map(levelsFor).join(", ")}.`,
);
process.exit(n.unreadable === 0 ? 0 : 1);
