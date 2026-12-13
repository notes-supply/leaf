// bun apps/api/test/outposts-dry-run.ts <database path>
// What outposts held (`world/outposts.ts`, 2026-12-13) meet in a database, opened read-only: nothing is written, and only
// numbers are said (no player, no name, no id). Every Works yard is read on its lands, written as a take writes it
// (`encode`), and read once more: it must read back the same. No yard holds an outpost yet, and no gate is held
// (`world_outposts`, none before its migration). Exits 1 if a yard is unreadable, reads back otherwise, or holds one.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/outposts-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

const n = { yards: 0, unreadable: 0, unstable: 0, holding: 0, outposts: 0 };
// One yard at a time: production's largest are megabytes once read.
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
  if (y.outposts.length > 0) {
    n.holding++;
    n.outposts += y.outposts.length;
  }
  const text = F.encode(y);
  const again = F.decode(text, lands);
  if (again === null || F.check(again) !== F.check(y) || F.encode(again) !== text) n.unstable++;
}
const table = db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'world_outposts'").get() !== null;
const held = table
  ? (db.query<{ n: number }, []>("SELECT count(*) AS n FROM world_outposts").get()?.n ?? 0)
  : 0;

console.log(`Works yards read: ${n.yards}; unreadable ${n.unreadable}; read back differently ${n.unstable}.`);
console.log(`Yards holding an outpost: ${n.holding} (${n.outposts} outposts).`);
console.log(`Gates held: ${held}${table ? "" : " (no world_outposts table yet)"}.`);
process.exit(n.unreadable + n.unstable + n.outposts + held === 0 ? 0 : 1);
