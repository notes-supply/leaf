// bun apps/api/test/clock-dry-run.ts <database path>
// What reading every Works yard with the clock (2026-12-12, `packages/factory/src/clocks.ts`) does, on a database opened
// read-only: nothing is written, and only numbers are said (no player, no name, no id). Each yard is read by these rules,
// written again and read once more. No piece reads a clock and no store of power is other than a whole number of halves,
// so none is kept as version 27 (`CLOCKED`), and its stores of power are written as the very numbers stored (the home's
// and each outpost's). Its power, counted in thousandths now, is a whole number of halves: what it was, times 500. Then a
// copy runs a minute (600 ticks) at these rules, and its power stays whole halves with no clock. Exits 1 if a yard is
// unreadable, reads a clock, or moves. The rest of a yard's text is as main writes it: `review/against.ts origin/main
// <folder>` holds main's rules to these over a folder of yards, a copy of production's.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";
import { needsClocks } from "@sequoia-leaf/factory/named.ts";

import { landsOf } from "../src/world/land.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
/** The stores of power a kept yard keeps: the home's, then each outpost's. */
const charges = (r: Rec): unknown[] => [
  r.charge,
  ...(Array.isArray(r.outposts) ? r.outposts : []).map((o) => (isRec(o) ? o.charge : null)),
];
/** Whether every store of power and its supply and draw is a whole number of halves, in the home and each outpost. */
const halves = (y: F.Yard): boolean =>
  [y, ...y.outposts].every((p) => [p.charge, p.supply, p.demand].every((v) => v % F.HALF_POWER === 0));

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/clock-dry-run.ts <database path>");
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

const n = { yards: rows.length, unreadable: 0, unstable: 0, clocked: 0, notHalves: 0, ranClocked: 0, ranNotHalves: 0 };
const byVersion = new Map<unknown, number>();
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
  byVersion.set(raw.v, (byVersion.get(raw.v) ?? 0) + 1);
  const text = F.encode(y);
  const again = F.decode(text, lands);
  if (again === null || F.check(again) !== F.check(y) || F.encode(again) !== text) n.unstable++;
  if (needsClocks(y)) n.clocked++;
  F.power(y);
  if (!halves(y)) n.notHalves++;
  // Written again: never as version 27, and its stores of power the numbers stored.
  const now: Rec = JSON.parse(text);
  if (now.v === F.CLOCKED) move("version 27");
  if (JSON.stringify(charges(raw)) !== JSON.stringify(charges(now))) move("store of power");
  // A minute on, on a copy.
  const copy = F.decode(state, lands);
  if (copy === null) continue;
  for (let t = 0; t < 600; t++) F.step(copy);
  if (needsClocks(copy)) n.ranClocked++;
  if (!halves(copy)) n.ranNotHalves++;
}

console.log(`Works yards read: ${n.yards}; unreadable ${n.unreadable}; not read back the same ${n.unstable}.`);
console.log(`Kept as version: ${[...byVersion].map(([v, c]) => `${String(v)} ${c}`).join(", ")}.`);
console.log(`Reading a clock: ${n.clocked}; power not whole halves: ${n.notHalves}.`);
console.log(`A minute on: reading a clock ${n.ranClocked}; power not whole halves ${n.ranNotHalves}.`);
console.log(
  moved.size === 0
    ? "Written again: none as version 27, every store of power as stored."
    : `Written again, moved: ${[...moved].map(([k, c]) => `${k} ${c}`).join(", ")}.`,
);
const bad = n.unreadable + n.unstable + n.clocked + n.notHalves + n.ranClocked + n.ranNotHalves + moved.size;
process.exit(bad === 0 ? 0 : 1);
