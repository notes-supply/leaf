/**
 * How long a place's card on the map lasts (the owner's call, 12-07, `ui/place-card.ts`): it is the
 * map's, not the walk's. Nothing you do moving lets it go, a drive under way included. It goes on a
 * press elsewhere, as the rung changes, on Escape, and as its own way there is taken: the drive setting
 * off. Its place stays marked through that drive for exactly as long as the bar says how far is left of
 * it. It says again what is true as the claims change, follows its place as the map moves, and goes once
 * the place has left the screen.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";

import { create, type Solid } from "@sequoia-leaf/factory";
import { close, shown as cardUp } from "@sequoia-leaf/kit/card.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { testCountry } from "../test/country.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it; each test has the kit's stand-in page.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
// The page's you out in the country, as the card reads it: the test's own.
const outModule = await import("./figure/out.ts");
const page = { out: null as InstanceType<typeof outModule.Out> | null };
void mock.module("./figure/out.ts", () => ({ ...outModule, out: () => page.out }));
const { Out } = outModule;
const { tilesLeftSaid } = await import("./ui/abroad.ts");
const { followPlace, keepClearOf, placeCard, placeShown, showPlace, stepPlace } = await import("./ui/place-card.ts");
const { markedPlaces } = await import("./map/pressed.ts");
const { tellRung } = await import("./ui/rungs.ts");
const { CountryRegion } = await import("./country.ts");
const { CountryFar, countryFar } = await import("./map/country.ts");
const { stepMapCard } = await import("./map-press.ts");

const OPEN: Solid = { version: () => 0, at: () => null };
const WINDOW = { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, matchMedia: () => ({ matches: false }) };
const shown = { page: null as ReturnType<typeof aPage> | null };
/** The graphics card's stand-in canvases (`standin-gl.ts`), made by the stand-in page as it makes a canvas. */
const canvases = { make: null as ((tag: string) => unknown) | null };
beforeAll(() => {
  const away = standInCanvases(new FakeCard());
  canvases.make = document.createElement.bind(document);
  away();
});
beforeEach(() => {
  shown.page = aPage();
  const [made, part] = [canvases.make, document.createElement.bind(document)];
  Object.assign(document, {
    createElement: (tag: string) => (tag === "canvas" && made !== null ? made(tag) : part(tag)),
  });
  Object.defineProperty(globalThis, "window", { value: WINDOW, configurable: true });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ getPropertyValue: () => "", visibility: "visible" }),
    configurable: true,
  });
});
afterEach(() => {
  close();
  shown.page?.done();
  page.out = null;
  countryFar.now = null;
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "getComputedStyle");
});

/** You out of a yard's gate in the test country, on foot. */
function outThere(): InstanceType<typeof Out> {
  const y = create({ seed: 4, tier: 4 });
  const door = { x: y.land.depot[0] * 16 + 8, y: (y.land.depot[1] + 2) * 16 + 3 };
  const me = new Out(testCountry(), OPEN, () => y, door);
  me.put(me.solids.outside());
  page.out = me;
  return me;
}

/** Frames at 60 a second, the card's step in each, until `done` or `most` seconds; gives what each frame was. */
function run(me: InstanceType<typeof Out>, done: () => boolean, most = 20, each: () => void = () => {}): void {
  for (let k = 0; k < most * 60 && !done(); k++) {
    me.step(1 / 60);
    stepPlace(placeShown());
    each();
  }
}

/** The words of an element and of everything it holds. */
const words = (at: Part): string => at.textContent + at.kids.map(words).join(" ");
/** The card on the page, in words. */
const cardWords = (): string =>
  (shown.page?.body.kids ?? [])
    .filter((p) => p.className.split(" ").includes("k-info"))
    .map(words)
    .join(" ");

const BOX = { x: 600, y: 300, w: 40, h: 30 };
const capital = { is: "town", town: 0 } as const;

describe("a place's card on the map", () => {
  test("rides through a drive you are on: moving never lets it go", () => {
    const me = outThere();
    me.call();
    run(me, () => me.abroad.phase === "riding");
    expect(showPlace(me.region, capital, BOX, () => [])).toBe(true);
    // Driven somewhere 30 tiles off: the trap moves under the card.
    me.abroad.tap({ x: me.abroad.place.x + 480, y: me.abroad.place.y });
    const moved = { by: 0 };
    run(
      me,
      () => false,
      3,
      () => void (moved.by += me.abroad.trap?.speed ?? 0),
    );
    expect(moved.by).toBeGreaterThan(0);
    expect([cardUp()?.ref, markedPlaces()]).toEqual(["place:town-0", [capital]]);
  });

  test("goes as its own way there is taken; the place stays marked exactly while the bar says how far is left of that drive", () => {
    const me = outThere();
    me.call();
    run(me, () => me.abroad.phase === "riding");
    showPlace(me.region, capital, BOX, () => []);
    const go = placeCard(me.region.layout, capital, me).actions?.[0];
    if (go === undefined) throw new Error("no way there");
    expect(go.label?.startsWith("Drive there: ")).toBe(true);
    go.on(document.createElement("button"));
    expect([cardUp(), placeShown()]).toEqual([null, null]);
    const seen = { said: 0, apart: 0 };
    const marks = (): boolean => markedPlaces().some((p) => p.is === "town" && p.town === 0);
    run(
      me,
      () => false,
      4,
      () => {
        const said = tilesLeftSaid(me) !== null;
        if (said) seen.said++;
        if (said !== marks()) seen.apart++;
      },
    );
    // Another place's card while you drive: both marked, the drive's for as long as before.
    const town = { is: "town", town: 1 } as const;
    showPlace(me.region, town, BOX, () => []);
    run(
      me,
      () => false,
      2,
      () => {
        const said = tilesLeftSaid(me) !== null;
        if (said) seen.said++;
        if (said !== marks() || !markedPlaces().includes(town)) seen.apart++;
      },
    );
    expect(seen.said).toBeGreaterThan(0);
    expect(seen.apart).toBe(0);
    // Got down: the drive over, its mark with it.
    close();
    me.call();
    run(me, () => me.abroad.phase === "foot");
    expect([tilesLeftSaid(me), markedPlaces()]).toEqual([null, []]);
  });

  test("goes as the rung changes, on Escape, and on a press on bare land", () => {
    const me = outThere();
    showPlace(me.region, capital, BOX, () => []);
    tellRung("town");
    expect([cardUp(), placeShown(), markedPlaces()]).toEqual([null, null, []]);
    showPlace(me.region, capital, BOX, () => []);
    // Escape puts the card away (`input.ts`), as any close does.
    close();
    expect([placeShown(), markedPlaces()]).toEqual([null, []]);
    showPlace(me.region, capital, BOX, () => []);
    expect(showPlace(me.region, null, BOX, () => [])).toBe(false);
    expect([cardUp(), placeShown(), markedPlaces()]).toEqual([null, null, []]);
  });

  test("says what is true now: somebody takes the site, and it says so, its offer gone", () => {
    const me = outThere();
    // The test country's site beside the capital (`test/country.ts`).
    const site = me.region.layout.siteAt(32_580, 32_876);
    if (site === undefined) throw new Error("no site");
    const free = { is: "site", site, look: "free", holder: null, name: "Ash Lea" } as const;
    showPlace(me.region, free, BOX, () => []);
    expect(cardWords()).toContain("Free");
    stepPlace({ ...free, look: "taken", holder: "Quillon" });
    expect(cardWords()).toContain("Quillon's");
    expect(cardWords()).not.toContain("Free");
  });

  test("follows its place as the map moves, placed again only where it moved", () => {
    const me = outThere();
    showPlace(me.region, capital, BOX, () => []);
    const card = shown.page?.body.kids.find((p) => p.className.split(" ").includes("k-info"));
    const was = card?.style.transform;
    followPlace(BOX);
    expect(card?.style.transform).toBe(was);
    followPlace({ ...BOX, x: BOX.x - 200 });
    expect(card?.style.transform).not.toBe(was);
    expect(cardUp()?.ref).toBe("place:town-0");
  });

  test("is never over you: you come under it and it is placed again clear of you; nothing asked of the page meanwhile", () => {
    const me = outThere();
    const you = { box: { x: 1100, y: 600, w: 24, h: 24 } };
    showPlace(me.region, capital, BOX, () => [you.box]);
    const card = shown.page?.body.kids.find((p) => p.className.split(" ").includes("k-info"));
    /** Where the card stands (the stand-in page's boxes are as big as nothing). */
    const at = (): { x: number; y: number } => {
      const r = card?.getBoundingClientRect();
      return { x: r?.left ?? NaN, y: r?.top ?? NaN };
    };
    const first = at();
    const reads = spyOn(Part.prototype, "getBoundingClientRect");
    reads.mockClear();
    // You drive about, never under it: 60 frames, nothing asked of the page, the card where it was.
    for (let k = 0; k < 60; k++) keepClearOf({ ...you.box, x: 1100 - k * 4 });
    expect(reads).toHaveBeenCalledTimes(0);
    reads.mockRestore();
    // You come under it: placed again, clear of you.
    you.box = { x: first.x - 12, y: first.y - 12, w: 24, h: 24 };
    keepClearOf(you.box);
    const again = at();
    expect(again).not.toEqual(first);
    const inside = (p: { x: number; y: number }): boolean =>
      p.x >= you.box.x && p.x <= you.box.x + you.box.w && p.y >= you.box.y && p.y <= you.box.y + you.box.h;
    expect([inside(first), inside(again)]).toEqual([true, false]);
    expect(cardUp()?.ref).toBe("place:town-0");
  });

  test("goes once its place has left the screen", async () => {
    const me = outThere();
    const region = me.region;
    const far = new CountryFar(
      new CountryRegion({ get: async () => new Response(null, { status: 404 }), after: (_ms, fn) => fn() }, region),
      null,
      { get: async () => new Response(null, { status: 404 }), after: (_ms, fn) => fn() },
      { choices: async () => ({ is: "shut" }), take: async () => ({ is: "failed" }), claims: async () => [] },
    );
    countryFar.now = far;
    const town = region.layout.towns[0];
    if (town === undefined) throw new Error("no capital");
    const p = Painter.open(makeCanvas(1280, 800).c, scope());
    if (p === null) throw new Error("no painter");
    /** A frame of the Town rung with the capital at (`x`, `y`) on the screen. */
    const frame = async (x: number, y: number): Promise<void> => {
      p.begin(null);
      far.frame(
        p,
        { s: 1 / 2, c: { x: Math.round(town.x / 2) - x, y: Math.round(town.y / 2) - y }, w: 1280, h: 800 },
        1,
      );
      p.end();
      await Bun.sleep(1);
    };
    await frame(640, 400);
    showPlace(region, capital, BOX, () => []);
    stepMapCard();
    expect(cardUp()?.ref).toBe("place:town-0");
    // Dragged off the screen's edge.
    await frame(-400, 400);
    stepMapCard();
    expect([cardUp(), placeShown()]).toEqual([null, null]);
  });
});
