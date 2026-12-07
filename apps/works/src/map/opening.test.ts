/**
 * The far maps as a page opens (`map/country.ts`, `ahead`): the region's and the town's are asked for
 * once what a player needs first has come (the near view's land and its ground), never before it, so
 * they never share the line with it; the country's own (`map-country`, the large one) once the page has
 * gone quiet after that, or at the first far view where the browser says to save data.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { testCountry } from "../../test/country.ts";
import { CountryRegion, type PartsNet } from "../country.ts";
import type { Homes } from "../home/routes.ts";
import { CountryFar, dataSaving } from "./country.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
  // The page's words' pixels are read from the window's and the page's style (`wordPixels`, `unit`): its default.
  Object.defineProperty(globalThis, "window", { value: { devicePixelRatio: 1 }, configurable: true });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ getPropertyValue: () => "" }),
    configurable: true,
  });
});
afterAll(() => {
  away.take();
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "getComputedStyle");
});

const homes: Homes = {
  choices: async () => ({ is: "shut" }),
  take: async () => ({ is: "failed" }),
  claims: async () => [],
};

/** Leaf as the page asks it, answering none of anything: which parts were asked for, by their last name. */
function leaf(): { net: PartsNet; maps: () => string[] } {
  const asked: string[] = [];
  return {
    net: {
      get: async (path) => {
        asked.push(path.split("/").at(-1) ?? path);
        return new Response(null, { status: 404 });
      },
      after: (_ms, fn) => fn(),
    },
    maps: () => asked.filter((p) => p.startsWith("map-")).toSorted(),
  };
}

const g = (): Painter => {
  const p = Painter.open(makeCanvas(1280, 720).c, scope());
  if (p === null) throw new Error("no painter");
  return p;
};
/** A far frame, the view gone far out. */
function farFrame(far: CountryFar, p: Painter, t: number): void {
  p.begin(null);
  far.frame(p, { s: 1 / 16, c: { x: 2000, y: 2000 }, w: 1280, h: 720 }, t);
  p.end();
}

test("the far maps wait for the near view's land and ground; then the region's and the town's; the country's once the page has been quiet a few seconds", async () => {
  const { net, maps } = leaf();
  const far = new CountryFar(new CountryRegion(net, testCountry()), null, net, homes);
  // The page's first frames, the near land still coming: nothing of the far maps asked for.
  for (let t = 0; t < 500; t += 16) far.ahead(performance.now() + 2, false, t);
  await Bun.sleep(5);
  expect(maps()).toEqual([]);
  // What a player needs first has come: the two asked for at once, the large one not yet.
  for (let t = 500; t < 2_000; t += 16) far.ahead(performance.now() + 2, true, t);
  await Bun.sleep(5);
  expect(maps()).toEqual(["map-region", "map-town"]);
  // Something of the near view outstanding again (you walked on): the quiet begins again.
  far.ahead(performance.now() + 2, false, 2_000);
  for (let t = 2_016; t < 4_500; t += 16) far.ahead(performance.now() + 2, true, t);
  await Bun.sleep(5);
  expect(maps()).toEqual(["map-region", "map-town"]);
  // Three seconds of quiet: the country's own asked for, once.
  for (let t = 4_500; t < 6_000; t += 16) far.ahead(performance.now() + 2, true, t);
  await Bun.sleep(5);
  expect(maps()).toEqual(["map-country", "map-region", "map-town"]);
});

test("a view gone far out before the near view is in is not held back: all three far maps asked for at its first frame", async () => {
  const { net, maps } = leaf();
  const far = new CountryFar(new CountryRegion(net, testCountry()), null, net, homes);
  // The near land still coming, and the player already zoomed out.
  for (let t = 0; t < 200; t += 16) far.ahead(performance.now() + 2, false, t);
  farFrame(far, g(), 200);
  await Bun.sleep(5);
  expect(maps()).toEqual(["map-country", "map-region", "map-town"]);
});

test("where the browser says to save data, the country's own far map waits for the first far view", async () => {
  const { net, maps } = leaf();
  const far = new CountryFar(new CountryRegion(net, testCountry()), null, net, homes);
  const was = dataSaving.now;
  dataSaving.now = () => true;
  try {
    for (let t = 0; t < 10_000; t += 16) far.ahead(performance.now() + 2, true, t);
    await Bun.sleep(5);
    expect(maps()).toEqual(["map-region", "map-town"]);
    farFrame(far, g(), 10_000);
    await Bun.sleep(5);
    expect(maps()).toEqual(["map-country", "map-region", "map-town"]);
  } finally {
    dataSaving.now = was;
  }
});
