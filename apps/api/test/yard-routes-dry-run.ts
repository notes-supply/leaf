// bun apps/api/test/yard-routes-dry-run.ts <database path>
// What reading every Works yard with cart routes between a member's own yards (2026-12-13, the command `join`,
// `Towns.between`, `relengthRoutes`) does, on a database opened read-only: nothing is written, only numbers are said
// (no player, no name, no id), and no yard is run: it runs no ticks. Each yard is read by these rules, written again and
// read once more: the same text and check. It counts the yards holding outposts, the routes between a member's yards and
// to towns, and the yards kept with roads told between their yards (none: no save keeps any yet). Exits 1 if a yard is
// unreadable or moves.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/yard-routes-dry-run.ts <database path>");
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

const n = {
  yards: rows.length,
  unreadable: 0,
  unstable: 0,
  asStored: 0,
  outposts: 0,
  betweenYards: 0,
  toTowns: 0,
  roadsTold: 0,
};
for (const { state } of rows) {
  const lands = landsOf(state, bodies(state));
  const y = F.decode(state, lands);
  if (y === null) {
    n.unreadable++;
    continue;
  }
  const text = F.encode(y);
  if (text === state) n.asStored++;
  const again = F.decode(text, lands);
  if (again === null || F.check(again) !== F.check(y) || F.encode(again) !== text) n.unstable++;
  if (y.outposts.length > 0) n.outposts++;
  n.betweenYards += y.routes.filter((r) => r.town === null).length;
  n.toTowns += y.routes.filter((r) => r.town !== null).length;
  if (y.towns.between !== undefined) n.roadsTold++;
}

console.log(`Works yards read: ${n.yards}; unreadable ${n.unreadable}; not read back the same ${n.unstable}.`);
console.log(`Written again exactly as stored: ${n.asStored} (an older version is written as this one).`);
console.log(
  `Holding an outpost: ${n.outposts}. Routes between a member's yards: ${n.betweenYards}; to towns: ${n.toTowns}. Kept with roads told between yards: ${n.roadsTold}.`,
);
process.exit(n.unreadable + n.unstable === 0 ? 0 : 1);
