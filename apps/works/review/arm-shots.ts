/** bun apps/works/review/arm-shots.ts <out> [chromium|firefox] [short]
 * The gear has to leave the feeder, ride the arm, then arrive on the
 * receiving belt at the right tick. Hold just before landing as well. */
import { resolve } from "node:path";

import { type Checked, does, playShots, ready } from "./shots.ts";

const [out, only = "", mode] = process.argv.slice(2);
if (!out) throw Error("Give a folder for the pictures.");
const short = mode === "short";
const duration = short ? 8 : 16;
const plan: Checked[] = [
  ["size", 1440, 900],
  ready("arms"),
  ["wait", 470],
  does("arms.look()"),
  ["move", 1, 1],
  ["wait", 480],
];
for (const tick of short ? [0, 1, 3, 5, 7, 7.75, 8] : [0, 2, 5, 7, 9, 12, 14, 15.75, 16, 19, 21]) {
  const where = tick === 0 ? "belt" : tick < duration ? "arm" : tick === 21 ? "crate" : "landed";
  plan.push([["eval", `arms.tick(${tick})`], where], ["wait", 140], ["shot", `arm-${tick}`]);
}
if (await playShots("arms", resolve(out), only, plan, short ? "?short" : "")) process.exitCode = 1;
