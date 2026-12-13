// bun apps/api/test/town-built-dry-run.ts <database path>
// What reading every Works yard with the towns' building (2026-12-13, `packages/factory/src/towns.ts`) does, on a
// database opened read-only: nothing is written, and only numbers are said (no player, no name, no id). Each yard is read
// by these rules, written again and read once more. A yard kept before reads as having sold nothing to any town's
// building, is written again as it was kept (never as version 28, `TOWN_BUILT`, and with no `built`), with the same till,
// Coins sold and depot as its stored text, and its postcard says nothing of building. Each stored postcard is read as
// Leaf's keep reads it: none says anything sold to a town's building yet. Then a copy of each yard with a route to a
// town is told what each town builds with, as the world's towns' kinds say, and runs till it sells to one or for four
// minutes (2,400 ticks) at most: one that sold is kept as version 28 and read back the same. Yards with no route to a
// town are only read. Exits 1 if a yard is unreadable or anything moved.
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";

import { landsOf } from "../src/world/land.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/town-built-dry-run.ts <database path>");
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
const cards = db
  .query<{ postcard: string }, []>("SELECT postcard FROM play_postcards WHERE game = 'works' ORDER BY player_id")
  .all();
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const builds = world.towns.map((t) => F.buildsOfKind(t.kind).flatMap((name) => F.itemNamed(name) ?? []));

const n = { yards: rows.length, unreadable: 0, unstable: 0, sold: 0, toTowns: 0, ranSold: 0, ranUnstable: 0 };
const moved = new Map<string, number>();
const move = (what: string): void => void moved.set(what, (moved.get(what) ?? 0) + 1);
for (const { state } of rows) {
  const raw: unknown = JSON.parse(state);
  const lands = landsOf(state, bodies(state));
  const y = isRec(raw) ? F.decode(state, lands) : null;
  if (!isRec(raw) || y === null) {
    n.unreadable++;
    continue;
  }
  const text = F.encode(y);
  const again = F.decode(text, lands);
  if (again === null || F.check(again) !== F.check(y) || F.encode(again) !== text) n.unstable++;
  if (y.built.length > 0) n.sold++;
  // Written again as it was kept: no version 28, nothing sold, and its Coins and depot the stored text's.
  const now: Rec = JSON.parse(text);
  if (now.v === F.TOWN_BUILT) move("version 28");
  if ("built" in now) move("built written");
  if (!same(now.till, raw.till)) move("till");
  if (!same(now.sold, raw.sold)) move("Coins sold");
  if (!same(now.depot, raw.depot)) move("depot");
  if ("built" in F.postcard(y)) move("postcard says built");
  // A minute on, on a copy told what each town builds with.
  if (!y.routes.some((r) => r.town !== null)) continue;
  n.toTowns++;
  const copy = F.decode(state, lands);
  if (copy === null) continue;
  copy.towns = { ...copy.towns, builds: builds.slice(0, copy.towns.names.length) };
  for (let t = 0; t < 2_400 && copy.built.length === 0; t++) F.step(copy);
  if (copy.built.length === 0) continue;
  n.ranSold++;
  const ran = F.encode(copy);
  const back = F.decode(ran, lands);
  if (JSON.parse(ran).v !== F.TOWN_BUILT || back === null || F.check(back) !== F.check(copy) || F.encode(back) !== ran)
    n.ranUnstable++;
}
const said = cards.filter(({ postcard }) => postcard.includes('"built":')).length;
if (said > 0) move("stored postcard says built");

console.log(`Works yards read: ${n.yards}; unreadable ${n.unreadable}; not read back the same ${n.unstable}.`);
console.log(
  `Read as having sold to a town's building: ${n.sold}; stored postcards saying so: ${said} of ${cards.length}.`,
);
console.log(
  `With a route to a town: ${n.toTowns}; run on, told the towns' building: sold to it ${n.ranSold}, not read back the same ${n.ranUnstable}.`,
);
console.log(
  moved.size === 0
    ? "Written again: none as version 28, nothing sold, till, Coins sold and depot as stored."
    : `Written again, moved: ${[...moved].map(([k, c]) => `${k} ${c}`).join(", ")}.`,
);
const bad = n.unreadable + n.unstable + n.sold + n.ranUnstable + moved.size;
process.exit(bad === 0 ? 0 : 1);
