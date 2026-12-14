import { describe, expect, test } from "bun:test";

import { sitedLand } from "../review/sited.ts";
import * as F from "../src/index.ts";
import { skyRefund } from "../src/islands.ts";
import { bareYard, fill, pylons, rocketPad, THREE } from "./launch.ts";
import { launched } from "./longroadyard.ts";

const crates = { do: "raiseTrack", track: F.TRACK_IDS.indexOf("crates"), from: 0 } as const;

describe("rocket launches after Sky Islands", () => {
  test("the refund covers partial islands and every flight past the last price step", () => {
    expect(skyRefund(0)).toEqual({ coins: 0, launches: 0 });
    expect(skyRefund(1)).toEqual({ coins: 1_000_000, launches: 1 });
    expect(skyRefund(5)).toEqual({ coins: 30_000_000, launches: 24 });
    expect(skyRefund(36)).toEqual({ coins: 1_500_000_000, launches: 216 });
  });

  test("a rocket off a working pad still delivers to the depot and pays for Crate size", () => {
    const y = bareYard(32, 30, [27, 25], 11);
    const pad = rocketPad(y);
    pylons(y);
    fill(y, pad, THREE, 1_000);
    expect(F.play(y, { ...crates, tick: 0 })).toHaveProperty("refused");
    F.step(y);
    expect(F.spareLaunches(y.launches)).toBe(1);
    expect(F.play(y, { ...crates, tick: y.tick })).not.toHaveProperty("refused");
    expect([F.spareLaunches(y.launches), y.depot[F.item("rocket")]]).toEqual([0, 1]);
  });

  for (const before of [1_000_000_000, 0xffff_ffff]) {
    test(`one more rocket after ${before} is still spendable and stays spent on a reload`, () => {
      const y = bareYard(32, 30, [27, 25], 11);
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
      expect(F.play(ready, { ...crates, tick: ready.tick })).not.toHaveProperty("refused");
      const text = F.encode(ready);
      const back = F.decode(text, y.land);
      if (!back) throw new Error("could not read a spent launch");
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

  test("an old yard keeps its islands through play and reloads without showing them in Top yards", () => {
    const home = launched(F.create({ tier: 11, seed: 1 }), [30, 0, 0, 0, 1]);
    home.sky = { flights: "orhbp", show: 1 };
    home.launches.spent[F.ANY_ROCKET] = 24;
    const { land } = sitedLand({ w: 64, h: 48, ring: 1, at: [16, 12] });
    const lands = new Map([[land.id ?? "", land]]);
    F.addOutpost(home, land, 12);
    const text = F.encode(home);
    expect(JSON.parse(text).v).toBe(F.SKY_ISLANDS);
    const y = F.decode(text, lands);
    if (!y) throw new Error("could not read a yard with islands");
    expect(y.sky).toEqual(home.sky);
    expect(y.outposts[0]?.sky).toEqual(home.sky);
    expect(F.FACTORY.standing?.(y)?.also).toEqual({ tier: y.open.tier });
    expect(F.play(y, { ...crates, tick: 5 })).not.toHaveProperty("refused");
    const back = F.decode(F.encode(y), lands);
    if (!back) throw new Error("could not reload the yard");
    expect(back.sky).toEqual(home.sky);
    expect(F.check(back)).toBe(F.check(y));
    for (const sky of [null, { flights: "r", show: 1 }, { flights: "og", show: 2 }, { flights: "og?", show: 1 }])
      expect(F.decode(JSON.stringify({ ...JSON.parse(text), sky }), lands)).toBeNull();
  });
});
