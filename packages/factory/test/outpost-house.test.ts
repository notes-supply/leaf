/**
 * An outpost's house takes what its clearing asks for (`kinds/house.ts`): what a
 * belt brings into it fills its own yard's clearing, and nothing the home's depot takes ever does; it
 * takes nothing else and pays nothing; the plot cleared that way is handed over and bought as at home;
 * a route from home carries a whole clearing to it; it reads back equal. A route's carts leave first
 * three minutes after it is joined, with what the dock took meanwhile (`CARTS_WAIT`). And when each
 * thing is first wanted (`FIRST_WANTED`).
 */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";
import { must } from "./yards.ts";

const SITE = 53_001;
/** What the Pit's clearing asks for, by name. */
const ASKS = { lantern: 6, pipe: 4 } as const;

/**
 * An outpost's land: the house's plot of 24 by 18 with the house in its middle, and east of it the Pit,
 * a plot of the second ring for sale from step 5 that asks six lanterns and four pipes cleared.
 */
function pitLand(): F.Land {
  const [w, h] = [36, 18];
  const plot = Uint8Array.from({ length: w * h }, (_, i) => (i % w < 24 ? 0 : 1));
  const plots = [
    { id: "yard", name: "The Outpost", why: "", price: 0, ring: 0, step: 0 },
    { id: "pit", name: "The Pit", why: "", price: 1000, ring: 2, step: 5, clearing: ASKS },
  ];
  const parts = {
    w,
    h,
    // Something in the Pit's far corner, so it is not bare land (`isBare`) and costs its price.
    deposit: Uint8Array.from({ length: w * h }, (_, i) => (i === w * h - 1 ? F.item("stone") : F.NONE)),
    water: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
    plot,
    plots,
    depot: [12, 9] as const,
  };
  const text = F.landText(parts);
  const made = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!made) throw new Error("no land");
  return made;
}
const PIT_LAND = pitLand();

/** A tier 5 home with the outpost, a belt at the outpost into the house's west side, and the Pit's clearing taken on there. */
function player(clearing = true): { y: F.Yard; o: F.Yard; belt: number } {
  const y = F.create({ seed: 4, tier: 5 });
  const o = F.addOutpost(y, PIT_LAND, SITE);
  must(y, { do: "build", kind: "belt", x: 10, y: 9, dir: 0, site: SITE });
  if (clearing) must(y, { do: "clearPlot", plot: "pit", site: SITE, id: "c-1" });
  return { y, o, belt: F.at(o, 10, 9) };
}

/** Puts `n` of a thing on the belt one after another, as fast as the house takes them, for at most `ticks` ticks; gives how many went on. */
function feed(y: F.Yard, o: F.Yard, belt: number, thing: number, n: number, ticks = 400): number {
  let put = 0;
  for (let k = 0; k < ticks; k++) {
    if (put < n && o.item[belt] === F.NONE) {
      o.item[belt] = thing;
      o.prog[belt] = 0;
      put++;
    }
    F.step(y);
  }
  return put;
}

const filled = (o: F.Yard, name: keyof typeof ASKS): number => o.clearing?.filled[F.item(name)] ?? 0;

describe("an outpost's house", () => {
  it("fills its own clearing with what a belt brings into it, and never with what the home's depot takes", () => {
    const { y, o, belt } = player();
    F.deliver(y, F.item("lantern"), 6);
    expect([filled(o, "lantern"), y.clearing]).toEqual([0, null]);
    feed(y, o, belt, F.item("lantern"), 6);
    feed(y, o, belt, F.item("pipe"), 4);
    expect([filled(o, "lantern"), filled(o, "pipe"), F.clearingReady(o)]).toEqual([6, 4, true]);
  });

  it("takes nothing its clearing does not ask for, nor more than it asks, and pays nothing", () => {
    const { y, o, belt } = player();
    const till = y.till;
    feed(y, o, belt, F.item("lantern"), 6);
    expect(y.till).toBe(till);
    // A seventh lantern, and a plank, wait on the belt.
    feed(y, o, belt, F.item("lantern"), 1);
    expect([filled(o, "lantern"), o.item[belt]]).toEqual([6, F.item("lantern")]);
    o.item[belt] = F.item("plank");
    feed(y, o, belt, F.NONE, 0, 100);
    expect(o.item[belt]).toBe(F.item("plank"));
    expect(F.status(o, F.at(o, 12, 9))?.line).toBe(
      `Takes what this outpost's clearing asks for: 4 pipes. Sells nothing. Makes ${o.open.depot} power.`,
    );
  });

  it("takes nothing with no clearing under way, and says so; once one is taken on, the thing waiting goes in", () => {
    const { y, o, belt } = player(false);
    feed(y, o, belt, F.item("lantern"), 1, 100);
    expect(o.item[belt]).toBe(F.item("lantern"));
    const house = F.at(o, 12, 9);
    expect(F.status(o, house)?.line).toBe(
      `Takes nothing until a clearing is under way. Sells nothing. Makes ${o.open.depot} power.`,
    );
    must(y, { do: "clearPlot", plot: "pit", site: SITE, id: "c-1" });
    feed(y, o, belt, F.NONE, 0, 100);
    expect([o.item[belt], filled(o, "lantern")]).toEqual([F.NONE, 1]);
  });

  it("has its clearing handed over and the plot bought as at home, and says so first", () => {
    const { y, o, belt } = player();
    feed(y, o, belt, F.item("lantern"), 6);
    feed(y, o, belt, F.item("pipe"), 4);
    expect(F.status(o, F.at(o, 12, 9))?.line).toBe(
      `Has all its clearing asks for: hand it over. Makes ${o.open.depot} power.`,
    );
    must(y, { do: "handClearing", plot: "pit", start: "c-1", site: SITE });
    must(y, { do: "buyPlot", plot: "pit", price: 1000, site: SITE });
    const pit = F.plotNamed(o.land, "pit");
    if (pit === null) throw new Error("no Pit");
    expect([o.plots.includes(pit), y.plots.includes(pit)]).toEqual([true, false]);
  });

  it("reads back equal with its clearing part filled", () => {
    const { y, o, belt } = player();
    feed(y, o, belt, F.item("lantern"), 3);
    const back = F.decode(F.encode(y), new Map([[PIT_LAND.id ?? "", PIT_LAND]]));
    const again = back === null ? null : F.yardAt(back, SITE);
    expect([again?.clearing?.filled[F.item("lantern")], F.check(back ?? y)]).toEqual([3, F.check(y)]);
  });

  it("is given a whole clearing by a route from home: a loading dock at home, a cart dock at the outpost into the house", () => {
    const { y, o } = player();
    // At home, a loading dock; at the outpost, a cart dock handing east onto the belt into the house.
    const [dx, dz] = y.land.depot;
    must(y, { do: "build", kind: "loading", x: dx - 4, y: dz + 4, dir: 0 });
    must(y, { do: "build", kind: "cartdock", x: 9, y: 9, dir: 0, site: SITE });
    const load = F.at(y, dx - 4, dz + 4);
    expect(F.joinDocks(y, { from: null, load, to: SITE, drop: F.at(o, 9, 9) }, 160)).toBeNull();
    const want = [
      ...Array.from({ length: ASKS.lantern }, () => F.item("lantern")),
      ...Array.from({ length: ASKS.pipe }, () => F.item("pipe")),
    ];
    const r = y.routes[0];
    if (!r) throw new Error("no route");
    for (const n of want) F.push(r, F.WAITING, n);
    for (let k = 0; k < F.CARTS_WAIT + 2 * F.oneWay(160); k++) F.step(y);
    expect([filled(o, "lantern"), filled(o, "pipe")]).toEqual([6, 4]);
  });
});

describe("a route's carts", () => {
  it("leave first three minutes after it is joined, with what the loading dock took meanwhile, and arrive one way after", () => {
    const y = F.create({ seed: 4, tier: 5 });
    const o = F.addOutpost(y, PIT_LAND, SITE);
    must(y, { do: "build", kind: "loading", x: 4, y: 4, dir: 0, site: SITE });
    const [dx, dz] = y.land.depot;
    must(y, { do: "build", kind: "cartdock", x: dx - 4, y: dz + 4, dir: 0 });
    const length = 9_384;
    expect(
      F.joinDocks(y, { from: SITE, load: F.at(o, 4, 4), to: null, drop: F.at(y, dx - 4, dz + 4) }, length),
    ).toBeNull();
    const r = y.routes[0];
    if (!r) throw new Error("no route");
    expect(r.since - y.tick).toBe(F.CARTS_WAIT);
    for (let k = 0; k < 150; k++) F.push(r, F.WAITING, F.item("stone"));
    for (let k = 1; k < F.CARTS_WAIT; k++) F.step(y);
    expect(F.ringSize(r, F.WAITING)).toBe(150);
    F.step(y);
    expect(F.ringSize(r, F.WAITING)).toBe(0);
    for (let k = 0; k < F.oneWay(length); k++) F.step(y);
    expect(F.ringSize(r, F.ARRIVED)).toBe(150);
  });

  it("on a short route too: nothing leaves before its carts begin, however many round trips the wait holds", () => {
    const y = F.create({ seed: 4, tier: 5 });
    const o = F.addOutpost(y, PIT_LAND, SITE);
    must(y, { do: "build", kind: "loading", x: 4, y: 4, dir: 0, site: SITE });
    const [dx, dz] = y.land.depot;
    must(y, { do: "build", kind: "cartdock", x: dx - 4, y: dz + 4, dir: 0 });
    // 160 tiles: a round trip of 200 ticks, nine of them in the wait.
    expect(
      F.joinDocks(y, { from: SITE, load: F.at(o, 4, 4), to: null, drop: F.at(y, dx - 4, dz + 4) }, 160),
    ).toBeNull();
    const r = y.routes[0];
    if (!r) throw new Error("no route");
    for (let k = 0; k < 150; k++) F.push(r, F.WAITING, F.item("stone"));
    for (let k = 1; k < F.CARTS_WAIT; k++) F.step(y);
    expect([F.ringSize(r, F.WAITING), F.ringSize(r, F.ARRIVED)]).toEqual([150, 0]);
    F.step(y);
    expect(F.ringSize(r, F.WAITING)).toBe(0);
  });
});

describe("when each thing is first wanted", () => {
  it("is the first tier whose goals want it, anywhere down the trees that make what they want", () => {
    const names = ["deadfall", "stone", "ore", "clay", "sand", "resin", "salvage", "tar", "crystal", "coal"] as const;
    expect(Object.fromEntries(names.map((n) => [n, F.FIRST_WANTED[F.item(n)]]))).toEqual({
      deadfall: 0,
      stone: 0,
      ore: 0,
      clay: 2,
      sand: 2,
      resin: 3,
      salvage: 5,
      tar: 6,
      crystal: 7,
      coal: 9,
    });
    // Every thing a goal wants has a tier; the last tier's things are wanted by then.
    const wanted = F.GOALS.flatMap((g) =>
      F.ALL_ITEMS.filter((n) => (g.want[n] ?? 0) > 0).map((n) => [n, g.tier] as const),
    );
    expect(wanted.filter(([n, tier]) => (F.FIRST_WANTED[n] ?? Infinity) > tier)).toEqual([]);
  });
});
