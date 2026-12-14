// leaf-dry: play_state works_lands -> yards unreadable chargers flatOut stuck yardsStuck heldFull
// bun apps/api/test/charger-flat-dry-run.ts <database path>
// A flat cell on a charger's outlet is never where a line ends (14-12, the lead), on a database opened read-only: only
// counts leave (no player, no name, no id). Read at main's rules: the chargers standing (homes and outposts), those
// holding a flat cell on their outlet, those of them stuck for good (in trouble: nothing ahead ever takes a flat cell),
// their yards, and how many of the stuck hold all the cells they may (no room to take the flat one back in).
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const CHARGER = F.kind("charger");
const FLAT = F.item("cell");

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/charger-flat-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

const n = { yards: 0, unreadable: 0, chargers: 0, flatOut: 0, stuck: 0, yardsStuck: 0, heldFull: 0 };

for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .iterate()) {
  n.yards++;
  const y = F.decode(state, landsOf(state, bodies(state)));
  if (y === null) {
    n.unreadable++;
    continue;
  }
  let stuck = 0;
  for (const p of [y, ...y.outposts])
    for (let i = 0; i < p.kind.length; i++) {
      if (p.kind[i] !== CHARGER || F.pieceOf(p, i) !== i) continue;
      n.chargers++;
      const r = F.holderOf(p, i);
      if (p.holders.out[r] !== FLAT) continue;
      n.flatOut++;
      if (F.status(p, i)?.trouble !== true) continue;
      stuck++;
      if ((p.holders.count[r] ?? 0) >= F.CHARGED.holds) n.heldFull++;
    }
  n.stuck += stuck;
  if (stuck > 0) n.yardsStuck++;
}

console.log(JSON.stringify(n));
process.exit(n.unreadable === 0 ? 0 : 1);
