/**
 * The yard's Land list in its sheet (`land-list.ts`, `views.ts`): each plot for sale, its price, and
 * Show me, which shows the plot's sign the one way a sheet shows a place. On a phone the sheet gives
 * way first, as the map's own choice does, so the camera does not move under it; there the card is
 * held back, and the sign is marked for a tap.
 */
import { afterEach, expect, test } from "bun:test";

import { create, DEPOT, GATHERING, item, kind, MILL, type Place, plotOn } from "@sequoia-leaf/factory";
import { namedIn } from "@sequoia-leaf/kit/face.ts";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { S } from "../state.ts";
import { landForSale } from "./land-list.ts";
// The panels first, as the page has them: the sheet's views are one of them.
import { closePanel } from "./panels.ts";
import { printOf } from "./prints.ts";
import { itemRef, machineRef, plotRef } from "./refs.ts";
import { hasViews, landSheet, viewHooks } from "./views.ts";

const page = { done: () => {} };
afterEach(() => {
  closePanel();
  page.done();
  Reflect.deleteProperty(globalThis, "window");
  S.brought = null;
  viewHooks.look = () => {};
});

/** A page as wide as `phone` says: the sheet's own panel on it, and the screen's breakpoint answered. */
function aScreen(phone: boolean): Part {
  page.done = aPage().done;
  const panel = new Part("section");
  Object.assign(document, { getElementById: (id: string) => (id === "panel" ? panel : null) });
  const media = { matchMedia: () => ({ matches: phone }), innerWidth: phone ? 412 : 1440, innerHeight: 900 };
  Object.defineProperty(globalThis, "window", { value: media, configurable: true });
  return panel;
}

/** The Land list drawn in the sheet, and its first plot's Show me pressed: where the camera was sent. */
function showFirst(): Place[] {
  S.world = create({ seed: 4, tier: 4 });
  S.panel = "depot";
  const looked: Place[] = [];
  viewHooks.look = (x, y) => void looked.push({ x, y });
  const host = document.createElement("div");
  landSheet(host)();
  const row = host.querySelector(".land");
  const show = row?.lastElementChild;
  if (!show) throw new Error("no Show me");
  show.dispatchEvent(new Event("click"));
  return looked;
}

test("Show me on a phone puts the sheet away first, then brings the plot's sign into view, its card held back for a tap", () => {
  const panel = aScreen(true);
  const looked = showFirst();
  const first = landForSale(S.world)[0];
  if (first === undefined) throw new Error("no land for sale");
  const [x, y] = [first.tile % S.world.land.w, Math.floor(first.tile / S.world.land.w)];
  expect([S.panel, panel.hidden]).toEqual([null, true]);
  expect(looked).toEqual([{ x: x * 16 + 8, y: y * 16 + 8 }]);
  expect(S.brought).toMatchObject({ tile: first.tile, card: false });
});

test("Show me beside a wide screen keeps the sheet open beside the yard", () => {
  aScreen(false);
  expect(showFirst()).toHaveLength(1);
  expect(S.panel).toBe("depot");
});

test("the first grant opens the yard sheet before the member buys any land", () => {
  S.world = create({ seed: 4, tier: 0 });
  expect(hasViews()).toBe(false);
  S.world = create({ seed: 4, tier: 1 });
  expect(S.world.plots).toHaveLength(1);
  expect(hasViews()).toBe(true);
  expect(landForSale(S.world).length).toBeGreaterThan(0);
});

test("a plot links its deposits to machines the yard can use now, once per destination", () => {
  const links = (id: string) => {
    const p = printOf(plotRef(plotOn(S.world.land, id)));
    if (p?.card !== "plot" || !p.purpose) throw Error("No use for this plot");
    const { what, mentions } = p.purpose;
    return namedIn(what, mentions).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]));
  };
  S.world = create({ seed: 3, tier: 5 });
  const source = machineRef(GATHERING);
  expect(links("stream")).toEqual([source, itemRef(item("sand")), machineRef(MILL)]);
  const salvage = itemRef(item("salvage"));
  const tar = itemRef(item("tar"));
  expect(links("workings")).toEqual([source, salvage, tar, machineRef(DEPOT)]);
  S.world = create({ seed: 3, tier: 8 });
  expect(links("workings")).toEqual([source, salvage, machineRef(kind("breaker")), tar, machineRef(kind("still"))]);
  for (const plot of S.world.land.plots) {
    const p = printOf(plotRef(plot.plot));
    if (p?.card !== "plot") throw Error("No card for " + plot.id);
    if (!p.ground.length) {
      expect(p.purpose).toBeNull();
      continue;
    }
    const refs = links(plot.id);
    expect(refs[0]).toBe(source);
    expect(new Set(refs).size).toBe(refs.length);
    for (const [k] of p.ground) expect(refs).toContain(itemRef(k));
  }
});

test("find land by a deposit or by name, then read the same tile counts from either card", () => {
  aScreen(true);
  const y = (S.world = create({ seed: 4, tier: 5 }));
  for (const p of y.land.plots) if (p.ring === 1) y.plots.push(p.plot);
  const host = document.createElement("div");
  landSheet(host)();
  const all = landForSale(y);
  const select = host.querySelector("select");
  if (!select) throw new Error("No plot chooser");
  const choose = (value: string) => {
    select.value = value;
    select.dispatchEvent(new Event("change"));
    return [...host.querySelectorAll<HTMLElement>(".land")].map(
      (r) => r.querySelector<HTMLElement>(".k-link")?.dataset.ref,
    );
  };
  const clay = item("clay");
  const deposits = all.filter((r) => r.ground.some(([k]) => k === clay));
  expect(deposits.length).toBeGreaterThan(0);
  expect(deposits.length).toBeLessThan(all.length);
  expect(choose(itemRef(clay))).toEqual(deposits.map((r) => plotRef(r.plot)));
  const good = printOf(itemRef(clay));
  for (const sale of deposits) {
    expect(choose(plotRef(sale.plot))).toEqual([plotRef(sale.plot)]);
    const n = y.land.deposit.reduce((count, k, i) => count + Number(k === clay && y.land.plot[i] === sale.plot), 0);
    expect(n).toBeGreaterThan(0);
    const plot = printOf(plotRef(sale.plot));
    expect(plot?.card === "plot" && plot.ground).toContainEqual([clay, n]);
    expect(good?.card === "item" && good.found).toContainEqual([sale.plot, n, false]);
  }
  expect(choose("")).toHaveLength(all.length);
});
