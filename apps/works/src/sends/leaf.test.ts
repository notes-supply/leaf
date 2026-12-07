/**
 * The page's reading of each answer Leaf's route calls give (`docs/COUNTRY.md` 10), shaped as Leaf's
 * schemas send them (`apps/api/src/api/country.ts`: `RouteSends`, `RouteJoined`, `CartBought`; the
 * refusals `RouteRefused`): where a loading dock may send, "coming", the country shut, a route joined,
 * a cart bought, a refusal in Leaf's own words, anything else `failed`; and what the page sends.
 */
import { describe, expect, test } from "bun:test";

import type { Answer } from "@sequoia-leaf/kit/net.ts";

import { readBuying, readJoining, readSends, routesOn } from "./leaf.ts";

const SHUT: Answer = { status: 404, body: { code: "country_shut", message: "The country is not open yet" } };
const COMING: Answer = { status: 202, body: { code: "coming", message: "Ask again in 2 seconds.", seconds: 2 } };
const HOME = { site: null, town: 0, drop: { x: 12, y: 30 }, length: 412, round: 51.6, refused: null };
const BARE = {
  site: 91,
  town: 2,
  drop: null,
  length: null,
  round: null,
  refused: { code: "not_joined", message: "Build a cart dock there first" },
};

describe("where a loading dock may send", () => {
  test("each other yard at its cart dock with the road's length and a cart's time there and back, or Leaf's words why not", () => {
    expect(readSends({ status: 200, body: { carries: 200, refused: null, yards: [HOME, BARE] } })).toEqual({
      is: "sends",
      carries: 200,
      refused: null,
      yards: [HOME, BARE],
    });
    const refused = { code: "not_joined", message: "That dock has a route already" };
    expect(readSends({ status: 200, body: { carries: 200, refused, yards: [] } })).toMatchObject({ refused });
  });

  test("Leaf working a length out, the country shut, a refusal, and anything else", () => {
    expect(readSends(COMING)).toEqual({ is: "coming", seconds: 2 });
    expect(readSends(SHUT)).toEqual({ is: "shut" });
    expect(readSends({ status: 409, body: { code: "no_such_yard", message: "You have no yard there" } })).toEqual({
      is: "refused",
      code: "no_such_yard",
      message: "You have no yard there",
    });
    for (const yards of [[{ ...HOME, site: "home" }], [{ ...HOME, drop: { x: 1 } }], [{ ...HOME, refused: "no" }]])
      expect(readSends({ status: 200, body: { carries: 200, refused: null, yards } })).toEqual({ is: "failed" });
    expect(readSends({ status: 500, body: null })).toEqual({ is: "failed" });
  });
});

describe("a route joined, and a cart bought", () => {
  test("joined: its name (what a cart is bought by after), where it loads, its length and the yard's revision; refused in Leaf's words", () => {
    expect(
      readJoining({ status: 200, body: { route: 3, dock: { site: null, tile: 412 }, length: 412, rev: 9 } }),
    ).toEqual({
      is: "joined",
      route: 3,
      dock: { site: null, tile: 412 },
      length: 412,
      rev: 9,
    });
    expect(readJoining(COMING)).toEqual({ is: "coming", seconds: 2 });
    expect(
      readJoining({ status: 409, body: { code: "no_way", message: "No lane or road joins those two yards" } }),
    ).toEqual({ is: "refused", code: "no_way", message: "No lane or road joins those two yards" });
    expect(readJoining({ status: 200, body: { route: 0, length: 412, rev: 9 } })).toEqual({ is: "failed" });
    expect(readJoining({ status: 200, body: { dock: { site: null, tile: 412 }, length: 412, rev: 9 } })).toEqual({
      is: "failed",
    });
  });

  test("bought: the route's carts now; a moved price refused in Leaf's words; shut", () => {
    expect(readBuying({ status: 200, body: { carts: 3, rev: 10 } })).toEqual({ is: "bought", carts: 3, rev: 10 });
    expect(readBuying({ status: 409, body: { code: "not_bought", message: "The price is now 2,100 Coins" } })).toEqual({
      is: "refused",
      code: "not_bought",
      message: "The price is now 2,100 Coins",
    });
    expect(readBuying(SHUT)).toEqual({ is: "shut" });
    expect(readBuying({ status: 200, body: {} })).toEqual({ is: "failed" });
  });
});

describe("what the page sends", () => {
  test("the dock by its yard and tile, a route by its two docks, a cart by its route with the price shown", async () => {
    const sent: { path: string; method: string; body: unknown }[] = [];
    const calls = routesOn(async (path, init) => {
      sent.push({
        path,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      });
      return { status: 500, body: null };
    });
    await calls.sends(null, { x: 4, y: 7 });
    await calls.sends(91, { x: 4, y: 7 });
    await calls.join({ from: 91, load: { x: 4, y: 7 }, to: null, drop: { x: 12, y: 30 } });
    await calls.buyCart(3, 2_000);
    expect(sent).toEqual([
      { path: "/v1/game/country/routes/sends?from=home&x=4&y=7", method: "GET", body: null },
      { path: "/v1/game/country/routes/sends?from=91&x=4&y=7", method: "GET", body: null },
      {
        path: "/v1/game/country/routes",
        method: "POST",
        body: { from: 91, load: { x: 4, y: 7 }, to: null, drop: { x: 12, y: 30 } },
      },
      { path: "/v1/game/country/routes/carts", method: "POST", body: { route: 3, price: 2_000 } },
    ]);
  });
});
