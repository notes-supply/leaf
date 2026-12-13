// leaf-dry: play_state works_lands world_homes world_outposts world_regions -> regions sites homes outposts yards unread badSites
// ./leaf gate HEAD --dry world. Check the inputs to a move before testing the move itself.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";
import { firstRegion, joinRegions, readRegion } from "@sequoia-leaf/world/regions";

import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (!path) throw new Error("Expected a snapshot path");
const db = new Database(path, { readonly: true });
const first = firstRegion(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text());
const grown = db.query<{ file: string }, []>("SELECT file FROM world_regions ORDER BY region").all();
const world = joinRegions([first, ...grown.map(({ file }) => readRegion(file))]);
const sites = new Map(world.sites.map((s) => [s.id, s.kind]));
const counts = {
  regions: world.regions.length,
  sites: sites.size,
  homes: 0,
  outposts: 0,
  yards: 0,
  unread: 0,
  badSites: 0,
};

const claims = db.query<{ site: number; kind: "home" | "outpost" }, []>(
  "SELECT site, 'home' AS kind FROM world_homes UNION ALL SELECT site, 'outpost' FROM world_outposts",
);
for (const { site, kind } of claims.iterate()) {
  if (kind === "home") counts.homes++;
  else counts.outposts++;
  if (sites.get(site) !== kind) counts.badSites++;
}

const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const yards = db.query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works'");
for (const { state } of yards.iterate()) {
  counts.yards++;
  const bodies = new Map<string, string>();
  for (const id of F.landsNamed(state)) {
    const record = land.get(id);
    if (record) bodies.set(id, record.body);
  }
  if (!F.decode(state, landsOf(state, bodies))) counts.unread++;
}
console.log(JSON.stringify(counts));
if (counts.unread || counts.badSites || !counts.yards) process.exitCode = 1;
