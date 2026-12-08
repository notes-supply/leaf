/**
 * Drives in the pony trap over the baked country (`test/drives.ts`: from places of every kind to places
 * of every kind, each arriving or saying why it stopped):
 *
 *     bun apps/works/review/random-drives.ts <parts-dir> [drives] [seed]
 *
 * `<parts-dir>` holds the country's parts as Leaf bakes them (`<code>-waters.bin`, `-base.bin`, each
 * town's and stretch's), all taken in, so every drive's land is there as it is read. `STARVE=<ms>`
 * starves the searches' clock (2 or more: every slice spent before its turn), and `JUMPS=<seed>` makes
 * it jump now and then, and `DELAY=<seconds>` holds each search's answer that long, each the same on any
 * machine;
 * `SKIP=<n>` drives only from drive `n` of the batch on. Printed: each drive, then the counts; it exits 1
 * where any stopped in silence or was still going when its time ran out.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { partIn, regionOn } from "../src/country.ts";
import { droveWords, randomDrives, ridersSaw } from "../test/drives.ts";

const [dir = "", drivesText = "40", seedText = "7"] = process.argv.slice(2);
if (dir === "") throw new Error("Usage: bun apps/works/review/random-drives.ts <parts-dir> [drives] [seed]");
/** A whole number of at least `least`, as given; refused otherwise, so a proof never runs none and says nothing. */
function whole(text: string, what: string, least: number): number {
  const n = Number(text);
  if (!Number.isInteger(n) || n < least)
    throw new Error(`${what} must be a whole number of at least ${least}, not "${text}"`);
  return n;
}
const [drives, seed] = [whole(drivesText, "drives", 1), whole(seedText, "seed", 0)];
const [starve, jumps, delay] = [
  Number(process.env.STARVE ?? 0),
  Number(process.env.JUMPS ?? 0),
  Number(process.env.DELAY ?? 0),
];

// One build of one seed's country (`plan-…-<code>-<seed>-<part>.bin`, `keptName`): a folder that holds parts of
// more than one is refused, as is one missing its waters or base. Parts of two builds give a country of neither.
const PART = /^(.+)-(waters|base|(?:town|stretch)-[0-9-]+)\.bin$/;
const named = readdirSync(dir).flatMap((f) => {
  const m = PART.exec(f);
  return m?.[1] === undefined || m[2] === undefined ? [] : [{ file: f, build: m[1], part: m[2] }];
});
const builds = [...new Set(named.map((n) => n.build))];
if (builds.length !== 1)
  throw new Error(`${dir} must hold the parts of one build and seed, not ${builds.length}: ${builds.join(", ")}`);
const read = (part: string): Uint8Array => {
  const f = named.find((n) => n.part === part);
  if (f === undefined) throw new Error(`No ${part} part in ${dir}`);
  return new Uint8Array(readFileSync(join(dir, f.file)));
};
const region = regionOn(read("waters"), read("base"));
if (region === null) throw new Error("The waters did not read");
for (const n of named) {
  if (n.part === "waters" || n.part === "base") continue;
  // Every part taken in whole, at once.
  const steps = partIn(region.layout, n.part, new Uint8Array(readFileSync(join(dir, n.file))));
  while (steps.next().done !== true);
}

const ended = randomDrives(region, { drives, seed, starve, jumps, delay, skip: Number(process.env.SKIP ?? 0) }, (d) =>
  console.log(droveWords(d, starve > 0 || jumps > 0)),
);
const count = (e: string): number => ended.filter((d) => d.ended === e).length;
console.log(
  `${ended.length} drives${starve > 0 ? `, the clock starved (${starve} ms a read),` : ""}${jumps > 0 ? `, the clock jumping (seed ${jumps}),` : ""} in ${Math.round(process.uptime())} s: ${count("arrived")} arrived, ${count("said")} said why they stopped, ${count("silent")} stopped in silence, ${count("time")} still going when their time ran out.`,
);
const r = ridersSaw(ended);
console.log(
  `Riders saw: ${r.offRoad} frames off every lane and road once on one (the longest ${r.offLongest.toFixed(1)} s), up to ${r.toRoad.toFixed(1)} s to come onto one; off their course ${Math.round(r.off)} px at most, ${r.against} frames against it, ${r.stood} standing with nothing to wait on, ${r.turns} turns round where it stood, ${r.waits} waits for the way on (the longest ${r.longest.toFixed(1)} s), ${Math.round(r.fast)} px/s over a bend's pace at most, braking ${Math.round(r.brake)} px/s² at hardest on the way and ${Math.round(r.stop)} coming to stand at the end, ${r.bumps} bumps, ${r.rises} rises of the way left.`,
);
process.exit(count("silent") + count("time") > 0 ? 1 : 0);
