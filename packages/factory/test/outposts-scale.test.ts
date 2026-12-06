/**
 * What a state of several yards costs (`src/outposts.ts`): four large yards as one player's, a home
 * and three outposts ticked together, against the same four ticked each alone. A tick of the four is
 * the four yards' ticks and the clock's once, and what they hold is theirs, the player's once. Its
 * work is counted in numbers read (`reads.ts`), which a busy machine does not stretch; and so is the
 * work of twelve routes between them (`four-yards.ts`).
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { fresh, together, withRoutes } from "./four-yards.ts";
import { countReads } from "./reads.ts";

/** The numbers a yard reads in `ticks` ticks, after one to work its plumbing out. */
function readsIn(y: F.Yard, ticks = 20): number {
  F.step(y);
  const reads = countReads(y);
  for (let t = 0; t < ticks; t++) F.step(y);
  return reads();
}

describe("a state of four large yards", () => {
  test("ticks with the work of the four alone, and holds what they hold but the player's things once", () => {
    const alone = [fresh(), fresh(), fresh(), fresh()];
    const four = together();
    const held = { four: F.bytesHeld(four), alone: alone.reduce((n, y) => n + F.bytesHeld(y), 0) };
    const each = alone.map((y) => readsIn(y));
    const sum = each.reduce((a, b) => a + b, 0);
    const both = readsIn(four);
    console.log(
      `twenty ticks: the four together read ${both} numbers, alone ${each.join(" + ")} = ${sum}; ` +
        `held: together ${(held.four / 1024).toFixed(0)} KB, alone ${(held.alone / 1024).toFixed(0)} KB`,
    );
    // The four's work, within a twentieth either way: one depot and one till for the four change a
    // little of what they do (329,776 against 317,553 when this was written).
    expect(both).toBeLessThan(sum * 1.05);
    expect(both).toBeGreaterThan(sum * 0.95);
    expect(held.four).toBeLessThanOrEqual(held.alone);
    expect(four.outposts.map((o) => o.kind.filter((k) => k !== F.NONE).length)).toEqual(
      alone.slice(1).map((y) => y.kind.filter((k) => k !== F.NONE).length),
    );
  }, 120_000);

  test("with twelve routes and 240 carts between them does about the same work, and is kept and stilled small", () => {
    const docked = withRoutes(together(), false);
    const yard = withRoutes(together());
    const [without, routed] = [readsIn(docked), readsIn(yard)];
    const kept = F.encode(yard);
    const still = JSON.stringify(F.FACTORY.still?.(yard) ?? null);
    console.log(
      `twenty ticks: with twelve routes ${routed} numbers read, with their docks and none ${without}; ` +
        `kept ${kept.length} B (${gz(kept)} B gzipped) against ${F.encode(docked).length} B; still ${still.length} B (${gz(still)} B gzipped)`,
    );
    expect(yard.routes.length).toBe(12);
    // The routes' own work, within a twentieth of the same four yards with their docks and no route
    // (446,008 against 441,568 when this was written). The tick in time is a pin (`time.pins.ts`).
    expect(routed).toBeLessThan(without * 1.05);
    // Leaf's budget for a kept state: under 56 KB.
    expect(kept.length).toBeLessThan(56 * 1024);
  }, 120_000);
});

/** A text's size gzipped. */
const gz = (t: string): number => Bun.gzipSync(new TextEncoder().encode(t)).length;
