// bun packages/country/tools/land-proof.ts <yards folder> [--part k/n]
// The real-yard proof of a site's land made from the world: each yard of a folder (read, never copied; named by 8
// characters; only counts said) takes the first home site of today's world that holds what it holds
// (`reachedPlots`), its land made from the world's files under `yardRule`, written and read back as a land record;
// then the placed check (`placedDifferences`): placed there and run an hour, against the same yard run the hour where
// it stands, in everything it holds. Exits 1 on any difference, or a yard no site holds.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { forgetting, landsBeside, yardsIn, yardText } from "@sequoia-leaf/factory/review/exact.ts";
import { placedDifferences } from "@sequoia-leaf/factory/review/placed.ts";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { holds, landParts, yardRule } from "../src/site.ts";
import { worldSiteGround } from "../src/world.ts";

const [folder = "", ...flags] = process.argv.slice(2);
const at = flags.indexOf("--part");
const [part = 0, parts = 1] = (at >= 0 ? (flags[at + 1] ?? "0/1") : "0/1").split("/").map(Number);
const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const ground = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  // Each site's outline (sites.png), as Leaf's server and first-check.ts make and judge its land.
  sites: readGrey(readFileSync(data("sites.png"))).bytes,
};
const homes = world.sites.flatMap((s, place) => (s.kind === "home" ? [{ s, place }] : []));
const id = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex");

let [apart, unplaced, n] = [0, 0, -1];
for (const { yard, file } of yardsIn(folder)) {
  if (++n % parts !== part) continue;
  const text = yardText(file);
  const y = F.decode(forgetting(text), landsBeside(file));
  if (y === null) continue;
  const reached = F.reachedPlots(y);
  const home = homes.find(({ s, place }) => holds(worldSiteGround(ground, s, place), yardRule(y)));
  if (home === undefined) {
    unplaced++;
    console.log(JSON.stringify({ yard: yard.slice(0, 8), held: reached.length, site: null }));
    continue;
  }
  const record = F.landText(landParts(worldSiteGround(ground, home.s, home.place), yardRule(y)));
  const land = F.landFromRecord(record, id(record));
  if (land === null) throw new Error(`the land of site ${home.s.id} does not read back`);
  const differences = placedDifferences(yard.slice(0, 8), text, 0, land);
  apart += differences.length;
  console.log(
    JSON.stringify({
      yard: yard.slice(0, 8),
      held: reached.length,
      site: home.s.id,
      plots: land.plots.length,
      differences: differences.length,
      ...(differences.length > 0 ? { first: differences.slice(0, 3).map((d) => d.field) } : {}),
    }),
  );
}
console.log(JSON.stringify({ apart, unplaced }));
process.exit(apart > 0 || unplaced > 0 ? 1 : 0);
