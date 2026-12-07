/**
 * A yard on its site, walked (`gate.ts`, `out.ts`): you go out and come in by the gate and nowhere
 * else, the trap never comes inside the fence, wild land is walked, and off the site's plots the
 * country's solid holds. A yard alone is walked by its own rule, as `walk.test.ts` has it, unchanged.
 */
import { afterEach, describe, expect, test } from "bun:test";

import {
  blocked,
  build,
  create,
  kind,
  NONE,
  type Place,
  type Solid,
  unsound,
  type Yard,
  yardSolid,
} from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";
import { fromCountry, runAt } from "../origin.ts";
import { showStills, stillsBeside } from "../stills/drawn.ts";
import { Character } from "./character.ts";
import { STRIDE } from "./feel.ts";
import { FENCE, gateOf, INSIDE, siteSolids } from "./gate.ts";
import { Out, outHooks } from "./out.ts";
import { COUNTRY_MOST } from "./route.ts";
import { CountrySolid } from "./solid.ts";
import { findWay, squaresOf } from "./way.ts";

afterEach(() => runAt({ x: 0, y: 0 }));

/** Nothing solid anywhere off the yard's land. */
const OPEN: Solid = { version: () => 0, at: () => null };

/** A yard at tier 4 that owns its homestead and the plot east of it: its fence turns a corner. */
function yard(): Yard {
  const y = create({ seed: 4, tier: 4 });
  const { land } = y;
  const home = land.plots.find((p) => y.plots.includes(p.plot));
  const east = land.plots.find((p) => home !== undefined && p.x === home.x + home.w && !y.plots.includes(p.plot));
  if (east === undefined) throw new Error("no plot east of the homestead");
  y.plots.push(east.plot);
  y.cleared.push(east.plot);
  y.rev++;
  return y;
}

const owned = (y: Yard): boolean[] => y.land.plots.map((p) => y.plots.includes(p.plot));
const doorOf = (y: Yard): Place => ({ x: y.land.depot[0] * 16 + 8, y: (y.land.depot[1] + 2) * 16 + 3 });

/** Every edge between a tile the yard owns and one it does not, but the gate's: its middle, and a step either side of it. */
function fenceCrossings(y: Yard): { a: Place; b: Place }[] {
  const { land } = y;
  const own = owned(y);
  const gate = gateOf(land, own);
  const mine = (tx: number, ty: number): boolean =>
    tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (own[land.plot[ty * land.w + tx] ?? NONE] ?? false);
  const out: { a: Place; b: Place }[] = [];
  for (let ty = 0; ty < land.h; ty++)
    for (let tx = 0; tx < land.w; tx++) {
      if (mine(tx, ty) !== mine(tx, ty + 1) && !(tx * 16 + 8 === gate.x && (ty + 1) * 16 === gate.y))
        out.push({ a: { x: tx * 16 + 8, y: ty * 16 + 10 }, b: { x: tx * 16 + 8, y: ty * 16 + 24 } });
      if (mine(tx, ty) !== mine(tx + 1, ty))
        out.push({ a: { x: tx * 16 + 10, y: ty * 16 + 9 }, b: { x: tx * 16 + 22, y: ty * 16 + 9 } });
    }
  return out;
}

/** Walks `me` to `to`, giving back where it crossed the fence and the highest it hopped there. */
function walkOver(me: Out, to: Place): { at: Place | null; lift: number } {
  expect(me.tap(to)).toBe(true);
  const seen: { at: Place | null; lift: number } = { at: null, lift: 0 };
  for (let k = 0; k < 60 * 60 && me.abroad.figure.going; k++) {
    const was = me.solids.inside(me.place);
    me.step(1 / 60);
    if (was && !me.solids.inside(me.place)) seen.at = { ...me.place };
    if (seen.at !== null) seen.lift = Math.max(seen.lift, me.abroad.figure.lift);
  }
  expect(Math.hypot(me.place.x - to.x, me.place.y - to.y)).toBeLessThan(4);
  return seen;
}

describe("a yard on its site, walked", () => {
  test("a person crosses the fence anywhere; to the trap the fence and the gate are shut", () => {
    const y = yard();
    const s = siteSolids(() => y, OPEN);
    const gate = gateOf(y.land, owned(y));
    expect(blocked(s.you, gate.x, gate.y - 8, gate.x, gate.y + 8)).toBeNull();
    expect(blocked(s.trap, gate.x, gate.y + 8, gate.x, gate.y - 8)).toBe(FENCE);
    expect(blocked(s.trap, gate.x, gate.y - 8, gate.x, gate.y + 8)).toBe(INSIDE);
    const crossings = fenceCrossings(y);
    expect(crossings.length).toBeGreaterThan(80);
    for (const { a, b } of crossings) {
      // Nothing but what stands there anyway (water, a piece) stops a person; the fence never does.
      expect(blocked(s.you, a.x, a.y, b.x, b.y)).not.toBe(FENCE);
      expect(blocked(s.trap, b.x, b.y, a.x, a.y)).not.toBeNull();
    }
    // Most of the fence stands on plain ground: there a person walks straight across.
    const open = crossings.filter(({ a, b }) => blocked(s.you, a.x, a.y, b.x, b.y) === null);
    expect(open.length / crossings.length).toBeGreaterThan(0.8);
  });

  test("a tap reaches past the gate where it stands in a corner of the fence, as on a site's natural plots", () => {
    const y = create({ seed: 4, tier: 4 });
    const { land } = y;
    const gate = gateOf(land, owned(y));
    const [gx, gy] = [(gate.x - 8) / 16, gate.y / 16];
    const at = (tx: number, ty: number): number => ty * land.w + tx;
    // The fence steps down beside the gate, as a natural plot's edge does: the tile west of the gate's porch is the yard's.
    const plot = Uint8Array.from(land.plot);
    plot[at(gx - 1, gy)] = land.plot[at(gx, gy - 1)] ?? NONE;
    const stepped: Yard = { ...y, land: { ...land, plot } };
    const s = siteSolids(() => stepped, OPEN);
    expect(gateOf(stepped.land, owned(stepped))).toEqual(gate);
    const still = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };
    const door = doorOf(stepped);
    const c = new Character(door.x, door.y, () => {}, still);
    const to = { x: gate.x, y: gate.y + 24 };
    expect(c.goTo(s.you, to.x, to.y, squaresOf(land.w, land.h))).toBe(true);
    for (let k = 0; k < 60 * 30 && c.going; k++) c.step(1 / 60, s.you);
    expect(Math.hypot(c.x - to.x, c.y - to.y)).toBeLessThan(2);
  });

  test("a walk across the fence goes by the gate where that is not far out of the way; else straight over it, with a hop", () => {
    const y = yard();
    const gate = gateOf(y.land, owned(y));
    const door = doorOf(y);
    // Just outside, a little to the side of the gate: by the gate, and no hop.
    const near = walkOver(new Out(testCountry(), OPEN, () => y, door), { x: gate.x + 40, y: gate.y + 40 });
    expect(Math.abs((near.at?.x ?? 0) - gate.x)).toBeLessThan(9);
    expect(near.lift).toBe(0);
    // North of the yard, the far side from the gate: straight over the fence, with a hop.
    const me = new Out(testCountry(), OPEN, () => y, door);
    const far = walkOver(me, { x: door.x + 40, y: 40 * 16 + 8 });
    expect((far.at?.y ?? 0) < gate.y - 64).toBe(true);
    expect(far.lift).toBeGreaterThan(2);
    // And back to the door: in over the fence again, and there.
    expect(me.tap(door)).toBe(true);
    for (let k = 0; k < 60 * 60 && me.abroad.figure.going; k++) me.step(1 / 60);
    expect(Math.hypot(me.place.x - door.x, me.place.y - door.y)).toBeLessThan(4);
    expect(me.solids.inside(me.place)).toBe(true);
  });

  test("over the fence a person hops once, the top of the hop over the fence; out by the gate the walk never slows at it", () => {
    const y = yard();
    const door = doorOf(y);
    const gate = gateOf(y.land, owned(y));
    const me = new Out(testCountry(), OPEN, () => y, door);
    expect(me.tap({ x: door.x + 40, y: 40 * 16 + 8 })).toBe(true);
    const [lifts, places] = [[] as number[], [] as Place[]];
    let crossed: Place | null = null;
    for (let k = 0; k < 60 * 60 && me.abroad.figure.going; k++) {
      const was = me.solids.inside(me.place);
      me.step(1 / 60);
      if (was && !me.solids.inside(me.place)) crossed = { ...me.place };
      lifts.push(me.abroad.figure.lift);
      places.push({ x: me.abroad.figure.drawX, y: me.abroad.figure.drawY });
    }
    const hops = lifts.filter((l, k) => l > 0 && (lifts[k - 1] ?? 0) === 0).length;
    const top = lifts.indexOf(Math.max(...lifts));
    const atTop = places[top] ?? { x: 0, y: 0 };
    expect(hops).toBe(1);
    expect(crossed).not.toBeNull();
    expect(Math.hypot(atTop.x - (crossed?.x ?? 0), atTop.y - (crossed?.y ?? 0))).toBeLessThan(4);
    // Out by the gate, from the door: through the gate at the pace, as a point on one way.
    const out = new Out(testCountry(), OPEN, () => y, door);
    const to = { x: gate.x + 40, y: gate.y + 48 };
    expect(out.tap(to)).toBe(true);
    const speeds: number[] = [];
    for (let k = 0; k < 60 * 30 && out.abroad.figure.going; k++) {
      out.step(1 / 60);
      const f = out.abroad.figure;
      if (k > 12 && Math.hypot(to.x - f.x, to.y - f.y) > 10) speeds.push(f.speed);
    }
    expect(Math.min(...speeds)).toBeGreaterThan(STRIDE.pace * 0.85);
  });

  test("a walk out by the gate to ground over a river goes on by the roads and the bridge; and back in the same way", () => {
    // The yard stands west of the test country's river, its gate a little south of the bridge's row.
    const region = testCountry();
    const y = yard();
    const gate = gateOf(y.land, owned(y));
    runAt({ x: (32_740 - y.land.w) * 16, y: 33_061 * 16 - gate.y });
    const country = new CountrySolid(region);
    const door = doorOf(y);
    const far = fromCountry(32_860 * 16 + 8, 33_110 * 16 + 8);
    const me = new Out(region, country, () => y, door);
    expect(findWay(me.solids.you, me.solids.outside(), far, COUNTRY_MOST).whole).toBe(false);
    const there = (to: Place): boolean => {
      expect(me.tap(to)).toBe(true);
      for (let k = 0; k < 60 * 180 && me.abroad.figure.going; k++) {
        me.step(1 / 60);
        expect(unsound(me.solids.you, me.place.x, me.place.y)).toBeNull();
      }
      return Math.hypot(me.place.x - to.x, me.place.y - to.y) < 4;
    };
    // Out by the gate, then as any walk out there goes: by the lanes and over the bridge.
    expect(there(far)).toBe(true);
    // From over the river back to the door: by the bridge and the lanes to the gate, then in.
    expect(there(door)).toBe(true);
    expect(me.solids.inside(me.place)).toBe(true);
  });

  test("a press where you cannot stand walks as near as you can get, then says so and why; one you reach says nothing", () => {
    const region = testCountry();
    const y = yard();
    const gate = gateOf(y.land, owned(y));
    runAt({ x: (32_740 - y.land.w) * 16, y: 33_061 * 16 - gate.y });
    const me = new Out(region, new CountrySolid(region), () => y, doorOf(y));
    const said: string[] = [];
    const was = outHooks.short;
    outHooks.short = (_at, words) => void said.push(words);
    const walk = (to: Place): void => {
      me.tap(to);
      for (let k = 0; k < 60 * 120 && me.abroad.figure.going; k++) me.step(1 / 60);
      me.step(1 / 60);
    };
    try {
      // Out by the gate onto the lane, a press reached: nothing said.
      walk({ x: me.solids.outside().x + 40, y: me.solids.outside().y + 24 });
      expect(said).toEqual([]);
      // The middle of the river: as near as a person gets, on its bank, and said.
      const river = fromCountry(32_776 * 16 + 8, 33_110 * 16 + 8);
      expect(me.solids.you.at(river.x, river.y)).toBe("water");
      walk(river);
      expect(Math.hypot(me.place.x - river.x, me.place.y - river.y)).toBeGreaterThan(24);
      expect(said).toEqual(["You can't get any nearer. That's water."]);
    } finally {
      outHooks.short = was;
    }
  });

  test("a walk stopped short is said once its way has run out: not on a frame with no progress, nor for a walk called off", () => {
    const region = testCountry();
    const y = yard();
    const gate = gateOf(y.land, owned(y));
    runAt({ x: (32_740 - y.land.w) * 16, y: 33_061 * 16 - gate.y });
    const me = new Out(region, new CountrySolid(region), () => y, doorOf(y));
    const said: string[] = [];
    const was = outHooks.short;
    outHooks.short = (_at, words) => void said.push(words);
    const lane = { x: me.solids.outside().x + 40, y: me.solids.outside().y + 24 };
    const river = fromCountry(32_776 * 16 + 8, 33_110 * 16 + 8);
    try {
      // Frames too short for a step of the walk, while its way is walked: nothing said, and it gets there.
      expect(me.tap(lane)).toBe(true);
      for (let k = 0; k < 20; k++) me.step(0.001);
      expect([me.abroad.figure.going, said]).toEqual([true, []]);
      for (let k = 0; k < 60 * 60 && me.abroad.figure.going; k++) me.step(1 / 60);
      me.step(1 / 60);
      expect(said).toEqual([]);
      // Called off by the menu or the window, by the keys, and by calling the trap: not a walk that failed.
      for (const off of [() => me.halt(), () => me.steer(1, 0), () => me.call()]) {
        expect(me.tap(river)).toBe(true);
        for (let k = 0; k < 10; k++) me.step(1 / 60);
        off();
        me.steer(0, 0);
        for (let k = 0; k < 60; k++) me.step(1 / 60);
        if (me.abroad.phase !== "foot") me.call();
        for (let k = 0; k < 60 * 5 && me.abroad.phase !== "foot"; k++) me.step(1 / 60);
      }
      expect(said).toEqual([]);
      // A way that runs out short of the river's middle: said once.
      expect(me.tap(river)).toBe(true);
      for (let k = 0; k < 60 * 120 && me.abroad.figure.going; k++) me.step(1 / 60);
      me.step(1 / 60);
      expect(said).toEqual(["You can't get any nearer. That's water."]);
    } finally {
      outHooks.short = was;
    }
  });

  test("a neighbour's yard held still beside yours is solid as your own: its pieces to you, its fence and inside to the trap", () => {
    const y = yard();
    const them = create({ seed: 5, tier: 4 });
    const [dx, dy] = them.land.depot;
    expect(build(them, kind("crate"), dx + 3, dy + 3, 0, Number.POSITIVE_INFINITY).ok).toBe(true);
    // Their land's corner lies just east of yours on the page.
    const at = { x: y.land.w * 16, y: 0 };
    const s = siteSolids(
      () => y,
      OPEN,
      () => [{ yard: them, at }],
    );
    const page = (tx: number, ty: number, fx = 8, fy = 8): Place => ({
      x: at.x + tx * 16 + fx,
      y: at.y + ty * 16 + fy,
    });
    const crate = page(dx + 3, dy + 3);
    const clear = page(dx + 5, dy + 3);
    expect([s.you.at(crate.x, crate.y), s.you.at(clear.x, clear.y)]).toEqual(["in-the-way", null]);
    expect(s.trap.at(clear.x, clear.y)).toBe(INSIDE);
    // Along their fence, on the land they do not own, the trap meets it; a person crosses.
    const g = gateOf(
      them.land,
      them.land.plots.map((p) => them.plots.includes(p.plot)),
    );
    const sill = { x: at.x + g.x, y: at.y + g.y + 1 };
    expect([s.trap.at(sill.x, sill.y), s.you.at(sill.x, sill.y)]).toEqual([FENCE, null]);
    // Off their land, the country's (nothing, here); and your own yard is as it was.
    expect(s.trap.at(at.x + them.land.w * 16 + 40, 40)).toBeNull();
    expect(s.inside({ x: crate.x, y: crate.y })).toBe(false);
  });

  test("a neighbour's still is met where it is drawn, after the page's origin moves as well as before", () => {
    const y = yard();
    const them = create({ seed: 5, tier: 4 });
    const [dx, dy] = them.land.depot;
    expect(build(them, kind("crate"), dx + 3, dy + 3, 0, Number.POSITIVE_INFINITY).ok).toBe(true);
    // Their land's corner in the country: just east of yours while yours runs at the country's corner.
    const corner = { x: y.land.w * 16, y: 0 };
    showStills([{ yard: them, at: corner, t: 0, art: null, tag: "1.000000000005", lead: 0, runs: false }]);
    const me = new Out(
      testCountry(),
      OPEN,
      () => y,
      doorOf(y),
      null,
      () => {},
      stillsBeside,
    );
    const crate = (o: { x: number; y: number }): Place => ({
      x: corner.x - o.x + (dx + 3) * 16 + 8,
      y: corner.y - o.y + (dy + 3) * 16 + 8,
    });
    try {
      const before = crate({ x: 0, y: 0 });
      expect(me.solids.you.at(before.x, before.y)).toBe("in-the-way");
      // Another yard runs: the page's places move by the difference of the two corners.
      runAt({ x: 4000, y: 2000 });
      const after = crate({ x: 4000, y: 2000 });
      expect([me.solids.you.at(after.x, after.y), me.solids.you.at(before.x, before.y)]).toEqual(["in-the-way", null]);
    } finally {
      showStills([]);
    }
  });

  test("the yard's land it does not own is wild land, walked; off its plots, the country's solid holds", () => {
    const y = yard();
    const s = siteSolids(() => y, { version: () => 0, at: () => "edge" });
    // South-west of the yard, on plots it does not own, clear of water and redwoods.
    const [ax, ay, bx] = [20 * 16 + 8, 80 * 16 + 8, 30 * 16 + 8];
    expect(yardSolid(y).at(ax, ay)).not.toBeNull();
    for (let x = ax; x <= bx; x += 16) if (unsound(s.you, x, ay) !== null) throw new Error(`not clear at ${x}`);
    expect(blocked(s.you, ax, ay, bx, ay)).toBeNull();
    expect(s.you.at(-8, 100)).toBe("edge");
    expect(s.you.at(y.land.w * 16 + 8, 100)).toBe("edge");
  });

  test("each time you come back in through the gate, the page is told (to read the yard again); not as you go out", () => {
    const y = yard();
    const came = { in: 0 };
    const me = new Out(
      testCountry(),
      OPEN,
      () => y,
      doorOf(y),
      null,
      (outside) => void (outside ? 0 : came.in++),
    );
    const outside = me.solids.outside();
    const walk = (to: Place): void => {
      me.tap(to);
      for (let k = 0; k < 60 * 30 && me.abroad.figure.going; k++) me.step(1 / 60);
    };
    walk(outside);
    expect([me.solids.inside(me.place), came.in]).toEqual([false, 0]);
    walk(doorOf(y));
    expect([me.solids.inside(me.place), came.in]).toEqual([true, 1]);
    walk(outside);
    walk(doorOf(y));
    expect(came.in).toBe(2);
  });

  test("called just outside the gate facing in, the trap draws up outside the fence, never inside it", () => {
    const y = yard();
    const gate = gateOf(y.land, owned(y));
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    // On the gate's porch, facing north into the yard: the trap is asked for a little ahead, inside the gate.
    me.put({ x: gate.x, y: gate.y + 8 });
    // Facing up (north), as `character.ts` counts the ways.
    me.abroad.figure.way = 3;
    expect(me.call()).toBe(true);
    for (let k = 0; k < 120 && me.abroad.phase !== "riding"; k++) me.step(1 / 60);
    expect(me.abroad.phase).toBe("riding");
    expect(me.solids.inside(me.place)).toBe(false);
    expect(me.solids.trap.at(me.place.x, me.place.y)).toBeNull();
  });

  test("the yard's inside is solid to the trap, all of it: steered at the open gate, it never goes in", () => {
    const y = yard();
    const gate = gateOf(y.land, owned(y));
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    const door = doorOf(y);
    expect(me.solids.trap.at(door.x, door.y)).toBe(INSIDE);
    expect(me.solids.trap.at(gate.x, gate.y - 6)).toBe(INSIDE);
    // Up on the trap two tiles south of the gate, facing it, then driven north into it for a while.
    me.put({ x: gate.x, y: gate.y + 40 });
    me.abroad.figure.way = 0;
    expect(me.call()).toBe(true);
    for (let k = 0; k < 120 && me.abroad.phase !== "riding"; k++) me.step(1 / 60);
    for (let k = 0; k < 60 * 4; k++) {
      me.steer(0, -1);
      me.step(1 / 60);
      expect(me.solids.inside(me.place)).toBe(false);
    }
    me.steer(0, 0);
    expect(me.place.y).toBeGreaterThan(gate.y);
  });

  test("called inside your fence, the trap waits outside your gate: you walk out by the gate and get up, and it is never inside", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    expect(me.call()).toBe("gate");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    const porch = me.solids.outside();
    const t = me.abroad.trap;
    expect(t !== null && Math.hypot(t.x - porch.x, t.y - porch.y)).toBeLessThan(16);
    for (let k = 0; k < 60 * 30 && me.abroad.phase !== "riding"; k++) {
      me.step(1 / 60);
      const at = me.abroad.trap;
      if (at !== null) expect(me.solids.trap.at(at.x, at.y)).not.toBe(INSIDE);
    }
    expect([me.abroad.phase, me.solids.inside(me.place)]).toEqual(["riding", false]);
  });

  test("called inside a neighbour's fence, the trap waits outside their gate, and you walk out to it by that gate", () => {
    const y = yard();
    const them = create({ seed: 5, tier: 4 });
    const at = { x: y.land.w * 16, y: 0 };
    const me = new Out(
      testCountry(),
      OPEN,
      () => y,
      doorOf(y),
      null,
      () => {},
      () => [{ yard: them, at }],
    );
    const g = gateOf(
      them.land,
      them.land.plots.map((p) => them.plots.includes(p.plot)),
    );
    const theirPorch = { x: at.x + g.x, y: at.y + g.y + 16 };
    // Inside their fence, a little north of their gate's sill.
    me.put({ x: theirPorch.x, y: theirPorch.y - 64 });
    expect(me.solids.trap.at(me.place.x, me.place.y)).toBe(INSIDE);
    expect(me.call()).toBe("gate");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    const t = me.abroad.trap;
    expect(t !== null && Math.hypot(t.x - theirPorch.x, t.y - theirPorch.y)).toBeLessThan(16);
    const went: Place[] = [];
    for (let k = 0; k < 60 * 30 && me.abroad.phase !== "riding"; k++) {
      me.step(1 / 60);
      went.push(me.place);
      const now = me.abroad.trap;
      if (now !== null) expect(me.solids.trap.at(now.x, now.y)).not.toBe(INSIDE);
    }
    expect(me.abroad.phase).toBe("riding");
    // Out by their gate: through its sill, not over their fence.
    expect(went.some((p) => Math.abs(p.x - theirPorch.x) <= 8 && p.y < theirPorch.y && p.y >= theirPorch.y - 24)).toBe(
      true,
    );
  });

  test("a trap waiting at your gate goes when you press its button again, or once you walk twelve tiles further from it than you have been", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    expect(me.call()).toBe("gate");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    for (let k = 0; k < 60 && me.abroad.phase !== "waiting"; k++) me.step(1 / 60);
    me.halt();
    expect(me.call()).toBe(true);
    for (let k = 0; k < 60 && me.abroad.phase !== "foot"; k++) me.step(1 / 60);
    expect([me.abroad.phase, me.abroad.trap]).toEqual(["foot", null]);
    // Called again; you set off east across your yard, away from it.
    const door = doorOf(y);
    me.put(door);
    expect(me.call()).toBe("gate");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    me.halt();
    const t = me.abroad.trap;
    if (t === null) throw new Error("no trap");
    const nearest = { d: Math.hypot(me.place.x - t.x, me.place.y - t.y) };
    for (let k = 0; k < 60 && me.abroad.phase !== "waiting"; k++) me.step(1 / 60);
    expect(me.tap({ x: door.x + 400, y: door.y - 32 })).toBe(true);
    // How much further from it than the nearest you had been, each frame while it waited.
    const farther: number[] = [];
    for (let k = 0; k < 60 * 20 && me.abroad.phase !== "foot"; k++) {
      const waited = me.abroad.phase === "waiting";
      me.step(1 / 60);
      const d = Math.hypot(me.place.x - t.x, me.place.y - t.y);
      nearest.d = Math.min(nearest.d, d);
      if (waited) farther.push(d - nearest.d);
    }
    expect(me.abroad.phase).toBe("foot");
    // It went once you were twelve tiles further off than you had been, and not before.
    expect(Math.max(...farther)).toBeGreaterThan(12 * 16);
    expect(Math.max(...farther)).toBeLessThan(12 * 16 + 8);
  });

  test("a trap waits only where you can walk to it: with the porch an island in water, it waits where you can reach, and you walk to it there and get up", () => {
    const y = yard();
    const own = y.land.plots.map((p) => y.plots.includes(p.plot));
    const g = gateOf(y.land, own);
    // The porch's tile dry, every tile round it water (the gate's own tile too), on the land the yard does not own.
    const water = y.land.water.slice();
    const tx = Math.floor(g.x / 16);
    const ty = Math.floor(g.y / 16) + 1;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (dx !== 0 || dy !== 0) water[(ty + dy) * y.land.w + tx + dx] = 1;
    Object.assign(y, { land: { ...y.land, water } });
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    expect(me.call()).toBe("gate");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    const t = me.abroad.trap;
    expect(t !== null && me.solids.you.at(t.x, t.y)).toBeNull();
    for (let k = 0; k < 60 * 30 && me.abroad.phase !== "riding"; k++) me.step(1 / 60);
    expect(me.abroad.phase).toBe("riding");
  });

  test("Home, far from home inside a neighbour's fence, calls the trap to their gate: you walk out to it, get up, and it drives you home", () => {
    const y = yard();
    const them = create({ seed: 5, tier: 4 });
    // Their land lies far east of yours: further than Home walks.
    const at = { x: y.land.w * 16 + 2400, y: 0 };
    const me = new Out(
      testCountry(),
      OPEN,
      () => y,
      doorOf(y),
      null,
      () => {},
      () => [{ yard: them, at }],
    );
    const g = gateOf(
      them.land,
      them.land.plots.map((p) => them.plots.includes(p.plot)),
    );
    const theirPorch = { x: at.x + g.x, y: at.y + g.y + 16 };
    me.put({ x: theirPorch.x, y: theirPorch.y - 64 });
    expect(me.home()).toBe("drive");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    const t = me.abroad.trap;
    expect(t !== null && Math.hypot(t.x - theirPorch.x, t.y - theirPorch.y)).toBeLessThan(16);
    for (let k = 0; k < 60 * 30 && me.abroad.phase !== "riding"; k++) me.step(1 / 60);
    expect(me.abroad.phase).toBe("riding");
    // Up, it sets off for your gate.
    for (let k = 0; k < 60 * 3; k++) me.step(1 / 60);
    expect(me.abroad.trap?.bound ?? null).not.toBeNull();
  });

  test("a place you chose from your places, inside a neighbour's fence: the trap waits at their gate and drives you there; sent away, it forgets the place", () => {
    const y = yard();
    const them = create({ seed: 5, tier: 4 });
    const at = { x: y.land.w * 16 + 2400, y: 0 };
    const me = new Out(
      testCountry(),
      OPEN,
      () => y,
      doorOf(y),
      null,
      () => {},
      () => [{ yard: them, at }],
    );
    const g = gateOf(
      them.land,
      them.land.plots.map((p) => them.plots.includes(p.plot)),
    );
    const theirPorch = { x: at.x + g.x, y: at.y + g.y + 16 };
    const inside = { x: theirPorch.x, y: theirPorch.y - 64 };
    // An outpost of yours, far off: as the places list gives it, with how far it is by road.
    const chosen = { x: theirPorch.x + 1200, y: theirPorch.y + 400 };
    me.put(inside);
    expect(me.home(chosen, 90)).toBe("drive");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    expect(me.trapWaitsAt).toBe("the gate");
    for (let k = 0; k < 60 * 30 && me.abroad.phase !== "riding"; k++) me.step(1 / 60);
    for (let k = 0; k < 60; k++) me.step(1 / 60);
    const bound = me.abroad.trap?.bound ?? null;
    expect(bound !== null && Math.hypot(bound.x - chosen.x, bound.y - chosen.y)).toBeLessThan(48);
    // Again, and this time sent away while it waits: a trap called after it goes where you drive it, not to that place.
    me.put(inside);
    expect(me.home(chosen, 90)).toBe("drive");
    // Where it waits is found off the frame (`asking.ts`): it comes within a few frames.
    for (let k = 0; k < 60 && me.abroad.trap === null; k++) me.step(1 / 60);
    for (let k = 0; k < 60 && me.abroad.phase !== "waiting"; k++) me.step(1 / 60);
    me.halt();
    expect(me.call()).toBe(true);
    for (let k = 0; k < 60 && me.abroad.phase !== "foot"; k++) me.step(1 / 60);
    me.put({ x: theirPorch.x + 64, y: theirPorch.y + 64 });
    expect(me.call()).toBe(true);
    for (let k = 0; k < 120 && me.abroad.phase !== "riding"; k++) me.step(1 / 60);
    for (let k = 0; k < 60; k++) me.step(1 / 60);
    expect([me.abroad.phase, me.abroad.trap?.bound ?? null, me.trip.left]).toEqual(["riding", null, null]);
  });

  test("outside the fence the trap comes, and driven at the yard it stops outside the gate", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    const outside = me.solids.outside();
    me.put(outside);
    expect(me.call()).toBe(true);
    for (let k = 0; k < 120 && me.abroad.phase !== "riding"; k++) me.step(1 / 60);
    expect(me.abroad.phase).toBe("riding");
    // Driven a few tiles off, then sent to the depot's door, inside the fence.
    me.tap({ x: outside.x - 96, y: outside.y + 64 });
    for (let k = 0; k < 60 * 4; k++) me.step(1 / 60);
    me.tap(doorOf(y));
    for (let k = 0; k < 60 * 8; k++) {
      me.step(1 / 60);
      expect(me.solids.inside(me.place)).toBe(false);
    }
    expect(Math.hypot(me.place.x - outside.x, me.place.y - outside.y)).toBeLessThan(12);
    // Getting down is beside the trap, outside the fence.
    expect(me.call()).toBe(true);
    for (let k = 0; k < 120 && me.abroad.phase !== "foot"; k++) me.step(1 / 60);
    expect(me.solids.inside(me.place)).toBe(false);
  });
});
