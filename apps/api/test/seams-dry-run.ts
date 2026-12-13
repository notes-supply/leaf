// bun apps/api/test/seams-dry-run.ts <database path>
// What reading every Works yard with seams and loads (2026-12-13, `Land.rich`, `SEAMS`, `kinds/unpacker.ts`) does, on a
// database opened read-only: nothing is written, and only numbers are said (no player, no name, no id). No land kept
// says any tile is a seam, so every gatherer gathers what lies under it as before; no yard holds a load or an unpacker.
// Each yard is read by these rules, written again and read once more: the same text and check. Then a copy runs a
// minute (600 ticks), and still holds no load. Exits 1 if a yard is unreadable or moves, or any of those is not so.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

/** The yard's own place and its outposts'. */
const places = (y: F.Yard): F.Yard[] => [y, ...y.outposts.filter((o): o is F.Yard => o !== undefined)];

/** How many loads a yard holds anywhere: on its tiles, in its holders, in its depot's books, on its routes. */
function loadsIn(y: F.Yard): number {
  let n = 0;
  for (const p of places(y)) {
    for (let i = 0; i < p.kind.length; i++) if (F.isLoad(p.item[i] ?? F.NONE)) n++;
    for (let r = 0; r < p.holders.size; r++) {
      if (F.isLoad(p.holders.out[r] ?? F.NONE)) n++;
      for (const k of F.ALL_ITEMS) if (F.isLoad(k)) n += F.held(p.holders, r, k);
    }
  }
  for (const k of F.ALL_ITEMS) if (F.isLoad(k)) n += y.depot[k] ?? 0;
  for (const route of y.routes)
    for (const ring of [F.WAITING, F.ARRIVED]) {
      const was = [...Array(F.ringSize(route, ring))].map(() => F.shift(route, ring));
      n += was.filter((k) => F.isLoad(k)).length;
      for (const k of was) F.push(route, ring, k);
    }
  return n;
}

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/seams-dry-run.ts <database path>");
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
  seams: 0,
  loads: 0,
  unpackers: 0,
  ranLoads: 0,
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
  if (places(y).some((p) => p.land.rich !== undefined)) n.seams++;
  n.loads += loadsIn(y);
  n.unpackers += places(y).reduce((c, p) => c + p.kind.filter((k) => k === F.UNPACKER).length, 0);
  // A minute on, on a copy.
  const copy = F.decode(state, lands);
  if (copy === null) continue;
  for (let t = 0; t < 600; t++) F.step(copy);
  n.ranLoads += loadsIn(copy);
}

console.log(`Works yards read: ${n.yards}; unreadable ${n.unreadable}; not read back the same ${n.unstable}.`);
console.log(`Written again exactly as stored: ${n.asStored} (an older version is written as this one).`);
console.log(`On a land with a seam: ${n.seams}. Loads held: ${n.loads}. Unpacker tiles: ${n.unpackers}.`);
console.log(`A minute on: loads held ${n.ranLoads}.`);
const bad = n.unreadable + n.unstable + n.seams + n.loads + n.unpackers + n.ranLoads;
process.exit(bad === 0 ? 0 : 1);
