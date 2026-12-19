import { expect, test } from "bun:test";

import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { firstRegion, joinCountry } from "@sequoia-leaf/world/regions";

import { TILE } from "../art/belts.ts";
import { cartLook } from "../art/cart.ts";
import { cartsShown, heardAll, passingCarts, pointOn, wayOf } from "../country/carts.ts";
import { S } from "../state.ts";
import { CityPaint, type Surface } from "./street.ts";

test("the walker stays in sight as a loaded cart passes in front and behind", () => {
  const restore = standInCanvases(new FakeCard());
  const before = Object.getOwnPropertyDescriptor(globalThis, "HTMLImageElement");
  Object.defineProperty(globalThis, "HTMLImageElement", { value: class extends EventTarget {}, configurable: true });
  try {
    const streets = new Streets([], { site: () => 0, ground: () => 0, stands: [] });
    const walk = new Walk(streets);
    const paint = new CityPaint(streets);
    const { x, y } = walk.body;
    const art = cartLook().frames[2]?.[0]?.[1];
    if (!art) throw Error("No side view for the cart");
    const wagon = art;
    const me = new Set(paint.face("traveller").frames.flat());
    function passing(dx: number, dy: number) {
      const seen: (number | string)[] = [];
      const p: Surface = {
        rect: () => {},
        stretch: (c, _x, _y, _w, _h, opacity = 1) => {
          if (me.has(c)) seen.push("me");
          if (c === wagon.c) seen.push(opacity);
        },
      };
      paint.draw(p, { left: x - 100, top: y - 100, w: 200, h: 200, k: 1 }, 0, walk, null, [
        { x: x + dx, y: y + dy, art: wagon, marker: undefined },
      ]);
      return seen;
    }
    expect(passing(0, -4)).toEqual([1, "me"]);
    expect(passing(0, 0)).toEqual([1, "me"]);
    const near = passing(0, 4);
    expect(near[0]).toBe("me");
    expect(near[1]).toBeGreaterThan(0);
    expect(near[1]).toBeLessThan(0.5);
    expect(passing(65, 4)).toEqual(["me", 1]);
    expect(passing(0, 38)).toEqual(["me", 1]);
  } finally {
    if (before) Object.defineProperty(globalThis, "HTMLImageElement", before);
    else Reflect.deleteProperty(globalThis, "HTMLImageElement");
    restore();
  }
});

test("the cart on the map is on the road underfoot, including the first load from a new route", async () => {
  const text = await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text();
  const world = joinCountry([firstRegion(text)]);
  const site = world.sites[0];
  if (!site) throw Error("No road to test");
  const route = { site: site.id, town: 0, to: null, carts: 1, since: 200, length: 359 };
  const way = wayOf(world, route);
  if (!way) throw Error("Missing road to the capital");
  const at = pointOn(way, 0);
  const x = at.x * TILE,
    y = at.y * TILE;
  const normal = { ...S.view };
  const restore = standInCanvases(new FakeCard());
  try {
    heardAll(world, { carts: [] });
    const near = { left: x - 100, top: y - 100, w: 200, h: 200, k: 1 };
    const far = { left: x - 5000, top: y - 5000, w: 200, h: 200, k: 0.02 };
    Object.assign(S.view, { z: 2, dpr: 2 });
    const traffic = passingCarts(near, route.since, [route], [site.id]);
    expect(traffic).toHaveLength(1);
    expect(traffic[0]).toMatchObject({ x, y });
    expect(traffic[0]?.marker).toBeUndefined();
    expect(cartsShown().drawn).toBe(1);
    heardAll(world, { carts: [route] });
    expect(passingCarts({ ...near, top: y + 85 }, route.since, [], [])).toHaveLength(0);
    expect(cartsShown().drawn).toBe(0);
    S.view.z = far.k;
    const marks = passingCarts(far, route.since, [], []);
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ x, y });
    expect((marks[0]?.marker ?? 0) * far.k).toBe(S.view.dpr);
    expect(passingCarts(far, route.since, [], [site.id])).toHaveLength(0);
    heardAll(world, { carts: [route, { ...route, town: 1 }] });
    expect(passingCarts(far, route.since, [], [])).toHaveLength(1);
    S.view.z = 2;
    expect(passingCarts(near, route.since, [], [])).toHaveLength(2);
  } finally {
    heardAll(world, { carts: [] });
    Object.assign(S.view, normal);
    restore();
  }
});
