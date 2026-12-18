/**
 * What a thing is for at a tier (`forAt`, 13-12, the lead): what a gate's, a seam's and a load's card say, so nobody
 * carts a thing home to find out. From the rules alone: the burners that burn it and how long a piece lasts, what it goes
 * into, the first tier past the member's where it goes into something new, or that nothing takes it but the depot.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";

const at = (thing: F.ItemName, tier: number): string => F.forAt(F.item(thing), tier);

describe("what a thing is for", () => {
  test("coal burns in a boiler from the first, and goes into steel and annealed copper from tier 9", () => {
    expect([at("coal", 7), at("coal", 9)]).toEqual([
      "Coal burns in a boiler: a piece lasts 24 seconds. From tier 9 it goes into steel and annealed copper too.",
      "Coal burns in a boiler: a piece lasts 24 seconds. It goes into steel and annealed copper.",
    ]);
  });

  test("a thing nothing takes yet says when something will, and one a machine breaks says what it breaks into", () => {
    expect([at("tar", 5), at("salvage", 7), at("stone", 7)]).toEqual([
      "Nothing takes tar before tier 6, when it goes into pitch, creosote and spirit.",
      "Salvage goes into copper, ingots, glass and 2 more.",
      "Stone goes into bricks and stone slings.",
    ]);
  });
});
