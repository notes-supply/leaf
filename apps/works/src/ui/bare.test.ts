/**
 * A bare plot's card (`isBare`): under its price it says "Half price for bare land" while it is not the yard's; a plot with
 * something in it, or one the yard owns, says nothing of it.
 */
import { afterEach, beforeEach, expect, test } from "bun:test";

import { LAND, plotOn } from "@sequoia-leaf/factory";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { BARE_LINE, plotCard, type PlotPrint } from "./land.ts";

// The card is made of elements: on the stand-in page.
const page = { done: (): void => undefined };
beforeEach(() => void (page.done = aPage().done));
afterEach(() => page.done());

const hands = {
  buy: () => true,
  clear: () => true,
  lineUp: () => true,
  takeOut: () => true,
  refuse: () => undefined,
  how: () => undefined,
};
/** A plot's card as the page prints it, for sale at 750 Coins and bare unless said. */
const print = (over: Partial<PlotPrint> = {}): PlotPrint => ({
  card: "plot",
  plot: plotOn(LAND, "meadow"),
  name: "Little Star Field",
  why: "",
  purpose: null,
  price: 750,
  rise: null,
  state: "for sale",
  not: null,
  stream: null,
  bare: true,
  ground: [],
  seams: [],
  short: 0,
  visiting: false,
  clearing: null,
  lined: null,
  lineUp: null,
  clerk: null,
  ...over,
});
const bodies = (p: PlotPrint): string[] =>
  (plotCard(p, hands).blocks ?? []).flatMap((b) => ("body" in b && typeof b.body === "string" ? [b.body] : []));

test("a bare plot's card says it is bare land at half price, under its price, while it is for sale or not yet", () => {
  expect(BARE_LINE).toBe("Half price for bare land");
  expect(plotCard(print(), hands).actions?.map((a) => a.label)).toEqual(["Buy for 750"]);
  expect(bodies(print())).toContain(BARE_LINE);
  expect(bodies(print({ state: "not yet", not: "Not for sale yet" }))).toEqual([
    "Not for sale yet.",
    "It costs 750 Coins.",
    BARE_LINE,
  ]);
});

test("a plot with something in it, or one the yard owns, says nothing of bare land", () => {
  expect(bodies(print({ bare: false }))).not.toContain(BARE_LINE);
  expect(bodies(print({ state: "owned" }))).not.toContain(BARE_LINE);
});
