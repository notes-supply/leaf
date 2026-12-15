/** bun apps/works/review/arm-shots.ts <out> [chromium|firefox] [short|both|beside|four]
 * The gear has to leave the feeder, ride the arm, then arrive on the
 * receiving belt at the right tick. Hold just before landing as well. */
import { resolve } from "node:path";

import { type Checked, does, playShots, ready } from "./shots.ts";

const [out, only = "", mode] = process.argv.slice(2);
if (!out) throw Error("Give a folder for the pictures.");
const short = mode === "short" || mode === "beside";
const both = mode === "both";
const four = mode === "four";
const duration = four ? 28 : both ? 24 : short ? 8 : 16;
const plan: Checked[] = [
  ["size", 1440, 900],
  ready("arms"),
  [["eval", "(arms.frames(), 'continuous')"], "continuous"],
  ["wait", 470],
  does("arms.look()"),
  ["move", 1, 1],
  ["wait", 480],
];
const frames = four
  ? [0, 3, 6.75, 7, 10, 14, 18, 22]
  : both
    ? [0, 2, 4, 5.75, 6, 8, 11, 14, 17, 20]
    : short
      ? [0, 1, 2, 3, 5, 7]
      : [0, 2, 5, 7, 9, 12, 14];
for (const tick of [...frames, duration - 0.25, duration, duration + 3, duration + 5]) {
  const where = tick === 0 ? "belt" : tick < duration ? "arm" : tick === duration + 5 ? "crate" : "landed";
  plan.push([["eval", `arms.tick(${tick})`], where], ["wait", 140], ["shot", `arm-${tick}`]);
  if (both && tick === 6) {
    for (const z of [4, 2, 1, 0, 8]) {
      const width = z * 16 || 8;
      plan.push([["eval", `arms.scale(${z})`], String(width)], ["wait", 390], ["shot", `at-${width}`]);
    }
    plan.push(
      ["moveAt", "arms.joint()"],
      ["wait", 780],
      [["eval", "arms.underJoint()"], "brick"],
      ["shot", "joint-hover"],
      ["tapAt", "arms.joint()"],
      ["wait", 280],
      [["eval", "arms.underJoint()"], "belt"],
      ["shot", "joint-press"],
      ["key", "Escape"],
      ["move", 1, 1],
    );
  }
}
if (both) {
  plan.push([["eval", "arms.tick(73)"], "crate"], [["eval", "arms.busy()"], "20"]);
  for (const z of [3, 2, 1]) {
    plan.push([["eval", `arms.scale(${z},true)`], String(z * 16)], ["wait", 390], ["shot", `packed-${z * 16}`]);
  }
}
if (await playShots("arms", resolve(out), only, plan, mode ? `?${mode}` : "")) process.exitCode = 1;
