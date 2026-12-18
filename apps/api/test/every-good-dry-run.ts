// leaf-dry: play_state works_lands -> makesEverything allOnOnePlot
// One tick in memory builds the same powered lists the next settlement will have.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (!path) throw new Error("Usage: bun apps/api/test/every-good-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const n = { makesEverything: 0, allOnOnePlot: 0 };
for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works'")
  .iterate()) {
  const bodies = new Map(
    F.landsNamed(state).flatMap((id) => {
      const row = land.get(id);
      return row ? [[id, row.body]] : [];
    }),
  );
  const y = F.decode(state, landsOf(state, bodies));
  if (!y) throw new Error("Unreadable yard");
  F.step(y);
  const won = F.FACTORY.awards?.(y) ?? [];
  if (won.includes("makes-everything")) n.makesEverything++;
  if (won.includes("all-on-one-plot")) n.allOnOnePlot++;
}
console.log(JSON.stringify(n));
