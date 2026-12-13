// bun packages/country/tools/outpost-seams.ts
// Every outpost gate of the repository's world, its land made under today's outpost rule (`gateRule`): its town's kind,
// its road from the capital's square, its richness, the seam tiles of each thing laid, how many a line from the house
// reaches, and the plots they lie on (by their place in the land's list; 0 is the house's). A gate whose land is refused,
// or comes out with fewer seam tiles than its rule holds or one the house cannot reach, is said and fails the run.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { NONE } from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { seamsLaid } from "../src/seams.ts";
import { landOr } from "../src/site.ts";
import { gateRule, gateSeams, type WorldGround, worldSiteGround } from "../src/world.ts";

const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const ground: WorldGround = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: readGrey(readFileSync(data("sites.png"))).bytes,
};

let failed = 0;
const totals = { gates: 0, tiles: 0, reached: 0, starters: 0, powered: 0 };
console.log("| site | town kind | road tiles | rich | seam tiles | reached | starters in the house's power | plots |");
console.log("|---|---|---:|---:|---|---:|---:|---|");
for (const [place, site] of world.sites.entries()) {
  if (site.kind !== "outpost") continue;
  totals.gates++;
  const at = gateSeams(world, site);
  const t0 = performance.now();
  const parts = landOr(worldSiteGround(ground, site, place), gateRule(world, site));
  const ms = Math.round(performance.now() - t0);
  if ("refused" in parts) {
    failed++;
    console.log(`| ${site.id} | ${at.kind} | ${at.road ?? "none"} | ${at.rich} | refused: ${parts.refused} | | | |`);
    continue;
  }
  const laid = seamsLaid(parts, parts.deposit, parts.rich ?? new Uint8Array(parts.w * parts.h), parts.depot);
  const want = at.tiles.reduce((s, [, n]) => s + n, 0);
  const got = at.tiles.map(([d, n]) => `${laid.tiles[d] ?? 0}/${n} ${d}`).join(", ");
  const whole =
    at.tiles.every(([d, n]) => (laid.tiles[d] ?? 0) === n) && laid.reached === want && laid.powered === laid.starters;
  if (!whole) failed++;
  totals.tiles += want;
  totals.reached += laid.reached;
  totals.starters += laid.starters;
  totals.powered += laid.powered;
  const onPlots = laid.plots.filter((p) => p !== NONE).join(" ");
  console.log(
    `| ${site.id} | ${at.kind} | ${at.road ?? "none"} | ${at.rich} | ${got} | ${laid.reached}/${want} | ${laid.powered}/${laid.starters}${whole ? "" : " FAIL"} | ${onPlots} (${ms} ms) |`,
  );
}
console.log(
  `\n${totals.gates} gates; ${totals.gates - failed} whole; ${totals.reached} of ${totals.tiles} seam tiles reached from the house; ${totals.powered} of ${totals.starters} starter seams within the house's power`,
);
if (failed > 0) process.exit(1);
