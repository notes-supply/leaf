// leaf-dry: play_state works_lands -> yards compared different unreadable
// Check the two sides of every estate against the full re-lay calculation before capping either one.
import { Database } from "bun:sqlite";

import { yardNeeds } from "@sequoia-leaf/country";
import { decode, landsNamed } from "@sequoia-leaf/factory";

import { estateOf } from "../src/world/estate.ts";
import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (!path) throw new Error("Usage: bun apps/api/test/estate-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const results = { yards: 0, compared: 0, different: 0, unreadable: 0 };
for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works'")
  .iterate()) {
  results.yards++;
  const bodies = new Map<string, string>();
  for (const id of landsNamed(state)) {
    const row = land.get(id);
    if (row) bodies.set(id, row.body);
  }
  const yard = decode(state, landsOf(state, bodies));
  if (yard === null) {
    results.unreadable++;
    continue;
  }
  const want = yardNeeds(yard).room;
  const got = estateOf(yard);
  results.compared++;
  if (want.w !== got.w || want.h !== got.h) results.different++;
}
db.close();
console.log(JSON.stringify(results));
if (results.different || results.unreadable) process.exitCode = 1;
