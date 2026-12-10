import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { LAND } from "@sequoia-leaf/factory";
import { ESTATE_YARD, readWorld } from "@sequoia-leaf/world";

import { homeRule } from "./rule.ts";
import { fits, ruleNeeds } from "./site.ts";

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
/** Every guild plot: the most a yard made before the world can have reached, for it could reach no other plot. */
const WHOLE = LAND.plots.map((p) => p.id);

describe("estates: no yard is too big for the world", () => {
  it("the whole guild land's stamp is 152 by 116, the yard box an estate holds", () => {
    expect(ruleNeeds(homeRule(WHOLE, false))).toEqual({ w: 152, h: 116 });
    expect(ruleNeeds(homeRule(WHOLE, false))).toEqual(ESTATE_YARD);
    // Any yard of guild plots needs no more, whichever it has reached.
    for (let n = 1; n <= WHOLE.length; n += 4) {
      const need = ruleNeeds(homeRule(WHOLE.slice(0, n), false));
      expect(need.w <= ESTATE_YARD.w && need.h <= ESTATE_YARD.h).toBe(true);
    }
  });

  it("are 12 or more home sites that hold the whole guild land, at least one near each town", () => {
    const need = ruleNeeds(homeRule(WHOLE, false));
    const estates = world.sites.filter((s) => s.kind === "home" && fits(s, need));
    expect(estates.length).toBeGreaterThanOrEqual(12);
    for (const t of world.towns) {
      const [x, y] = [t.square.x + t.square.w / 2, t.square.y + t.square.h / 2];
      const near = estates.filter(
        (s) => s.town === t.id && Math.hypot(s.yard.x + s.yard.w / 2 - x, s.yard.y + s.yard.h / 2 - y) <= 1300,
      );
      expect([t.name, near.length > 0]).toEqual([t.name, true]);
    }
  });
});
