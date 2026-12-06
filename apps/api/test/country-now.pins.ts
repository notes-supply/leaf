/**
 * A cart bought on a home and three large outposts twelve hours behind (`country-now.test.ts` makes
 * the same buy an hour behind): the play service catches the twelve hours up on its worker as the
 * cart is bought, none of it on the thread that serves, other calls are answered meanwhile, and the
 * state kept is the one caught up first and given the cart after. Long (two catch-ups of four large
 * yards), so run by name, not by `bun test`: `bun test ./test/country-now.pins.ts`.
 */
import { describe, it } from "bun:test";

import { countryLeaves } from "./country-leaf.ts";
import { HOUR, sameAsCaughtUpFirst } from "./country-now.ts";

const { leafWith } = countryLeaves();

describe("a change of the country's to a yard twelve hours behind", () => {
  it("is made on the yard the play service brought to now on its worker, none of it here, other calls answered meanwhile, the same as catching up first", async () => {
    await sameAsCaughtUpFirst(leafWith, 12 * HOUR);
  }, 3_600_000);
});
