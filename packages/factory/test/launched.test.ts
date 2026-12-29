/**
 * Tier 8's launches made by the real rules (`launchyard.ts`): a staged yard fires Pipwick's test
 * rocket from a pad with 2 chargers at grade I, then launches the guild's rocket from a pad with banks
 * of chargers III at its four doors, and finishes "Something to point up" and "The first launch".
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareYard, chargedIn, fill, pylons, rocketPad, THREE } from "./launch.ts";
import { launchYard, MAIN } from "./launchyard.ts";

const TESTFIRING = F.goal("testfiring");
const LAUNCH = F.goal("launch");

describe("tier 8's launches, by the real rules", () => {
  test("a staged yard fires its test rocket, then launches its rocket, and finishes the test firing and the commission", () => {
    const y = launchYard();
    expect(F.GOALS[y.hand]?.id).toBe("testfiring");
    for (let k = 0; k < 300; k++) F.step(y);
    expect([F.power(y).speed, F.power(y).demand]).toEqual([100, 1960]);
    const pad = F.at(y, MAIN[0], MAIN[1]);
    let fired = -1;
    let most = 0;
    while (!y.done.includes(LAUNCH) && y.tick < 30_000) {
      F.step(y);
      if (fired < 0 && y.done.includes(TESTFIRING)) fired = y.tick;
      most = Math.max(most, chargedIn(y, pad));
    }
    console.log(
      `test rocket at tick ${fired}; the rocket at tick ${y.tick}, its pad holding ${most} charged cells at most`,
    );
    expect([fired > 0, y.done.includes(LAUNCH), y.tick < 6000]).toEqual([true, true, true]);
    // The test firing came first; each launch reached the depot once; the rocket counts as any launch.
    expect([
      y.done.indexOf(TESTFIRING) < y.done.indexOf(LAUNCH),
      y.depot[F.item("testrocket")],
      y.depot[F.item("rocket")],
    ]).toEqual([true, 1, 1]);
    expect([...y.launches.ever]).toEqual([1, 0, 0, 0, 0]);
    expect(y.news.some((n) => n.kind === "done" && n.goal === "launch")).toBe(true);
    expect(F.NODES[LAUNCH]?.gift?.id).toBe("sky-beacon");
    // Its postcard names the light the first launch put in the town's sky; before it, none.
    expect([F.postcard(y).sky, "sky" in F.postcard(launchYard())]).toEqual([["sky-beacon"], false]);
  }, 120_000);
});

const crates = { do: "raiseTrack", track: F.TRACK_IDS.indexOf("crates"), from: 0 } as const;

describe("spending rocket launches on endless research", () => {
  const anyLaunch = F.LAUNCH_KINDS.indexOf("any");
  test("a rocket off a working pad still delivers to the depot and pays for Crate size", () => {
    const y = bareYard(32, 30, [27, 25], 11);
    const pad = rocketPad(y);
    pylons(y);
    fill(y, pad, THREE, 1_000);
    expect(F.play(y, { ...crates, tick: 0 })).toHaveProperty("refused");
    F.step(y);
    expect(y.launches.ever[anyLaunch]).toBe(1);
    expect(F.play(y, { ...crates, tick: y.tick })).not.toHaveProperty("refused");
    expect([y.launches.spent[anyLaunch], y.depot[F.item("rocket")]]).toEqual([1, 1]);
  });

  for (const before of [1_000_000_000, 0xffff_ffff]) {
    test(`one more rocket after ${before} is still spendable and stays spent on a reload`, () => {
      const y = bareYard(32, 30, [27, 25], 11);
      const pad = rocketPad(y);
      pylons(y);
      fill(y, pad, THREE, 1_000);
      const n = anyLaunch;
      y.launches.ever[n] = y.launches.spent[n] = before;
      F.step(y);
      expect(y.launches.ever[n]).toBe(before + 1);
      const ready = F.decode(F.encode(y), y.land);
      if (!ready) throw new Error("could not read a launched rocket");
      expect(F.play(ready, { ...crates, tick: ready.tick })).not.toHaveProperty("refused");
      const text = F.encode(ready);
      const back = F.decode(text, y.land);
      if (!back) throw new Error("could not read a spent launch");
      expect([back.launches.ever[n], back.launches.spent[n]]).toEqual([before + 1, before + 1]);
      expect(F.encode(back)).toBe(text);
      expect(F.check(back)).toBe(F.check(ready));
    });
  }

  test("the high word of a launch count changes the check", () => {
    const y = F.create({ tier: 9, seed: 1 });
    y.launches.ever[anyLaunch] = 1;
    const one = F.check(y);
    y.launches.ever[anyLaunch] = 2 ** 32 + 1;
    expect(F.check(y)).not.toBe(one);
    expect(JSON.parse(F.encode(y)).v).toBe(F.LARGE_TOTALS);
  });
});
