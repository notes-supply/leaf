/**
 * The page's reading of each answer Leaf's outpost routes give (`docs/COUNTRY.md` 10), shaped as Leaf's
 * schemas send them (`apps/api/src/api/country.ts`: `OutpostChoices`, `HomeTaken`, `OutpostGiven`; the
 * refusals `OutpostRefused`): a town's sites with the price and why one may not be taken, "coming", the
 * country shut, an outpost taken and given up, a refusal with Leaf's own words, anything else as
 * `failed`; and what the page sends.
 */
import { describe, expect, test } from "bun:test";

import type { Answer } from "@sequoia-leaf/kit/net.ts";

import { outpostsOn, readGivingUp, readOutpostChoices, readOutpostTaking } from "./leaf.ts";

const SHUT: Answer = { status: 404, body: { code: "country_shut", message: "The country is not open yet" } };
const COMING: Answer = { status: 202, body: { code: "coming", message: "Ask again in 3 seconds.", seconds: 3 } };
const SITES = [
  { site: 91, free: true, yours: false, drive: { lanes: 1_204, roads: 35_802 } },
  { site: 92, free: false, yours: true, drive: { lanes: 96, roads: 0 } },
  { site: 93, free: false, yours: false, drive: null },
];

describe("a town's sites as outposts", () => {
  test("each site free or not, yours or not, and its drive from your home's gate; the next outpost's price, and nothing refused", () => {
    expect(readOutpostChoices({ status: 200, body: { town: 2, sites: SITES, price: 150_000, refused: null } })).toEqual(
      { is: "chosen", town: 2, sites: SITES, price: 150_000, refused: null },
    );
  });

  test("why one may not be taken now, in Leaf's words; past the last, no price", () => {
    const refused = { code: "too_many", message: "You have 3 outposts: no more may be taken" };
    expect(readOutpostChoices({ status: 200, body: { town: 2, sites: SITES, price: null, refused } })).toEqual({
      is: "chosen",
      town: 2,
      sites: SITES,
      price: null,
      refused,
    });
  });

  test("Leaf working the town's sites out, the country shut, and anything else", () => {
    expect(readOutpostChoices(COMING)).toEqual({ is: "coming", seconds: 3 });
    expect(readOutpostChoices(SHUT)).toEqual({ is: "shut" });
    for (const body of [
      { town: 2, sites: [{ site: "91", free: true, drive: null }], price: 1, refused: null },
      // A drive that is not two whole numbers, none below 0, or none at all.
      { town: 2, sites: [{ site: 91, free: true, drive: { lanes: 1.5, roads: 0 } }], price: 1, refused: null },
      { town: 2, sites: [{ site: 91, free: true, drive: { lanes: -1, roads: 0 } }], price: 1, refused: null },
      { town: 2, sites: [{ site: 91, free: true, drive: { lanes: 1 } }], price: 1, refused: null },
      { town: 2, sites: [{ site: 91, free: true }], price: 1, refused: null },
      { town: 2, sites: SITES, price: "1", refused: null },
      { town: 2, sites: SITES, price: 1, refused: "no" },
      { sites: SITES, price: 1, refused: null },
    ])
      expect(readOutpostChoices({ status: 200, body })).toEqual({ is: "failed" });
    expect(readOutpostChoices({ status: 500, body: null })).toEqual({ is: "failed" });
  });
});

describe("taking an outpost", () => {
  test("taken: the site, its town, its land record and the yard's revision", () => {
    expect(readOutpostTaking({ status: 200, body: { site: 91, town: 2, land: "abc", rev: 7 } })).toEqual({
      is: "taken",
      site: 91,
      town: 2,
      land: "abc",
      rev: 7,
    });
    expect(readOutpostTaking(COMING)).toEqual({ is: "coming", seconds: 3 });
    expect(readOutpostTaking(SHUT)).toEqual({ is: "shut" });
  });

  test("refused: its code and Leaf's own words, every refusal Leaf names", () => {
    for (const [code, message] of [
      ["site_taken", "Somebody has taken that site"],
      ["town_not_open", "That town takes no outposts"],
      ["no_home", "Take a home before an outpost"],
      ["not_yet", "Outpost 2 may be taken once tier 6's commission is done"],
      ["not_enough_coins", "Not enough Coins: 12,000 short"],
      ["too_many", "You have 3 outposts: no more may be taken"],
    ] as const)
      expect(readOutpostTaking({ status: 409, body: { code, message } })).toEqual({ is: "refused", code, message });
  });

  test("a taken answer missing anything, and any other answer, is failed", () => {
    expect(readOutpostTaking({ status: 200, body: { site: 91, town: 2, rev: 7 } })).toEqual({ is: "failed" });
    expect(readOutpostTaking({ status: 500, body: { code: "x" } })).toEqual({ is: "failed" });
  });
});

describe("giving an outpost up", () => {
  test("given up: the yard's revision; refused in Leaf's words; shut; anything else failed", () => {
    expect(readGivingUp({ status: 200, body: { rev: 9 } })).toEqual({ is: "given", rev: 9 });
    expect(
      readGivingUp({ status: 409, body: { code: "not_bare", message: "Take up everything on the outpost first" } }),
    ).toEqual({
      is: "refused",
      code: "not_bare",
      message: "Take up everything on the outpost first",
    });
    expect(readGivingUp(SHUT)).toEqual({ is: "shut" });
    expect(readGivingUp({ status: 200, body: {} })).toEqual({ is: "failed" });
  });
});

describe("what the page sends", () => {
  test("the town's list asked by its number, a take with the site and the price shown, a giving up by the site in the path", async () => {
    const sent: { path: string; method: string; body: unknown }[] = [];
    const leaf = outpostsOn(async (path, init) => {
      sent.push({
        path,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      });
      return { status: 500, body: null };
    });
    await leaf.choices(4);
    await leaf.take(91, 50_000);
    await leaf.giveUp(91);
    expect(sent).toEqual([
      { path: "/v1/game/country/towns/4/outposts", method: "GET", body: null },
      { path: "/v1/game/country/outposts", method: "POST", body: { site: 91, price: 50_000 } },
      { path: "/v1/game/country/outposts/91", method: "DELETE", body: null },
    ]);
  });
});
