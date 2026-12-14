import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareYard, fill, pylons, rocketPad, THREE } from "./launch.ts";
import { launched } from "./longroadyard.ts";

const flight = { do: "flyIsland", from: 0, cargo: "observatory", price: 1_000_000, launches: 1, tick: 0 } as const;

describe("Sky Islands", () => {
  test("a rocket off a working pad lights the first island and still delivers to the depot", () => {
    const y = bareYard(32, 30, [27, 25]);
    const pad = rocketPad(y);
    pylons(y);
    fill(y, pad, THREE, 1_000);
    expect(F.play(y, flight, 1_000_000)).toHaveProperty("refused");
    F.step(y);
    expect(F.spareLaunches(y.launches)).toBe(1);
    expect(F.play(y, { ...flight, tick: y.tick }, 988_000)).not.toHaveProperty("refused");
    expect([y.sky.flights, F.spareLaunches(y.launches), y.depot[F.item("rocket")]]).toEqual(["o", 0, 1]);
  });

  for (const before of [1_000_000_000, 0xffff_ffff]) {
    test(`one more rocket after ${before} is still spendable and stays spent on a reload`, () => {
      const y = bareYard(32, 30, [27, 25]);
      const pad = rocketPad(y);
      pylons(y);
      fill(y, pad, THREE, 1_000);
      const n = F.ANY_ROCKET;
      y.launches.ever[n] = y.launches.spent[n] = before;
      F.step(y);
      expect(y.launches.ever[n]).toBe(before + 1);
      const ready = F.decode(F.encode(y), y.land);
      if (!ready) throw new Error("could not read a launched rocket");
      expect(F.spareLaunches(ready.launches)).toBe(1);
      expect(F.play(ready, { ...flight, tick: ready.tick }, 988_000)).not.toHaveProperty("refused");
      const text = F.encode(ready);
      const back = F.decode(text, y.land);
      if (!back) throw new Error("could not read a paid flight");
      expect([back.launches.ever[n], back.launches.spent[n]]).toEqual([before + 1, before + 1]);
      expect(F.spareLaunches(back.launches)).toBe(0);
      expect(F.encode(back)).toBe(text);
      expect(F.check(back)).toBe(F.check(ready));
    });
  }

  test("the high word of a launch count changes the check", () => {
    const y = F.create({ tier: 9, seed: 1 });
    y.launches.ever[F.ANY_ROCKET] = 1;
    const one = F.check(y);
    y.launches.ever[F.ANY_ROCKET] = 2 ** 32 + 1;
    expect(F.check(y)).not.toBe(one);
    expect(JSON.parse(F.encode(y)).v).toBe(F.LARGE_TOTALS);
  });

  test("a flight spends whole Coins and general launches, leaving story deliveries and specialist launches alone", () => {
    const y = launched(F.create({ tier: 9, seed: 1 }), [1, 0, 0, 0, 1]);
    y.depot[F.item("rocket")] = 17;
    y.till = F.MILLI + 42;
    expect(JSON.parse(F.encode(y))).not.toHaveProperty("sky");
    const old = F.decode(F.encode(y));
    if (!old) throw new Error("no yard");
    const result = F.play(old, flight, 999_999);
    if ("refused" in result) throw new Error(result.why);
    expect(result.coins?.map((row) => row.amount)).toEqual([1, -1_000_000]);
    expect(old.till).toBe(42);
    expect([...old.launches.spent]).toEqual([1, 0, 0, 0, 0]);
    expect([...old.launches.ever]).toEqual([...y.launches.ever]);
    expect(old.depot).toEqual(y.depot);
    expect(old.done).toEqual(y.done);
    expect(F.onIsland(old.sky, 1).map((p) => p.id)).toEqual(["observatory"]);
    expect(JSON.parse(F.encode(old)).v).toBe(F.SKY_ISLANDS);
  });

  test("a stale offer, a second press or a short purse changes neither the yard nor its launch log", () => {
    const y = launched(F.create({ tier: 11, seed: 1 }), [1]);
    y.till = 0;
    for (const [command, purse] of [
      [flight, 999_999],
      [{ ...flight, launches: 0 }, 1_000_000],
      [{ ...flight, price: 0 }, 1_000_000],
      [{ ...flight, cargo: "moth" }, 1_000_000],
      [{ do: "showIsland", island: 1, tick: 0 }, 1_000_000],
    ] as const) {
      const before = [F.encode(y), F.check(y)];
      expect(F.play(y, command, purse)).toHaveProperty("refused");
      expect([F.encode(y), F.check(y)]).toEqual(before);
    }
    expect(F.play(y, flight)).not.toHaveProperty("refused");
    const before = [F.encode(y), F.check(y)];
    expect(F.play(y, flight)).toHaveProperty("refused");
    expect(F.play(y, { ...flight, from: 1, cargo: "orchard", price: 4_000_000, launches: 5 })).toHaveProperty(
      "refused",
    );
    expect(F.play(y, { do: "raiseTrack", tick: 0, track: F.TRACK_IDS.indexOf("crates"), from: 0 })).toHaveProperty(
      "refused",
    );
    expect([F.encode(y), F.check(y)]).toEqual(before);
  });

  test("each island keeps its three choices beyond the last price step, across a reload and in a visitor's copy", () => {
    const y = launched(F.create({ tier: 11, seed: 1 }), [1_000]);
    const before = F.decode(F.encode(y, { seed: false }));
    if (!before) throw new Error("no copy");
    let paid = 0;
    for (let from = 0; from < 36; from++) {
      const { lot, price, launches, island } = F.nextFlight(from);
      const cargo = lot.choices[island % 3]?.id;
      const c = F.readCommand({ ...flight, cargo, from, price, launches });
      if (!c) throw new Error("command did not read");
      const landed = F.play(y, c);
      if ("refused" in landed) throw new Error(landed.why);
      paid -= landed.coins?.at(-1)?.amount ?? 0;
      expect(F.play(before, c)).not.toHaveProperty("refused");
      expect(F.check(y)).toBe(F.check(before));
      if (from === 29) expect(paid).toBe(1_100_000_000);
    }
    expect([paid, F.spareLaunches(y.launches)]).toEqual([1_500_000_000, 784]);
    const check = F.check(y);
    expect(F.play(y, { do: "showIsland", island: 2, tick: 0 })).not.toHaveProperty("refused");
    expect(F.check(y)).not.toBe(check);
    const text = F.encode(y);
    const back = F.decode(text);
    if (!back) throw new Error("sky did not read");
    expect([F.check(back), F.encode(back)]).toEqual([F.check(y), text]);
    expect(F.islandCount(back.sky)).toBe(12);
    expect(F.onIsland(back.sky, back.sky.show).map((c) => c.id)).toEqual(["windmill", "orchard", "moth"]);
    expect(F.onIsland(back.sky, 12).map((c) => c.id)).toEqual(["observatory", "redwood", "whale"]);
    for (const sky of [null, { flights: "r", show: 1 }, { flights: "og", show: 2 }, { flights: "og?", show: 1 }])
      expect(F.decode(JSON.stringify({ ...JSON.parse(text), sky }))).toBeNull();
  });

  test("a flight from an outpost is in the same sky and pays from the same till", () => {
    const home = launched(F.create({ tier: 11, seed: 1 }));
    const post = F.addOutpost(home, F.LAND, 12);
    home.till = 1_000_000 * F.MILLI;
    expect(F.play(home, { ...flight, site: 12 }, 0)).not.toHaveProperty("refused");
    expect([post.sky, home.sky, post.till, home.till]).toEqual([
      { flights: "o", show: 0 },
      { flights: "o", show: 0 },
      0,
      0,
    ]);
    expect(F.play(home, flight)).toHaveProperty("refused");
  });

  test("Top yards carries only the chosen island, and takes it down when the pin is cleared", () => {
    const y = launched(F.create({ tier: 11, seed: 1 }), [96]);
    const standing = () => F.FACTORY.standing?.(y)?.also ?? {};
    const original = standing();
    expect(F.islandOnShow(original)).toBeNull();
    for (let from = 0; from < 7; from++) {
      const { lot, price, launches, island } = F.nextFlight(from);
      const cargo = lot.choices[island - 1]?.id ?? lot.choices[0].id;
      expect(F.play(y, { ...flight, from, price, launches, cargo })).not.toHaveProperty("refused");
    }
    expect(standing()).toEqual(original);
    for (const island of [2, 1, 3]) {
      expect(F.play(y, { do: "showIsland", island, tick: 0 })).not.toHaveProperty("refused");
      const onShow = standing();
      expect(F.islandOnShow(onShow)).toEqual({ island, parts: F.onIsland(y.sky, island) });
      expect(F.islandOnShow({ ...onShow, skyGarden: -1 })).toBeNull();
    }
    expect(F.play(y, { do: "showIsland", island: 0, tick: 0 })).not.toHaveProperty("refused");
    expect(standing()).toEqual(original);
  });

  test("unknown cargo and invalid quotes cannot enter a batch", () => {
    for (const bad of [{ from: -1 }, { price: -1 }, { launches: 1.5 }, { cargo: "unknown" }, { cargo: 1 }])
      expect(F.readCommand({ ...flight, ...bad })).toBeNull();
  });
});
