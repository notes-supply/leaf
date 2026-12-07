/**
 * Taking an outpost at its site's offer (`offer.ts`): what the card says (free or not, what its land is
 * rich in against a home, the price, Leaf's own words why not), and a take through a stand-in Leaf: asked
 * again while Leaf makes the land, then taken and the card put away; or refused, Leaf's words under the
 * button and the town asked about again.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import type { OutpostChoices, Outposts, OutpostTaking } from "./leaf.ts";
import { outpostBody, OutpostOffer, type OutpostShown } from "./offer.ts";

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
  taking: false,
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

/** The stand-in page the card is drawn on, with the corner the feed writes in. */
function onPage(): void {
  const stood = aPage();
  page.done = stood.done;
  // The corner the feed writes in, as many lines as it keeps.
  const feed = Object.defineProperty(new Part("div"), "children", { get: (): Part[] => feed.kids });
  Object.assign(document, { getElementById: (id: string) => (id === "feed" ? feed : null) });
}

describe("an outpost site's card", () => {
  beforeEach(onPage);

  test("a free site: free, rich in its town's two things with its tiles of each against a home, its price, and a gold button that takes it", () => {
    const { body, foot } = outpostBody(SHOWN, NONE);
    const words = body.map(textOf).join(" | ");
    expect(words).toContain("Free");
    expect(words).toContain("Rich in ore and star crystal: 4 times a home's share of each.");
    expect(words).toContain("Its land has 312 tiles of ore and 180 of star crystal.");
    expect(words).toContain("50,000");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(false);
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
});

/** A stand-in for Leaf's outpost routes: its answers to a take in turn, and every call. */
function leafOf(takes: OutpostTaking[]): Outposts & { readonly calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    choices: async (town) => {
      calls.push(`choices ${town}`);
      return chosen(null);
    },
    take: async (site) => {
      calls.push(`take ${site}`);
      return takes.shift() ?? { is: "failed" };
    },
    giveUp: async () => ({ is: "failed" }),
  };
}

const FACTS = { site: 91, town: "Broadfield", things: ["ore", "crystal"] as const, tiles: null };

describe("taking a site at its offer", () => {
  test("one press: asked again while Leaf makes the land, then taken, and the card put away", async () => {
    onPage();
    const leaf = leafOf([
      { is: "coming", seconds: 0 },
      { is: "taken", site: 91, town: 2, land: "abc", rev: 4 },
    ]);
    const offer = new OutpostOffer(leaf);
    offer.open(FACTS, 2);
    await offer.take();
    expect(leaf.calls).toEqual(["choices 2", "take 91", "take 91"]);
    expect(offer.site).toBeNull();
  });

  test("refused: Leaf's own words under the button, the card still up, and the town asked about again", async () => {
    onPage();
    const leaf = leafOf([{ is: "refused", code: "site_taken", message: "Somebody has taken that site" }]);
    const offer = new OutpostOffer(leaf);
    offer.open(FACTS, 2);
    await offer.take();
    expect(offer.site).toBe(91);
    expect(leaf.calls).toEqual(["choices 2", "take 91", "choices 2"]);
    expect(textOf(document.body)).toContain("Somebody has taken that site.");
  });
});
