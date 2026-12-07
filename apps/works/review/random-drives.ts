/**
 * Drives in the pony trap over the baked country (`test/drives.ts`: from places of every kind to places
 * of every kind, each arriving or saying why it stopped):
 *
 *     bun apps/works/review/random-drives.ts <parts-dir> [drives] [seed]
 *
 * `<parts-dir>` holds the country's parts as Leaf bakes them (`<code>-waters.bin`, `-base.bin`, each
 * town's and stretch's), all taken in, so every drive's land is there as it is read. `STARVE=<ms>`
 * starves the searches' clock (2 or more: every slice spent before its turn), and `JUMPS=<seed>` makes
 * it jump now and then, each the same on any machine;
 * `SKIP=<n>` drives only from drive `n` of the batch on. Printed: each drive, then the counts; it exits 1
 * where any stopped in silence or was still going when its time ran out.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { partIn, regionOn } from "../src/country.ts";
import { droveWords, randomDrives } from "../test/drives.ts";

const [dir = "", drives = "40", seed = "7"] = process.argv.slice(2);
if (dir === "") throw new Error("Usage: bun apps/works/review/random-drives.ts <parts-dir> [drives] [seed]");
const [starve, jumps] = [Number(process.env.STARVE ?? 0), Number(process.env.JUMPS ?? 0)];

const files = readdirSync(dir);
const read = (part: string): Uint8Array => {
  const f = files.find((n) => n.endsWith(`-${part}.bin`));
  if (f === undefined) throw new Error(`No ${part} part in ${dir}`);
  return new Uint8Array(readFileSync(join(dir, f)));
};
const region = regionOn(read("waters"), read("base"));
if (region === null) throw new Error("The waters did not read");
for (const f of files) {
  const m = /-((town|stretch)-[0-9-]+)\.bin$/.exec(f);
  if (m?.[1] === undefined) continue;
  // Every part taken in whole, at once.
  const steps = partIn(region.layout, m[1], new Uint8Array(readFileSync(join(dir, f))));
  while (steps.next().done !== true);
}

const ended = randomDrives(
  region,
  { drives: Number(drives), seed: Number(seed), starve, jumps, skip: Number(process.env.SKIP ?? 0) },
  (d) => console.log(droveWords(d, starve > 0 || jumps > 0)),
);
const count = (e: string): number => ended.filter((d) => d.ended === e).length;
console.log(
  `${ended.length} drives${starve > 0 ? `, the clock starved (${starve} ms a read),` : ""}${jumps > 0 ? `, the clock jumping (seed ${jumps}),` : ""} in ${Math.round(process.uptime())} s: ${count("arrived")} arrived, ${count("said")} said why they stopped, ${count("silent")} stopped in silence, ${count("time")} still going when their time ran out.`,
);
process.exit(count("silent") + count("time") > 0 ? 1 : 0);
