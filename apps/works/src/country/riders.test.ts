import { describe, expect, test } from "bun:test";

import { readWorld } from "@sequoia-leaf/world";
import { go, type Ride, seconds, seen } from "@sequoia-leaf/world/ride";

import { EASE, easeRider, heardInto, rideMoment, type Rider } from "./riders.ts";

const world = readWorld(await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text());
const capital = world.towns.find((t) => t.kind === "capital")?.node ?? 0;
const harbour = world.towns.find((t) => t.kind === "harbour")?.node ?? 0;
const FRAME = 1 / 60;

/** Leaf's answer for one ride: Alice's ride numbered `n`, which left `ago` seconds before Leaf answered. */
const answer = (ride: Ride, n: number, ago: number) => ({
  rides: [{ player: "alice", name: "Alice", n, from: ride.from, to: ride.to, ago }],
});

/** A steady run of numbers in [0, 1) from a seed, for answers that come as unevenly as a slow phone's. */
function uneven(seed: number): () => number {
  let x = seed;
  return () => {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648;
    return x / 2_147_483_648;
  };
}

describe("other members' rides as a page hears them", () => {
  test("a ride heard through answers that come slowly and unevenly is planned once and never jumps", () => {
    const ride = go(world, capital, harbour, 0);
    const long = seconds(world, ride);
    // On this page's clock the ride left at 1000; Leaf is asked every 3 s, each answer 0.05 to 1.5 s on the way.
    const left = 1000;
    const late = uneven(7);
    let riders: Rider[] = [];
    let first: Rider | undefined;
    let quickest = Infinity;
    let at: { x: number; y: number } | null = null;
    let now = left + 0.5;
    // Each frame: eased, and the trap no further from where it was than the ride's pace allows, eased a fifth faster.
    const frame = (): void => {
      for (const r of riders) easeRider(r, FRAME);
      const r = riders[0];
      if (r !== undefined) {
        const s = seen(world, r.ride, rideMoment(r, now));
        if (at !== null) expect(Math.hypot(s.x - at.x, s.y - at.y)).toBeLessThanOrEqual(72 * (1 + EASE) * FRAME + 1e-9);
        at = { x: s.x, y: s.y };
      }
    };
    for (let ask = 0; ask * 3 + 1 < long; ask++) {
      const askedAt = left + 1 + ask * 3;
      const lag = 0.05 + late() * 1.45;
      quickest = Math.min(quickest, lag);
      for (; now < askedAt + lag; now += FRAME) frame();
      riders = heardInto(riders, world, answer(ride, 1, askedAt - left), now);
      first ??= riders[0];
      // The same ride by Leaf's number: the same value, so its route is never planned again.
      expect(riders[0]?.ride).toBe(first?.ride);
    }
    // When it left is judged by the quickest answer, the trap eased to it.
    expect(first?.soonest).toBeCloseTo(left + quickest, 1);
    for (let k = 0; k < 60 * 10; k++, now += FRAME) frame();
    expect(first?.shown).toBeCloseTo(first?.soonest ?? 0, 9);
  });

  test("a new number is a new ride; the same number, whatever its times say, is the same ride", () => {
    const one = go(world, capital, harbour, 0);
    const heard = heardInto([], world, answer(one, 4, 2), 100);
    const again = heardInto(heard, world, answer(one, 4, 0.5), 103);
    expect(again[0]).toBe(heard[0]);
    const back = go(world, harbour, capital, 0);
    const next = heardInto(again, world, answer(back, 5, 0), 104);
    expect(next[0]).not.toBe(heard[0]);
    expect(next[0]?.ride.to).toBe(capital);
  });

  test("a ride with no number, or one off the world, is left out", () => {
    const one = go(world, capital, harbour, 0);
    const bare = { rides: [{ player: "alice", name: "Alice", from: one.from, to: one.to, ago: 1 }] };
    expect(heardInto([], world, bare, 100)).toEqual([]);
    expect(heardInto([], world, answer({ ...one, to: world.nodes.length + 5 }, 1, 1), 100)).toEqual([]);
  });
});
