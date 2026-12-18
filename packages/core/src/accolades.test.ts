import { expect, test } from "bun:test";

import { ACCOLADES, canWearTitle, titleOf, wornTitle } from "./accolades.ts";

test("each accolade has one id, a short earned line and a short title", () => {
  expect(new Set(ACCOLADES.map((a) => a.id)).size).toBe(ACCOLADES.length);
  for (const a of ACCOLADES) {
    expect(a.earned.trim().split(/\s+/).length).toBeLessThanOrEqual(10);
    expect(a.earned).not.toContain("\n");
    if (a.title !== null) expect(a.title.split(" ").length).toBeLessThanOrEqual(3);
  }
  expect(titleOf("founder")).toMatchObject({ game: "works", title: "Founder" });
  expect(titleOf("unknown")).toBeUndefined();
});

test("the first title earned is worn until the player chooses, including choosing none", () => {
  const held = [
    { id: "founder", at: 1 },
    { id: "makes-everything", at: 2 },
    { id: "all-on-one-plot", at: 2 },
  ] as const;
  expect(wornTitle([], undefined)).toBeUndefined();
  expect(wornTitle(held, undefined)).toEqual(held[0]);
  expect(wornTitle(held, null)).toBeUndefined();
  expect(wornTitle(held, "founder")).toEqual(held[0]);
  expect(titleOf(wornTitle(held, "makes-everything")?.id)?.title).toBe("Maker of Everything");
  expect(titleOf(wornTitle(held, "all-on-one-plot")?.id)?.title).toBe("One-Plot Maker");
  expect(wornTitle(held, "other")).toBeUndefined();
});

test("a player can take their title off or put on one they hold", () => {
  expect(canWearTitle([], "founder")).toBe(false);
  expect(canWearTitle(["founder"], "other")).toBe(false);
  expect(canWearTitle(["founder"], "founder")).toBe(true);
  expect(canWearTitle(["founder"], null)).toBe(true);
});
