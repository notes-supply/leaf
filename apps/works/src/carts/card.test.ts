/**
 * What a cart's card says (`card.ts`): whose cart, between which two towns, which of its carts and
 * how it goes. The towns are the route's own (`towns`, as its mark sends them), named from the plan's
 * base: a cart is read near the site it leaves from, where the far site's own part is not held.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { legsOf, townNames } from "@sequoia-leaf/country";
import { emptyYard, LAND, routeOf } from "@sequoia-leaf/factory";

import { routeCountry } from "../../test/route-country.ts";
import { S } from "../state.ts";
import { cartRef, cartWords } from "./card.ts";
import { Carts } from "./carts.ts";
import { type KnownRoute, knownRoutes } from "./heard.ts";
import { forgetWays } from "./kept.ts";
import { ownNow } from "./step.ts";

afterEach(forgetWays);

const RC = routeCountry();
/** The far town's route as Leaf marks it, worked out on a plan holding every part (the same country again). */
const FAR = (() => {
  const whole = routeCountry();
  whole.addFar();
  return legsOf(whole.region.layout, RC.home, RC.far);
})();

describe("a cart's card", () => {
  test("names the route's two towns from its mark, though the far town's part is not held", () => {
    if (FAR === null) throw new Error("no legs");
    const route: KnownRoute = {
      owner: "Quillon",
      player: "q",
      dock: { site: null, tile: 1 },
      route: 1,
      from: RC.home,
      to: RC.far,
      length: FAR.legs[0] + FAR.legs[1] + FAR.legs[2],
      carts: 60,
      since: 1_000_000,
      legs: FAR.legs,
      towns: FAR.towns,
    };
    const carts = new Carts(RC.region);
    carts.step(1 / 60, [route], { x: 0, y: 0, w: 65_536 * 16, h: 65_536 * 16 }, { x: 0, y: 0 }, 1_700_000);
    const k = carts.shown[0];
    if (k === undefined) throw new Error("no cart placed");
    const names = townNames(RC.region.layout.towns);
    const words = cartWords(cartRef(k).slice("cart:".length), carts.shown, RC.region);
    expect(words?.name).toBe("Quillon's cart");
    expect(words?.tag).toBe(`${names.get(FAR.towns[0])} to ${names.get(FAR.towns[1])}`);
    expect(words?.glance).toBe(`Cart ${k.c + 1} of 60, ${k.loaded ? "going out loaded" : "coming back empty"}.`);
  });

  test("says nothing of a cart no longer placed", () => {
    expect(cartWords("9999", [], RC.region)).toBeNull();
  });

  test("opens for a route whose start is not a whole millisecond (a clock half a millisecond off), and finds its cart by the route and its number", () => {
    if (FAR === null) throw new Error("no legs");
    const route: KnownRoute = {
      owner: "Quillon",
      player: "q",
      dock: { site: null, tile: 4 },
      route: 4,
      from: RC.home,
      to: RC.far,
      length: FAR.legs[0] + FAR.legs[1] + FAR.legs[2],
      carts: 60,
      since: 940_000.5,
      legs: FAR.legs,
      towns: FAR.towns,
    };
    const carts = new Carts(RC.region);
    carts.step(1 / 60, [route], { x: 0, y: 0, w: 65_536 * 16, h: 65_536 * 16 }, { x: 0, y: 0 }, 1_700_000);
    const k = carts.shown.find((s) => s.c === 5) ?? carts.shown[0];
    if (k === undefined) throw new Error("no cart placed");
    const words = cartWords(cartRef(k).slice("cart:".length), carts.shown, RC.region);
    expect(words?.glance).toBe(`Cart ${k.c + 1} of 60, ${k.loaded ? "going out loaded" : "coming back empty"}.`);
    // The list read again (another object for the same route): the same cart, found by the route's identity.
    const again = { ...route };
    carts.step(1 / 60, [again], { x: 0, y: 0, w: 65_536 * 16, h: 65_536 * 16 }, { x: 0, y: 0 }, 1_700_000);
    expect(cartWords(cartRef(k).slice("cart:".length), carts.shown, RC.region)?.name).toBe("Quillon's cart");
  });

  test("pressing your own cart names you: your routes from your state carry your name", () => {
    const said = legsOf(RC.region.layout, RC.home, RC.away);
    if (said === null) throw new Error("no legs");
    // Your home on the capital's site, its clock at tick 1,000 on Leaf's 1,000,000, a route of 30 carts to the other town's site.
    const home = Object.assign(emptyYard(LAND), { tick: 1_000, at: 1_000_000 });
    const length = said.legs[0] + said.legs[1] + said.legs[2];
    home.routes.push({
      ...routeOf({ id: 0, from: null, load: 1, to: RC.away, drop: 0, length, since: 400 }),
      carts: 30,
    });
    const was = S.home;
    S.home = home;
    try {
      const routes = knownRoutes([], ownNow({ player: "q", name: "Quillon" }, RC.home));
      const carts = new Carts(RC.region);
      for (let f = 0; f < 2; f++)
        carts.step(1 / 60, routes, { x: 0, y: 0, w: 65_536 * 16, h: 65_536 * 16 }, { x: 0, y: 0 }, 1_700_000);
      const k = carts.shown[0];
      if (k === undefined) throw new Error("no cart placed");
      expect(cartWords(cartRef(k).slice("cart:".length), carts.shown, RC.region)?.name).toBe("Quillon's cart");
    } finally {
      S.home = was;
    }
  });
});
