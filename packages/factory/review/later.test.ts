/**
 * `keptLater` (`src/later.ts`) against what this Leaf reads: a text `decode` reads is never a newer Leaf's. Every yard
 * row pinned from the writer's cases and frozen saves, a yard the writer writes now at its newest, and that yard said as
 * every version from 0 to 99: whichever of them reads here must not be left as a newer Leaf's. A version added to the
 * reader without `later.ts` fails here.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { keptLands, PINS } from "./golden.ts";

/** A yard the writer writes now at its newest: one that has sold to a town's building. */
function newest(): string {
  const y = F.create({ seed: 3, tier: 3 });
  y.built = [{ town: 1, sold: F.untally({ hull: 3 }, 9) }];
  return F.encode(y);
}

describe("a yard this Leaf reads", () => {
  test("is never a newer Leaf's: each yard row pinned", () => {
    const lands = keptLands();
    const rows = PINS.rows("yard");
    expect(rows.length).toBeGreaterThan(0);
    const later = rows
      .filter((r) => F.decode(r.row.text, lands) !== null && F.keptLater(r.row.text))
      .map((r) => r.path);
    expect(later).toEqual([]);
  });

  test("is never a newer Leaf's: the writer's newest, said as any version this Leaf reads", () => {
    const rec: Record<string, unknown> = JSON.parse(newest());
    let read = 0;
    for (let v = 0; v < 100; v++) {
      const text = JSON.stringify({ ...rec, v });
      if (F.decode(text) === null) continue;
      read++;
      expect([v, F.keptLater(text)]).toEqual([v, false]);
    }
    expect(read).toBeGreaterThan(0);
    expect(F.keptLater(newest())).toBe(false);
  });
});
