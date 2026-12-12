/**
 * A price lowered under a yard that had paid toward it (tier 8 to 10's research halved on 12-12): what
 * it was given is kept; given at or past the new price, it is done as the yard is read back, and what
 * it was given past the price is paid back into the till at what the depot pays for it.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";

const MAINS = F.goal("mains");
const STEEL_FOLIO = F.item("steelfolio");
const price = F.GOALS[MAINS]?.want[STEEL_FOLIO] ?? 0;

/** A tier 9 yard that knows the Steel folio, studying "A heavier main" and kept having given it `given` Steel folios. */
function kept(given: number): F.Yard {
  const y = F.create({ tier: 9 });
  const rec: Record<string, unknown> = JSON.parse(F.encode(y));
  const done = [...(Array.isArray(rec.done) ? rec.done : []), "steelfolios"];
  const text = JSON.stringify({ ...rec, done, line: ["mains"], got: { mains: { steelfolio: given } } });
  const back = F.decode(text, y.land);
  if (!back) throw new Error("the yard does not read back");
  return back;
}

describe("a research whose price was lowered after the yard paid toward it", () => {
  test("is halved: 62,500 Steel folios, down from 125,000", () => {
    expect(price).toBe(62_500);
  });

  test("given less than its new price, it keeps what it was given and is still studied", () => {
    const y = kept(40_000);
    expect([y.done.includes(MAINS), y.line[0], y.got[MAINS]?.[STEEL_FOLIO], y.till]).toEqual([
      false,
      MAINS,
      40_000,
      kept(0).till,
    ]);
  });

  test("given its new price, it is done as the yard is read back, and nothing is paid back", () => {
    const y = kept(price);
    expect([y.done.includes(MAINS), y.line.includes(MAINS), y.open.depot, y.till]).toEqual([
      true,
      false,
      750,
      kept(0).till,
    ]);
  });

  test("given past its new price, it is done, and each folio past it is paid back at the depot's price", () => {
    const y = kept(100_000);
    const back = (100_000 - price) * F.arrivalOf(STEEL_FOLIO, 9);
    expect([y.done.includes(MAINS), y.till - kept(0).till]).toEqual([true, back]);
    // 37,500 Steel folios at 19 Coins each.
    expect(back / F.MILLI).toBe(712_500);
  });
});
