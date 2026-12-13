// leaf-dry: play_state works_lands world_homes world_regions -> yards holed holes laid held heldPrice heldMoved heldSmaller heldOther refused dearer cheaper same plotsBefore plotsAfter ownedBefore ownedAfter plotsLaidFewer mostLaidFewer slowestMs unfinished rssPeakMiB plotsNew
// ./leaf gate HEAD --dry holes. Each yard whose land left ground inside its home's outline on no plot, laid again on its
// own home as the sweep lays it (`holesRelay`): laid or held, what the gate held it for, and the price of the plot it
// could buy next before and after.
import { Database } from "bun:sqlite";

import type { WorldGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import type { Site } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";
import { firstRegion, readRegion } from "@sequoia-leaf/world/regions";

import { holesRelay, ownedTiles } from "../src/world/holes.ts";
import { type Home, landsOf, siteIn, worldGround } from "../src/world/land.ts";
import { cheapestOf } from "../src/world/relay-gate.ts";

const path = process.argv[2];
if (!path) throw new Error("Expected a snapshot path");
const db = new Database(path, { readonly: true });
const first = firstRegion(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text());
const homes = new Map<number, Home>();
const firstGround = worldGround(first.size);
first.sites.forEach((site: Site, place: number) => homes.set(site.id, { ground: firstGround, site, place }));
const rows = db.query<{ file: string; ground: Uint8Array; sites: Uint8Array; height: Uint8Array }, []>(
  "SELECT file, ground, sites, height FROM world_regions ORDER BY region",
);
for (const row of rows.iterate()) {
  const file = readRegion(row.file);
  const ground: WorldGround = {
    size: file.size,
    ground: readGrey(row.ground).bytes,
    height: readGrey(row.height).bytes,
    sites: readGrey(row.sites).bytes,
  };
  file.sites.forEach((site, place) => homes.set(site.id, { ground, site: siteIn(site, file.at), place }));
}
/** Plots for sale on a yard's land. */
const sale = (y: F.Yard) => y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale").length;
const counts = {
  yards: 0,
  holed: 0,
  holes: 0,
  laid: 0,
  held: 0,
  heldPrice: 0,
  heldMoved: 0,
  heldSmaller: 0,
  heldOther: 0,
  refused: 0,
  dearer: 0,
  cheaper: 0,
  same: 0,
  plotsBefore: 0,
  plotsAfter: 0,
  ownedBefore: 0,
  ownedAfter: 0,
  plotsLaidFewer: 0,
  mostLaidFewer: 0,
  slowestMs: 0,
  unfinished: 0,
  rssPeakMiB: 0,
  plotsNew: 0,
};
// The gate's Job stops at 360 s: past 240 s the yards left are counted, not laid.
const started = performance.now();
const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const yards = db.query<{ state: string; site: number }, []>(
  "SELECT s.state, h.site FROM play_state s JOIN world_homes h ON h.player_id = s.player_id WHERE s.game = 'works'",
);
for (const { state, site } of yards.iterate()) {
  counts.yards++;
  const home = homes.get(site);
  if (home === undefined) continue;
  if (performance.now() - started > 240_000) {
    counts.unfinished++;
    continue;
  }
  const bodies = new Map<string, string>();
  for (const id of F.landsNamed(state)) {
    const record = land.get(id);
    if (record) bodies.set(id, record.body);
  }
  const t0 = performance.now();
  const done = holesRelay(home, state, bodies);
  counts.slowestMs = Math.max(counts.slowestMs, Math.round(performance.now() - t0));
  counts.rssPeakMiB = Math.max(counts.rssPeakMiB, Math.round(process.memoryUsage().rss / 2 ** 20));
  if (done.holes === 0) continue;
  const land8 = (F.landsNamed(state)[0] ?? "").slice(0, 8);
  const ms = Math.round(performance.now() - t0);
  const said = (r: string, worst = 0) =>
    console.error(`land ${land8}: holes ${done.holes} ${r} ${ms} ms, worst plot laid fewer ${worst}, error ok`);
  counts.holed++;
  counts.holes += done.holes;
  if ("refused" in done.laid) {
    counts.refused++;
    said(`refused (${done.laid.why})`);
    continue;
  }
  const before = F.decode(state, landsOf(state, bodies));
  const after = F.decode(
    done.laid.text,
    landsOf(done.laid.text, new Map([...bodies, [done.laid.record.id, done.laid.record.body]])),
  );
  if (before === null || after === null) {
    counts.refused++;
    continue;
  }
  counts.plotsNew += after.land.plots.length - before.land.plots.length;
  counts.plotsBefore += sale(before);
  counts.plotsAfter += sale(after);
  const [had, has] = [ownedTiles(before, true), ownedTiles(after, true)];
  let worst = 0;
  for (const [id, n] of had) {
    const fewer = n - (has.get(id) ?? 0);
    worst = Math.max(worst, fewer);
    counts.ownedBefore += n;
    if (fewer > 0)
      [counts.plotsLaidFewer, counts.mostLaidFewer] = [
        counts.plotsLaidFewer + 1,
        Math.max(counts.mostLaidFewer, fewer),
      ];
  }
  for (const n of has.values()) counts.ownedAfter += n;
  const [was, is] = [cheapestOf(before), cheapestOf(after)];
  if (is > was) counts.dearer++;
  else if (is < was) counts.cheaper++;
  else counts.same++;
  said(
    done.held.length === 0
      ? `laid, owned ${[...had.values()].reduce((a, b) => a + b, 0)} -> ${[...has.values()].reduce((a, b) => a + b, 0)}`
      : `held (${done.held.join(", ")})`,
    worst,
  );
  if (done.held.length === 0) {
    counts.laid++;
    continue;
  }
  counts.held++;
  if (done.held.includes("price")) counts.heldPrice++;
  if (done.held.includes("pieces moved")) counts.heldMoved++;
  if (done.held.includes("plot smaller")) counts.heldSmaller++;
  if (done.held.some((h) => h !== "price" && h !== "pieces moved" && h !== "plot smaller")) counts.heldOther++;
}
console.log(JSON.stringify(counts));
if (counts.held > 0 || counts.refused > 0) process.exitCode = 1;
