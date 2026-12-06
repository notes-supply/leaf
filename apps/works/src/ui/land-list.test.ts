/**
 * The yard's Land list in its sheet (`land-list.ts`, `views.ts`): each plot for sale, its price, and
 * Show me, which shows the plot's sign the one way a sheet shows a place. On a phone the sheet gives
 * way first, as the map's own choice does, so the camera does not move under it; there the card is
 * held back, and the sign is marked for a tap.
 */
import { afterEach, expect, test } from "bun:test";

import { create, type Place } from "@sequoia-leaf/factory";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { S } from "../state.ts";
import { landForSale } from "./land-list.ts";
// The panels first, as the page has them: the sheet's views are one of them.
import { closePanel } from "./panels.ts";
import { landSheet, viewHooks } from "./views.ts";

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
