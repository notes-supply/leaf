/**
 * A yard on its site, walked (`gate.ts`, `out.ts`): you go out and come in by the gate and nowhere
 * else, the trap never comes inside the fence, wild land is walked, and off the site's plots the
 * country's solid holds. A yard alone is walked by its own rule, as `walk.test.ts` has it, unchanged.
 */
import { describe, expect, test } from "bun:test";

import { blocked, create, NONE, type Place, type Solid, unsound, type Yard, yardSolid } from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";
import { Character } from "./character.ts";
import { FENCE, gateOf, INSIDE, siteSolids } from "./gate.ts";
import { Out } from "./out.ts";
import { squaresOf } from "./way.ts";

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

describe("a yard on its site, walked", () => {
  test("you go out and come in by the gate and nowhere else; the trap's gate is shut", () => {
    const y = yard();
    const s = siteSolids(() => y, OPEN);
    const gate = gateOf(y.land, owned(y));
    expect(blocked(s.you, gate.x, gate.y - 8, gate.x, gate.y + 8)).toBeNull();
    expect(blocked(s.trap, gate.x, gate.y + 8, gate.x, gate.y - 8)).toBe(FENCE);
    expect(blocked(s.trap, gate.x, gate.y - 8, gate.x, gate.y + 8)).toBe(INSIDE);
    const crossings = fenceCrossings(y);
    expect(crossings.length).toBeGreaterThan(80);
    for (const { a, b } of crossings) {
      expect(blocked(s.you, a.x, a.y, b.x, b.y)).not.toBeNull();
      expect(blocked(s.you, b.x, b.y, a.x, a.y)).not.toBeNull();
    }
    // Most of the fence stands on plain ground: there it is the fence that stops you, nothing else.
    const byFence = crossings.filter(({ a, b }) => blocked(s.you, a.x, a.y, b.x, b.y) === FENCE);
    expect(byFence.length / crossings.length).toBeGreaterThan(0.8);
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

  test("walking to a place outside the fence, far from the gate, goes out by the gate", () => {
    const y = yard();
    const s = siteSolids(() => y, OPEN);
    const gate = gateOf(y.land, owned(y));
    const door = doorOf(y);
    // North of the yard, the far side from the gate.
    const to = { x: door.x + 40, y: 40 * 16 + 8 };
    expect(s.inside(door) && !s.inside(to)).toBe(true);
    const still = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };
    const c = new Character(door.x, door.y, () => {}, still);
    expect(c.goTo(s.you, to.x, to.y, squaresOf(y.land.w, y.land.h))).toBe(true);
    let out: Place | null = null;
    for (let k = 0; k < 60 * 60 && c.going; k++) {
      const was = { x: c.x, y: c.y };
      c.step(1 / 60, s.you);
      if (s.inside(was) && !s.inside(c)) out = was;
    }
    expect(Math.hypot(c.x - to.x, c.y - to.y)).toBeLessThan(4);
    expect(out).not.toBeNull();
    expect(Math.abs((out?.x ?? 0) - gate.x)).toBeLessThan(8);
    expect(Math.abs((out?.y ?? 0) - gate.y)).toBeLessThan(8);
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

  test("the trap is refused inside the fence; outside it comes, and driven at the yard it stops outside the gate", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    expect(me.call()).toBe("inside");
    expect(me.abroad.trap).toBeNull();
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
