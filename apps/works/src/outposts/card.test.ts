/**
 * An outpost site's card (`card.ts`): free or not, what its land would bring you in the rules' own lines
 * (in your own numbers where the page holds its land, else when each thing is first wanted), the price
 * on the button that takes it, and why it may not be taken now: Leaf's own words, or another site being taken.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { create, outpostWords } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { LOOKING, offerLines, outpostBody, type OutpostShown } from "./card.ts";
import type { OutpostChoices, OutpostSite } from "./leaf.ts";

const FREE: OutpostSite = { site: 91, free: true, yours: false, drive: null };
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
  lines: [
    "Star crystal: your home digs 26 a minute; tier 7 wants 184. This land: 3 by the house, up to 512 more.",
    "Ore: your home digs 120 a minute; tier 7 wants 90. This land: 40 by the house, up to 900 more.",
  ],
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

/** The lines of a free site's card whose drive from your home is `drive`. */
const at = (drive: { lanes: number; roads: number } | null): string[] =>
  outpostBody({ ...SHOWN, choices: chosen(null, [{ ...FREE, drive }]) }, NONE).body.map((p) =>
    p instanceof Part ? p.textContent : "",
  );

describe("an outpost site's card", () => {
  beforeEach(onPage);

  test("a free site: free, what its land would bring you in the rules' lines as they are given, its price, and a gold button that takes it for that price", () => {
    const { body, foot } = outpostBody(SHOWN, NONE);
    const lines = body.map((p) => (p instanceof Part ? p.textContent : ""));
    expect(lines[0]).toBe("Free");
    for (const line of SHOWN.lines) expect(lines).toContain(line);
    expect(body.map(textOf).join(" | ")).toContain("50,000");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(false);
    expect(takeButton(foot)?.textContent).toBe("Take it for 50,000 Coins");
  });

  test("the lines are the rules', in your own numbers on the land; never when each thing is first wanted: looking, or not known", () => {
    const home = create({ seed: 7, tier: 7 });
    const land = bareLand(
      6,
      4,
      [
        [0, 0, "ore"],
        [1, 0, "crystal"],
        [4, 3, "crystal"],
      ],
      [3, 2],
    );
    expect(offerLines(home, land, ["crystal", "ore"])).toEqual(outpostWords(home, land, ["crystal", "ore"]));
    expect(offerLines(home, "looking", ["crystal", "ore"])).toEqual([LOOKING]);
    expect(offerLines(home, null, ["crystal", "ore"])).toEqual([
      "Star crystal: how much this land holds is not known.",
      "Ore: how much this land holds is not known.",
    ]);
    expect(offerLines(home, null, ["stone", "coal"]).join(" ")).not.toMatch(/first wanted/);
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

  test("under the town's name, how long the drive is from your home, as Leaf measured it; nothing where Leaf gave none", () => {
    // 1,204 tiles of lanes at 28 a second and 35,802 of roads at 72: 540 s.
    expect(at({ lanes: 1_204, roads: 35_802 }).slice(0, 2)).toEqual(["About 9 minutes' drive from your home.", "Free"]);
    expect(at({ lanes: 96, roads: 2 })[0]).toBe("Under a minute's drive from your home.");
    expect(at(null)[0]).toBe("Free");
  });

  test("another site being taken: said, and the button not offered (one take at a time)", () => {
    const { foot } = outpostBody({ ...SHOWN, taking: { site: 77, town: "Kettle Ford" } }, NONE);
    expect(foot.map(textOf).join(" | ")).toContain("A site in Kettle Ford is being taken. One is taken at a time.");
    expect(takeButton(foot)?.textContent).toBe("Take it for 50,000 Coins");
    expect(takeButton(foot)?.hasAttribute("disabled")).toBe(true);
  });
});
