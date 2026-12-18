// leaf-dry: play_state works_lands works_travellers works_buggies -> yards unreadable profiles rejected changed home95 homeMax occupied95 occupiedMax pieces95 carriers95 posts95 bytes95
/** Exercise the real wardrobe reader and size a synthetic route without taking
 * a layout, a traveller, a name or an individual result out of the Job. */
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";
import { readBook } from "@sequoia-leaf/factory/field.ts";
import { Option, Schema } from "effect";

import { TravellerProfile } from "../src/live/travellers.ts";
import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (!path) throw Error("Expected a yard gate snapshot");
const db = new Database(path, { readonly: true });
const decode = Schema.decodeUnknownOption(TravellerProfile);
const stats = { yards: 0, unreadable: 0, profiles: 0, rejected: 0, changed: 0 };
const homes: number[] = [],
  occupied: number[] = [],
  pieces: number[] = [],
  carriers: number[] = [],
  posts: number[] = [],
  bytes: number[] = [];
/** Every old field must survive under the same key. Newly added slots and
 * samples are allowed to have appeared with their initial values. */
function preserves(was: unknown, next: unknown): boolean {
  if (was === next) return true;
  if (!was || !next || typeof was !== "object" || typeof next !== "object") return false;
  if (Array.isArray(was) && (!Array.isArray(next) || was.length !== next.length)) return false;
  return Object.keys(was).every((k) => Object.hasOwn(next, k) && preserves(Reflect.get(was, k), Reflect.get(next, k)));
}
const people = db.query<{ journal: string | null; paint: string | null }, []>(`
SELECT t.journal, b.paint FROM works_travellers AS t
FULL OUTER JOIN works_buggies AS b USING (player_id)`);
for (const row of people.iterate()) {
  stats.profiles++;
  const loaded = Option.getOrUndefined(decode(row));
  if (!loaded) {
    stats.rejected++;
    continue;
  }
  if (!loaded.journal) continue;
  const old = loaded.journal.book;
  const book = readBook(old);
  if (!book) stats.rejected++;
  else if (!preserves(old, book)) stats.changed++;
}
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works'")
  .iterate()) {
  stats.yards++;
  const lands = new Map<string, string>();
  for (const id of F.landsNamed(state)) {
    const row = bodyOf.get(id);
    if (row) lands.set(id, row.body);
  }
  const home = F.decode(state, landsOf(state, lands));
  if (!home) {
    stats.unreadable++;
    continue;
  }
  let size = 0,
    items = 0,
    belts = 0;
  for (const yard of [home, ...home.outposts]) {
    for (let i = 0; i < yard.kind.length; i++) {
      const k = yard.kind[i] ?? F.NONE;
      if (k === F.NONE) continue;
      size++;
      if (F.pieceOf(yard, i) !== i) continue;
      items++;
      if (F.carries(k)) belts++;
    }
    if (yard === home) homes.push(size);
  }
  occupied.push(size);
  pieces.push(items);
  carriers.push(belts);
  posts.push(home.outposts.length);
  bytes.push(Buffer.byteLength(state));
}
db.close();
const p95 = (list: number[]) => list.toSorted((a, b) => a - b)[Math.ceil(list.length * 0.95) - 1] ?? 0;
console.log(
  JSON.stringify({
    ...stats,
    home95: p95(homes),
    homeMax: Math.max(0, ...homes),
    occupied95: p95(occupied),
    occupiedMax: Math.max(0, ...occupied),
    pieces95: p95(pieces),
    carriers95: p95(carriers),
    posts95: p95(posts),
    bytes95: p95(bytes),
  }),
);
if (stats.unreadable || stats.rejected || stats.changed) process.exitCode = 1;
