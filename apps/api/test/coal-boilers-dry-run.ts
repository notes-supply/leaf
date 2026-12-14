// leaf-dry: play_state works_lands -> yards unreadable boilers yardsWithBoilers took yardsTook coalHeld
// bun apps/api/test/coal-boilers-dry-run.ts <database path>
// Coal burns in a boiler (13-12, the lead), on a database opened read-only: only counts leave (no player, no name, no id).
// For every yard and its outposts: the boilers standing, and those that take coal within ten minutes (6,000 ticks) under
// these rules, looked at every minute: coal points at a boiler there today, and would burn now.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const TICKS = 6000;
const EVERY = 60;
const COAL = F.item("coal");
const BOILER = F.kind("boiler");

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/coal-boilers-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

/** Each place's boilers, by its own tile. */
const boilersOf = (p: F.Yard): number[] => Array.from(p.kind.keys()).filter((i) => p.kind[i] === BOILER);
/** Whether the boiler on tile `i` holds coal or burns it. */
const onCoal = (p: F.Yard, i: number): boolean => {
  const r = F.holderOf(p, i);
  return F.held(p.holders, r, COAL) > 0 || ((p.holders.fuel[r] ?? 0) > 0 && p.holders.making[r] === COAL);
};

const n = { yards: 0, unreadable: 0, boilers: 0, yardsWithBoilers: 0, took: 0, yardsTook: 0, coalHeld: 0 };

for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .iterate()) {
  n.yards++;
  const y = F.decode(state, landsOf(state, bodies(state)));
  if (y === null) {
    n.unreadable++;
    continue;
  }
  const places = [y, ...y.outposts];
  const boilers = places.map(boilersOf);
  const count = boilers.reduce((s, b) => s + b.length, 0);
  if (count === 0) continue;
  n.boilers += count;
  n.yardsWithBoilers++;
  const took = places.map(() => new Set<number>());
  for (let t = 0; t < TICKS; t++) {
    F.step(y);
    if (t % EVERY !== 0) continue;
    places.forEach((p, k) => {
      for (const i of boilers[k] ?? []) if (onCoal(p, i)) took[k]?.add(i);
    });
  }
  const yard = took.reduce((s, b) => s + b.size, 0);
  n.took += yard;
  if (yard > 0) n.yardsTook++;
  places.forEach((p, k) => {
    for (const i of boilers[k] ?? []) n.coalHeld += F.held(p.holders, F.holderOf(p, i), COAL);
  });
}

console.log(JSON.stringify(n));
process.exit(n.unreadable === 0 ? 0 : 1);
