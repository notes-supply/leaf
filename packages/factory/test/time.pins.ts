/**
 * The rules' budgets that are times (the tick of a big yard, and of four large yards with routes
 * between them; a name's cleaning): held here, in the pins (`bun run pins`), which CI runs on a
 * machine of its own when the rules change (`rules` in `.github/workflows/ci.yml`), and not in the
 * unit tests, which count work and run beside whatever else a machine is doing.
 */
import { beforeAll, describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { gen, MAKING_MS, running } from "./big-yard.ts";
import { busyTickMs } from "./busy-yard.ts";
import { together, withRoutes } from "./four-yards.ts";

beforeAll(() => void gen(), MAKING_MS);

describe("time", () => {
  test("the median tick at about 6,000 pieces takes under 2 ms", () => {
    const y = running();
    const time = (before: () => void, n: number): number => {
      const times: number[] = [];
      for (let k = 0; k < n; k++) {
        before();
        const t = Bun.nanoseconds();
        F.step(y);
        times.push((Bun.nanoseconds() - t) / 1e6);
      }
      return times.toSorted((p, q) => p - q)[Math.floor(n / 2)] ?? Infinity;
    };
    const median = time(() => {}, 501);
    expect(median).toBeLessThan(2);
    const changed = time(() => F.changed(y), 21);
    const repowered = time(() => {
      y.powered = false;
      F.changed(y);
    }, 21);
    // The beat (tier 8: every charged cell loses a bar, once in 200 ticks in a yard that knows the charger), alone.
    const wire = F.rewire(y);
    const beats: number[] = [];
    for (let k = 0; k < 101; k++) {
      const t = Bun.nanoseconds();
      F.beat(y, wire);
      beats.push((Bun.nanoseconds() - t) / 1e6);
    }
    const beat = beats.toSorted((p, q) => p - q)[50] ?? Infinity;
    console.log(
      `the median tick ${median.toFixed(2)} ms, the beat ${beat.toFixed(3)} ms once in 200 ticks; the first after a change ${changed.toFixed(2)} ms, after power may have moved ${repowered.toFixed(2)} ms`,
    );
  });

  test("fifteen floors of busy fast merges take under 2 ms per tick", () => {
    const median = busyTickMs();
    console.log(`fifteen floors of busy fast merges: ${median.toFixed(3)} ms per tick`);
    expect(median).toBeLessThan(2);
  });

  test("the median tick of four large yards with twelve routes and 240 carts takes under 2 ms", () => {
    // As the unit test has them (`outposts-scale.test.ts`), which counts their work.
    const y = withRoutes(together());
    const times: number[] = [];
    for (let k = 0; k < 201; k++) {
      const t = Bun.nanoseconds();
      F.step(y);
      times.push((Bun.nanoseconds() - t) / 1e6);
    }
    const median = times.toSorted((p, q) => p - q)[100] ?? Infinity;
    console.log(`four large yards with twelve routes: the median tick ${median.toFixed(3)} ms`);
    expect(median).toBeLessThan(2);
  });

  test("a name of ten thousand characters is cleaned in under half a second", () => {
    // As the unit test has them (`printnames.test.ts`): a family of four is one character of seven.
    const family = "\u{1F468}\u{200d}\u{1F469}\u{200d}\u{1F467}\u{200d}\u{1F466}";
    const long = [
      "ab ".repeat(3334),
      `x${"\u{301}".repeat(10_000)}`,
      "\u{200d}".repeat(10_000),
      family.repeat(2000),
      "\u{202e}".repeat(10_000),
    ];
    const start = performance.now();
    for (const name of long) F.cleanName(name);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
