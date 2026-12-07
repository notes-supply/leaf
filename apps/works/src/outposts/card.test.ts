/**
 * An outpost site's card (`card.ts`): free or not, what its land is rich in against a home, the price on
 * the button that takes it, and why it may not be taken now: Leaf's own words, or another site being taken.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { outpostBody, type OutpostShown } from "./card.ts";
import type { OutpostChoices } from "./leaf.ts";

const FREE = { site: 91, free: true, yours: false };
const chosen = (refused: { code: string; message: string } | null, sites = [FREE]): OutpostChoices => ({
  is: "chosen",
  town: 2,
  sites,
  price: 50_000,
  refused,
});
const SHOWN: OutpostShown = {
  site: 91,
  town: "Broadfield",
  things: ["ore", "crystal"],
  tiles: [312, 180],
  choices: chosen(null),
  taking: null,
  said: null,
};
const NONE = { take: () => {}, close: () => {} };

/** The text of a part and all under it. */
const textOf = (p: unknown): string => (p instanceof Part ? `${p.textContent} ${p.kids.map(textOf).join(" ")}` : "");

/** The gold button of a card's foot. */
const takeButton = (foot: readonly HTMLElement[]): Part | undefined =>
  foot
    .flatMap((f) => (f instanceof Part ? [f, ...f.kids] : []))
    .find((p): p is Part => p instanceof Part && p.className.includes("choose-take"));

const page: { done: () => void } = { done: () => {} };
afterEach(() => page.done());

/** The stand-in page the card is drawn on. */
function onPage(): void {
  page.done = aPage().done;
}

describe("an outpost site's card", () => {
  beforeEach(onPage);

  test("a free site: free, rich in its town's two things with its tiles of each against a home, its price, and a gold button that takes it for that price", () => {
    const { body, foot } = outpostBody(SHOWN, NONE);
    const words = body.map(textOf).join(" | ");
    expect(words).toContain("Free");
    expect(words).toContain("Rich in ore and star crystal: 4 times a home's share of each.");
    expect(words).toContain("Its land has 312 tiles of ore and 180 of star crystal.");
    expect(words).toContain("50,000");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(false);
    expect(takeButton(foot)?.textContent).toBe("Take it for 50,000 Coins");
  });

  test("Coins short: the button still says its price, not offered, with Leaf's words why", () => {
    const refused = { code: "not_enough_coins", message: "Not enough Coins: 12,000 short" };
    const { foot } = outpostBody({ ...SHOWN, choices: chosen(refused) }, NONE);
    expect(foot.map(textOf).join(" | ")).toContain("Not enough Coins: 12,000 short.");
    expect(takeButton(foot)?.textContent).toBe("Take it for 50,000 Coins");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(true);
  });

  test("where one may not be taken now, Leaf's own words why, and the button not offered", () => {
    const refused = { code: "not_yet", message: "Outpost 2 may be taken once tier 6's commission is done" };
    const { foot } = outpostBody({ ...SHOWN, choices: chosen(refused) }, NONE);
    expect(foot.map(textOf).join(" | ")).toContain("Outpost 2 may be taken once tier 6's commission is done.");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(true);
  });

  test("a site somebody holds is said so, and not offered", () => {
    const { body, foot } = outpostBody({ ...SHOWN, choices: chosen(null, [{ ...FREE, free: false }]) }, NONE);
    expect(body.map(textOf).join(" | ")).toContain("Somebody's outpost or home");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(true);
  });

  test("its own take under way: the button says so and is not offered", () => {
    const { foot } = outpostBody({ ...SHOWN, taking: { site: 91, town: "Broadfield" } }, NONE);
    expect(takeButton(foot)?.textContent).toBe("Taking it...");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(true);
  });

  test("another site being taken: said, and the button not offered (one take at a time)", () => {
    const { foot } = outpostBody({ ...SHOWN, taking: { site: 77, town: "Kettle Ford" } }, NONE);
    expect(foot.map(textOf).join(" | ")).toContain("A site in Kettle Ford is being taken. One is taken at a time.");
    expect(takeButton(foot)?.textContent).toBe("Take it for 50,000 Coins");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(true);
  });
});
