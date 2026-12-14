// Grows the country past the first region, as Leaf does when its free homes run low (`src/grow.ts`): each region into
// <folder>/<n>/ (world.json, ground.png, sites.png, height.png), on from the regions already there.
// bun tools/grow.ts <regions> <folder> [seed] [town kinds short of gates...]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { growNext, type RegionData, roadChecks } from "../src/grow.ts";
import { firstRegion, joinRegions, readRegion } from "../src/regions.ts";
import { HEIGHT_STEP, TOWN_KINDS } from "../src/world.ts";
import { readGrey, writeGrey } from "./png.ts";

const DATA = join(import.meta.dir, "../data");

/** A region's pictures from its folder. */
const pictures = (at: string): Pick<RegionData, "ground" | "sites" | "height"> => ({
  ground: readGrey(readFileSync(join(at, "ground.png"))).bytes,
  sites: readGrey(readFileSync(join(at, "sites.png"))).bytes,
  height: readGrey(readFileSync(join(at, "height.png"))).bytes,
});

/** The regions in a folder (the first from data/), as many as are there in order. */
export function readGrown(dir: string): RegionData[] {
  const out: RegionData[] = [{ file: firstRegion(readFileSync(join(DATA, "world.json"), "utf8")), ...pictures(DATA) }];
  for (let n = 1; existsSync(join(dir, String(n), "world.json")); n++)
    out.push({
      file: readRegion(readFileSync(join(dir, String(n), "world.json"), "utf8")),
      ...pictures(join(dir, String(n))),
    });
  return out;
}

if (import.meta.main) {
  const [count, folder, seed] = [
    Number(process.argv[2] ?? 1),
    process.argv[3] ?? "grown",
    Number(process.argv[4] ?? 3),
  ];
  const made = readGrown(folder);
  const gates = process.argv.slice(5).map((name) => {
    const kind = TOWN_KINDS.find((k) => k === name);
    if (!kind) throw new Error(`Unknown town kind: ${name}`);
    return kind;
  });
  while (made.length <= count) {
    const started = performance.now();
    const next = growNext(seed, made, undefined, gates);
    const at = join(folder, String(made.length));
    mkdirSync(at, { recursive: true });
    writeFileSync(join(at, "world.json"), next.made.text);
    writeFileSync(join(at, "ground.png"), writeGrey(next.file.size, next.ground));
    writeFileSync(join(at, "sites.png"), writeGrey(next.file.size, next.sites));
    writeFileSync(join(at, "height.png"), writeGrey(next.file.size / HEIGHT_STEP, next.height));
    for (const said of [...next.passed.map((p) => `passed over ${p}`), ...next.made.warnings]) console.warn(said);
    const use = process.resourceUsage();
    console.log(
      `${next.made.report} (${((performance.now() - started) / 1000).toFixed(1)} s; peak ${Math.round(use.maxRSS / 1024)} MB, ${((use.userCPUTime + use.systemCPUTime) / 1e6).toFixed(1)} s of a core so far)`,
    );
    made.push(next);
  }
  // How the grown regions' roads lie: no run straight much past 150 tiles, and none along a region's edge.
  const world = joinRegions(made.map((m) => m.file));
  const checks = roadChecks(world, made[1]?.file.from.edges ?? world.edges.length);
  console.log(
    `roads: longest straight run ${checks.straight.toFixed(0)} tiles, longest along an edge ${checks.alongEdge} tiles`,
  );
}
