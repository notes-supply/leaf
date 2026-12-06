/**
 * You in the country with no yard of yours there (`wander.ts`): how the page opens by Guild Town's
 * gate, and the yard with no land that stands in for one.
 */
import { describe, expect, test } from "bun:test";

import { NONE } from "@sequoia-leaf/factory";

import { testCountry } from "../test/country.ts";
import { siteSolids } from "./figure/gate.ts";
import { CountrySolid } from "./figure/solid.ts";
import type { Choices } from "./home/routes.ts";
import { arrival, noYard } from "./wander.ts";

const chosen = (home: number | null, yard: boolean): Choices => ({ is: "chosen", home, yard, sites: [], move: null });
const never = async (): Promise<Choices> => {
  throw new Error("Leaf was asked");
};
const now = async (): Promise<void> => {};

describe("how the page opens", () => {
  test("not by the town's gate, or with the country shut: the yard, as ever, Leaf not asked", async () => {
    expect(await arrival(null, true, never, now)).toEqual({ at: "yard" });
    expect(await arrival("yard", true, never, now)).toEqual({ at: "yard" });
    expect(await arrival("square", false, never, now)).toEqual({ at: "yard" });
  });

  test("by the town's gate: on the square, with a home, with a yard and no home, or with no yard", async () => {
    expect(await arrival("square", true, async () => chosen(37, true), now)).toEqual({ at: "square", home: true });
    expect(await arrival("square", true, async () => chosen(null, true), now)).toEqual({
      at: "square",
      home: false,
      yard: true,
    });
    expect(await arrival("square", true, async () => chosen(null, false), now)).toEqual({
      at: "square",
      home: false,
      yard: false,
    });
  });

  test("Leaf asked of the capital again after the seconds it says while it works it out; shut opens the yard, and no word is the square with no yard opened", async () => {
    const said: Choices[] = [{ is: "coming", seconds: 3 }, { is: "coming", seconds: 2 }, chosen(null, false)];
    const asked: number[] = [];
    const waited: number[] = [];
    const by = await arrival(
      "square",
      true,
      async (town) => {
        asked.push(town);
        return said.shift() ?? { is: "failed" };
      },
      async (s) => void waited.push(s),
    );
    expect(by).toEqual({ at: "square", home: false, yard: false });
    expect(asked).toEqual([0, 0, 0]);
    expect(waited).toEqual([3, 2]);
    const others = await Promise.all(
      ([{ is: "shut" }, { is: "failed" }] as const).map((c) => arrival("square", true, async () => c, now)),
    );
    expect(others).toEqual([{ at: "yard" }, { at: "square", home: false, yard: true }]);
    expect(await arrival("square", true, async () => ({ is: "coming", seconds: 1 }), now)).toEqual({
      at: "square",
      home: false,
      yard: true,
    });
  });
});

describe("the yard with no land", () => {
  const y = noYard();

  test("has no plot, owns nothing, and has nothing on it, not even a depot", () => {
    expect(y.land.plots).toEqual([]);
    expect([...y.land.plot]).toEqual([NONE]);
    expect(y.plots).toEqual([]);
    expect([...y.kind]).toEqual([NONE]);
  });

  test("you are outside every fence of it, and walk the country's land where it lies", () => {
    const region = testCountry();
    const country = new CountrySolid(region);
    const solids = siteSolids(() => y, country);
    for (const p of [
      { x: 0, y: 0 },
      { x: 8, y: 8 },
      { x: 32630 * 16, y: 32930 * 16 },
    ]) {
      expect(solids.inside(p)).toBe(false);
      expect(solids.you.at(p.x, p.y)).toBe(country.at(p.x, p.y));
    }
  });
});
