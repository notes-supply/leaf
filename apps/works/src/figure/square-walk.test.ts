/**
 * You by Guild Town's gate on the capital's square (`out.ts`, `square.ts`), on the test country: Home
 * with no yard here takes you to the gate and no further; walking on into its doorway, by the keys or
 * a tap on the hall, takes you back to the town, once; standing in it, or passing along it, does not;
 * and when the page's places move (a home taken where you stand), you stay where you are.
 */
import { afterEach, describe, expect, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";
import { runAt, toCountry } from "../origin.ts";
import { noYard } from "../wander.ts";
import { Out, outHooks } from "./out.ts";
import { CountrySolid } from "./solid.ts";
import { townGate } from "./square.ts";

const region = testCountry();
const was = outHooks.toTown;
afterEach(() => {
  runAt({ x: 0, y: 0 });
  outHooks.toTown = was;
});

/** You with no yard here, standing at `at`, and how many times you went back into the town. */
function wanderer(at: (g: { door: Place; stand: Place }) => Place): {
  me: Out;
  went: { n: number };
  door: Place;
  stand: Place;
} {
  const gate = townGate(region);
  if (gate === null) throw new Error("no gate");
  const y = noYard();
  const me = new Out(region, new CountrySolid(region), () => y, at(gate));
  me.yardless = true;
  const went = { n: 0 };
  outHooks.toTown = () => void went.n++;
  return { me, went, door: gate.door, stand: gate.stand };
}

/** Steps a frame at a time at 60 a second for `seconds`, or until `done`. */
function run(me: Out, seconds: number, done: () => boolean = () => false): void {
  for (let k = 0; k < seconds * 60 && !done(); k++) me.step(1 / 60);
}

describe("by Guild Town's gate", () => {
  test("with no yard here, Home walks you to the gate, in front of its door, and no further", () => {
    const { me, went, stand } = wanderer((g) => ({ x: g.stand.x + 40, y: g.stand.y + 72 }));
    expect(me.homeAt()).toEqual(stand);
    expect(me.home()).toBe("walk");
    run(me, 10, () => !me.abroad.figure.going);
    expect(Math.hypot(me.place.x - stand.x, me.place.y - stand.y)).toBeLessThan(2);
    run(me, 1);
    expect(went.n).toBe(0);
  });

  test("walking on into the doorway by the keys takes you back to the town, once", () => {
    const { me, went } = wanderer((g) => g.stand);
    me.steer(0, -1);
    run(me, 3, () => went.n > 0);
    expect(went.n).toBe(1);
    run(me, 2);
    expect(went.n).toBe(1);
  });

  test("a tap on the hall walks you into its doorway, and in", () => {
    const { me, went, door } = wanderer((g) => ({ x: g.stand.x - 30, y: g.stand.y + 40 }));
    expect(me.tap({ x: door.x + 10, y: door.y - 20 })).toBe(true);
    run(me, 6, () => went.n > 0);
    expect(went.n).toBe(1);
  });

  test("standing in the doorway, or walking along in front of it, does not take you in", () => {
    const { me, went, door } = wanderer((g) => ({ x: g.door.x - 40, y: g.door.y + 2 }));
    me.steer(1, 0);
    run(me, 1.5);
    me.steer(0, 0);
    run(me, 1);
    expect(went.n).toBe(0);
    me.put({ x: door.x, y: door.y + 2 });
    run(me, 1);
    expect(went.n).toBe(0);
  });

  test("with no yard here, Home far from the gate calls the trap and drives to Guild Town's gate", () => {
    const { me, stand } = wanderer((g) => g.stand);
    // Far from the gate: further than Home walks.
    me.put({ x: stand.x, y: stand.y + 16 * 60 });
    const driven: Place[] = [];
    const tap = me.abroad.tap.bind(me.abroad);
    me.abroad.tap = (to) => {
      driven.push(to);
      return tap(to);
    };
    expect(me.home()).toBe("drive");
    run(me, 6, () => me.abroad.phase === "riding");
    me.step(1 / 60);
    expect(driven).toEqual([stand]);
  });

  test("a trap waiting for you is no obligation: walking on into the doorway takes you back to the town all the same", () => {
    const { me, went, stand } = wanderer((g) => g.stand);
    // A trap called to wait a little way off, as at a gate.
    expect(me.abroad.callTo({ x: stand.x + 96, y: stand.y + 48 })).toBe(true);
    run(me, 2, () => me.abroad.phase === "waiting");
    expect(me.abroad.phase).toBe("waiting");
    me.steer(0, -1);
    run(me, 3, () => went.n > 0);
    expect(went.n).toBe(1);
  });

  test("with a yard of yours here, Home is your own gate, as ever", () => {
    const { me, stand } = wanderer((g) => g.stand);
    me.yardless = false;
    expect(me.homeAt()).not.toEqual(stand);
    expect(me.homeAt()).toEqual(me.solids.outside());
  });

  test("when the page's places move, you stay where you are in the country, on foot", () => {
    const { me } = wanderer((g) => g.stand);
    me.steer(1, 0);
    run(me, 0.5);
    const there = toCountry(me.place.x, me.place.y);
    runAt({ x: 4096, y: -2048 });
    me.moved(-4096, 2048);
    expect(toCountry(me.place.x, me.place.y)).toEqual(there);
    expect(me.abroad.phase).toBe("foot");
  });
});
