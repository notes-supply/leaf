/**
 * The page's reading of each answer Leaf's home routes give (the README's "The country's homes"),
 * on a stand-in for the network: the sites, "coming", the country shut, a home taken, every refusal,
 * the claims, and anything else as `failed`; and what the page sends.
 */
import { describe, expect, test } from "bun:test";

import type { Answer } from "@sequoia-leaf/kit/net.ts";

import { type Choice, homesOn, type Move, readChoices, readClaims, readTaking, refusalWords } from "./routes.ts";

const SHUT: Answer = { status: 404, body: { code: "country_shut", message: "The country is not open yet" } };
const COMING: Answer = { status: 202, body: { code: "coming", message: "Ask again in 3 seconds.", seconds: 3 } };

describe("the sites a player may take", () => {
  test("a list: each site free or not and holding the yard or not", () => {
    const sites: Choice[] = [
      { site: 11, kind: "home", free: true, holds: true, yours: false },
      { site: 12, kind: "home", free: false, holds: true, yours: false },
      { site: 13, kind: "second", free: true, holds: false, yours: false },
    ];
    expect(readChoices({ status: 200, body: { town: 0, home: null, yard: true, sites, move: null } })).toEqual({
      is: "chosen",
      home: null,
      yard: true,
      sites,
      move: null,
    });
  });

  test("whether the player has a yard at all: one with none is offered a site to start one on", () => {
    expect(readChoices({ status: 200, body: { town: 0, home: null, yard: false, sites: [], move: null } })).toEqual({
      is: "chosen",
      home: null,
      yard: false,
      sites: [],
      move: null,
    });
  });

  test("a player with a home is told it, the sites as for anybody with theirs marked", () => {
    const sites: Choice[] = [
      { site: 77, kind: "home", free: false, holds: true, yours: true },
      { site: 78, kind: "home", free: true, holds: true, yours: false },
    ];
    const move = { allowed: true, code: null, message: null, from: null };
    expect(readChoices({ status: 200, body: { town: 0, home: 77, yard: true, sites, move } })).toEqual({
      is: "chosen",
      home: 77,
      yard: true,
      sites,
      move,
    });
  });

  test("whether the home may move now, and if not why and from when", () => {
    const lately: Move = {
      allowed: false,
      code: "moved_lately",
      message: "You moved less than a day ago",
      from: "2026-12-07T10:00:00.000Z",
    };
    const bought: Move = { allowed: false, code: "bought_land", message: "Your yard holds Iron Knoll", from: null };
    for (const move of [lately, bought])
      expect(readChoices({ status: 200, body: { town: 0, home: 77, yard: true, sites: [], move } })).toEqual({
        is: "chosen",
        home: 77,
        yard: true,
        sites: [],
        move,
      });
  });

  test("being worked out: coming, with when to ask again", () => {
    expect(readChoices(COMING)).toEqual({ is: "coming", seconds: 3 });
    expect(readChoices({ status: 202, body: { code: "coming" } })).toEqual({ is: "coming", seconds: 5 });
  });

  test("the country shut", () => {
    expect(readChoices(SHUT)).toEqual({ is: "shut" });
  });

  test.each([
    ["no answer", { status: 0, body: null }],
    ["a site that is not one", { status: 200, body: { town: 0, home: null, sites: [{ site: "x" }] } }],
    ["a home that is not a number", { status: 200, body: { town: 0, home: "x", yard: true, sites: [] } }],
    ["no word on a yard", { status: 200, body: { town: 0, home: null, sites: [] } }],
    ["another 404", { status: 404, body: { code: "no_such_town" } }],
    ["the yard unreadable", { status: 409, body: { code: "state_unreadable" } }],
  ] as const)("%s: failed", (_why, answer) => {
    expect(readChoices(answer)).toEqual({ is: "failed" });
  });
});

describe("taking a site", () => {
  test("taken: the site, its town, the land record and the yard's rev", () => {
    const body = { site: 11, town: 0, land: "ab12", rev: 4 };
    expect(readTaking({ status: 200, body })).toEqual({ is: "taken", ...body });
  });

  test("its land being made: coming", () => {
    expect(readTaking(COMING)).toEqual({ is: "coming", seconds: 3 });
  });

  test.each([
    [409, "site_taken"],
    [409, "town_not_open"],
    [409, "does_not_hold"],
    [409, "has_home"],
    [409, "not_offered"],
    [409, "bought_land"],
    [409, "moved_lately"],
    [404, "no_such_site"],
    [400, "invalid_site"],
  ] as const)("%d %s: refused, with Leaf's message", (status, code) => {
    expect(readTaking({ status, body: { code, message: "Why" } })).toEqual({ is: "refused", code, message: "Why" });
  });

  test("shut, a code the page does not know, or no answer", () => {
    expect(readTaking(SHUT)).toEqual({ is: "shut" });
    expect(readTaking({ status: 409, body: { code: "something_new" } })).toEqual({ is: "failed" });
    expect(readTaking({ status: 0, body: null })).toEqual({ is: "failed" });
    expect(readTaking({ status: 200, body: { site: 11 } })).toEqual({ is: "failed" });
  });

  test("each refusal in a player's words; the plot Leaf names is said", () => {
    expect(refusalWords("site_taken", "")).toBe("Somebody took this site a moment ago. Choose another.");
    expect(refusalWords("does_not_hold", "Clay Bank does not fit on that site")).toBe(
      "Clay Bank does not fit on this site.",
    );
    expect(refusalWords("bought_land", "Your yard holds Iron Knoll, which is its site's own land")).toBe(
      "Your yard has one of this site's own plots, so it stays here.",
    );
    expect(refusalWords("has_home", "")).toBe("You have a home already.");
  });
});

describe("the claims of a town", () => {
  test("each site and its owner's name, null while Leaf knows none", () => {
    const body = {
      town: 0,
      claims: [
        { site: 1, kind: "home", name: "Quillon" },
        { site: 2, kind: "home", name: null },
      ],
    };
    expect(readClaims({ status: 200, body })).toEqual([
      { site: 1, name: "Quillon" },
      { site: 2, name: null },
    ]);
  });

  test("shut, or anything else: none", () => {
    expect(readClaims(SHUT)).toBeNull();
    expect(readClaims({ status: 200, body: { claims: [{ name: "x" }] } })).toBeNull();
  });
});

test("the page asks the routes by their paths, and takes a site with its id as JSON", async () => {
  const asked: { path: string; method: string; body: unknown }[] = [];
  const homes = homesOn(async (path, init) => {
    asked.push({ path, method: init?.method ?? "GET", body: init?.body ?? null });
    return { status: 0, body: null };
  });
  await homes.choices(0);
  await homes.take(2134998416);
  await homes.claims(0);
  expect(asked).toEqual([
    { path: "/v1/game/country/towns/0/homes", method: "GET", body: null },
    { path: "/v1/game/country/homes", method: "POST", body: '{"site":2134998416}' },
    { path: "/v1/game/country/towns/0/claims", method: "GET", body: null },
  ]);
});
