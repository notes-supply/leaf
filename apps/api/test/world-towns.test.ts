import { describe, expect, it } from "bun:test";

import { siteCarts } from "../src/world/claims.ts";
describe("a home's routes on everyone's map", () => {
  it("name a site at each end: the home's where the postcard names none, and no routes to retired towns", () => {
    const run = { length: 900, carts: 2, since: 1 };
    expect(
      siteCarts(7, [
        { town: 3, ...run },
        { from: 40, town: 3, ...run },
        { from: 40, ...run },
        { to: 41, ...run },
        { from: 40, to: 41, ...run },
      ]),
    ).toEqual([
      { site: 40, to: 7, ...run },
      { site: 7, to: 41, ...run },
      { site: 40, to: 41, ...run },
    ]);
  });
});
