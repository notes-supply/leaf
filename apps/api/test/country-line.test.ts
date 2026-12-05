import { describe, expect, it } from "bun:test";

import { PARTS } from "@sequoia-leaf/country";

import { HEAD, PlanLine, TYPICAL_MS } from "../src/country/line.ts";

describe("the line of the plan's parts", () => {
  it("keeps the first parts first, then the rest as the plan's thread orders it, a part asked for before all", () => {
    const line = new PlanLine(PARTS, new Set(["waters"]));
    expect(line.missing).toBe(PARTS.length - 1);
    for (const part of HEAD.slice(1)) {
      expect(line.toOrder).toBe(false);
      expect(line.next(0)).toBe(part);
      line.kept(part, 1, true);
    }
    line.asked("stretch-9-9");
    expect(line.toOrder).toBe(true);
    line.ordered(["town-5", "stretch-9-9", "town-4"]);
    expect(line.toOrder).toBe(false);
    expect([line.next(0), line.next(0), line.next(0)]).toEqual(["stretch-9-9", "town-5", "town-4"]);
  });

  it("tells a page to wait until the part is likely kept, from 1 to 30 seconds", () => {
    const line = new PlanLine(PARTS, new Set(["waters"]));
    expect(line.next(1000)).toBe("base");
    // The base takes about 45 seconds: told at most 30.
    expect(line.wait("base", 1000)).toBe(30);
    expect(line.wait("base", 1000 + (TYPICAL_MS.base ?? 0) - 4_200)).toBe(5);
    expect(line.wait("base", 1000 + (TYPICAL_MS.base ?? 0) + 60_000)).toBe(1);
    line.kept("base", 40_000, true);
    expect(line.next(0)).toBe("map-region");
    line.asked("stretch-2-2");
    // What is left of the map, then the stretch.
    expect(line.wait("stretch-2-2", 0)).toBe(Math.ceil(((TYPICAL_MS.map ?? 0) + (TYPICAL_MS.stretch ?? 0)) / 1000));
  });

  it("puts a part back in line only when asked for again, after it failed or was lost", () => {
    const line = new PlanLine(["waters", "base"], new Set());
    expect(line.next(0)).toBe("waters");
    line.failed();
    expect(line.next(0)).toBe("base");
    line.kept("base", 1, true);
    expect(line.next(0)).toBeNull();
    line.lost("base");
    line.asked("waters");
    line.asked("base");
    expect([line.next(0), line.next(0)]).toEqual(["base", "waters"]);
  });
});
