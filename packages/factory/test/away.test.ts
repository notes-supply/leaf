/**
 * A time away (`awayOf`, `clock.ts`), as the letter on coming back tells it: told after five minutes
 * with no command; never the minutes spent choosing a home (`placeOn` sees the yard as it places it);
 * and not told at all where it would say nothing of a yard where nothing could have been made.
 */
import { describe, expect, test } from "bun:test";

import { CASE_LAND } from "../review/cases.ts";
import * as F from "../src/index.ts";
import { near } from "./near.ts";
import { must, staged } from "./yards.ts";

const TEN_MINUTES = (10 * 60_000) / F.TICK_MS;

/** The yard run on ten minutes from its owner's last command, no command meanwhile. */
const tenMinutesOn = (y: F.Yard): F.Yard => {
  F.stepTo(y, y.seen.tick + TEN_MINUTES);
  return y;
};

describe("a time away", () => {
  test("is told after ten minutes with no command, of a yard making things", () => {
    const y = tenMinutesOn(staged("small"));
    expect(F.awayOf(y)).toMatchObject({ seconds: 600 });
    expect(F.awayOf(y)?.coins).toBeGreaterThan(0);
  });

  test("is never the minutes spent choosing a home: the yard placed on its land is seen as it is placed", () => {
    const y = tenMinutesOn(staged("small"));
    const placed = F.placeOn(y, CASE_LAND.land);
    if ("refused" in placed) throw new Error(placed.refused);
    expect(placed.yard.seen.tick).toBe(placed.yard.tick);
    expect(F.awayOf(placed.yard)).toBeNull();
    expect(F.awayOf(tenMinutesOn(placed.yard))).toMatchObject({ seconds: 600 });
  });

  test("is not told where it would say nothing of a yard with nothing built, as a new member's", () => {
    expect(F.awayOf(tenMinutesOn(F.create({ seed: 7 })))).toBeNull();
  });

  test("is told of a yard with something built that made nothing: that nothing reached the depot is news", () => {
    const y = F.create({ seed: 7 });
    must(y, { do: "build", kind: "belt", ...near(3, 0), dir: 0 });
    const away = F.awayOf(tenMinutesOn(y));
    expect(away).toMatchObject({ seconds: 600, coins: 0 });
    expect(away?.made.every((n) => n === 0)).toBe(true);
  });
});
