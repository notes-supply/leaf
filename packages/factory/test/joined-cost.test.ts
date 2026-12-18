import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { giveJoined, sentJoined } from "../src/joinedwork.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const land = bareLand(16, 12, [], [11, 5]);
const logs = F.item("deadfall");
const plank = F.item("plank");
const tiles = Array.from({ length: 36 }, (_, j) => (2 + Math.floor(j / 6)) * land.w + 2 + (j % 6));
const ticks = 12;

function line(joined: boolean) {
  const y = F.create({ land, tier: 5 });
  for (const t of tiles) F.place(y, t, F.MILL, 0, 1);
  if (joined) must(y, { do: "joinMachines", x: 2, y: 2, on: true });
  y.powered = true;
  y.lit.fill(1);
  y.open = { ...y.open, depot: 200 };
  const wire = F.rewire(y);
  const group = wire.joined[0]?.group;
  const h = y.holders;
  const rows = tiles.map((t) => F.holderOf(y, t));
  function load() {
    if (group) {
      while (h.out[group.r] !== F.NONE) sentJoined(y, group);
      for (let j = 0; j < tiles.length; j++) giveJoined(F.KIT, y, group, logs, wire);
    } else
      for (const r of rows) {
        h.out[r] = F.NONE;
        F.put(h, r, logs);
      }
  }
  function run() {
    for (let j = 0; j < ticks; j++) F.step(y);
  }
  return { wire, load, run, finished: () => rows.filter((r) => h.out[r] === plank).length };
}

test("A 6 × 6 Mill runs one worker and one handoff for the output and power of 36 Mills", () => {
  const single = line(false),
    joined = line(true);
  expect(single.wire.work).toHaveLength(36);
  expect(joined.wire.work).toHaveLength(1);
  expect(joined.wire.handSteps).toHaveLength(1);
  expect(joined.wire.demand).toBe(single.wire.demand);
  for (let lap = 0; lap < 3; lap++)
    for (const setup of [single, joined]) {
      setup.load();
      setup.run();
      expect(setup.finished()).toBe(36);
    }
});

if (Bun.env.GITHUB_ACTIONS === "true")
  test("Measure the active 6 × 6 Mill tick with loading and collection outside the sample", () => {
    const single = line(false),
      joined = line(true);
    const laps = 300;
    function sample(s: ReturnType<typeof line>) {
      let ns = 0;
      for (let lap = 0; lap < laps; lap++) {
        s.load();
        const start = Bun.nanoseconds();
        s.run();
        ns += Bun.nanoseconds() - start;
      }
      expect(s.finished()).toBe(36);
      return ns / (laps * ticks);
    }
    sample(single);
    sample(joined);
    const apart: number[] = [],
      together: number[] = [];
    for (let j = 0; j < 11; j++) {
      if (j % 2) apart.push(sample(single));
      together.push(sample(joined));
      if (!(j % 2)) apart.push(sample(single));
    }
    const median = (values: number[]) => Math.round(values.toSorted((a, b) => a - b)[5] ?? 0);
    console.log(
      `Works tick for 36 Mills, joined ${median(together)} ns/tick, separate ${median(apart)} ns/tick, median of 11 samples of ${laps * ticks} active ticks`,
    );
  });
