/**
 * How long a place's card on the map lasts (the owner's call, 12-07, `ui/place-card.ts`): it is the
 * map's, not the walk's. Nothing you do moving lets it go, a drive under way included. It goes on a
 * press elsewhere, as the rung changes, on Escape, and as its own way there is taken: the drive setting
 * off. Its place stays marked through that drive for exactly as long as the bar says how far is left of
 * it. It says again what is true as the claims change, follows its place as the map moves, and goes once
 * the place has left the screen.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";

import { addOutpost, create, type Solid } from "@sequoia-leaf/factory";
import { close, shown as cardUp } from "@sequoia-leaf/kit/card.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Region } from "@sequoia-leaf/land";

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
// The road estimate as the card reads it (`places.ts`, `roadWayTo`), the test's to make overshoot: by `over` tiles of road.
const placesModule = await import("./places.ts");
const estimate = { over: 0, real: placesModule.roadWayTo };
void mock.module("./places.ts", () => ({
  ...placesModule,
  roadWayTo: (...a: Parameters<typeof estimate.real>) => {
    const way = estimate.real(...a);
    return { lanes: way.lanes, roads: way.roads + estimate.over };
  },
}));
// An outpost's offer as the card's button opens it: the site, and what follows its take done with its card up.
const offerModule = await import("./outposts/offer.ts");
const offered: { site: number | null; taken: (() => void) | null } = { site: null, taken: null };
void mock.module("./outposts/offer.ts", () => ({
  ...offerModule,
  offerOutpost: async (site: number, taken: (() => void) | null = null) => void Object.assign(offered, { site, taken }),
}));
const { trapWords } = await import("./ui/abroad.ts");
const {
  followPlace,
  keepClearOf,
  markTowns,
  placeCard,
  placeHooks,
  placeShown,
  placeTick,
  placeWork,
  showPlace,
  stepPlace,
} = await import("./ui/place-card.ts");
const { S } = await import("./state.ts");
const { markedPlaces } = await import("./map/pressed.ts");
const { rungHooks, tellRung } = await import("./ui/rungs.ts");
const { CountryRegion } = await import("./country.ts");
const { CountryFar, countryFar } = await import("./map/country.ts");
const { stepMapCard } = await import("./map-press.ts");
const { toCountry } = await import("./origin.ts");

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
/** The page's frames counted, for its slow tick. */
const tick = { n: 0 };

/**
 * The far map of `region` as the page has it (`countryFar.now`), Leaf answering who holds what with
 * `claims`, and a frame of it at the Town rung with the capital at (`x`, `y`) on the screen, at `now`.
 */
function farMap(region: Region, claims: () => Promise<{ site: number; name: string | null }[]>) {
  const net = { get: async () => new Response(null, { status: 404 }), after: (_ms: number, fn: () => void) => fn() };
  const homes = {
    choices: async () => ({ is: "shut" }) as const,
    take: async () => ({ is: "failed" }) as const,
    claims,
  };
  const far = new CountryFar(new CountryRegion(net, region), null, net, homes);
  countryFar.now = far;
  const town = region.layout.towns[0];
  const p = Painter.open(makeCanvas(1280, 800).c, scope());
  if (p === null || town === undefined) throw new Error("no painter, or no capital");
  const frame = async (x: number, y: number, now = 1): Promise<void> => {
    p.begin(null);
    far.frame(
      p,
      { s: 1 / 2, c: { x: Math.round(town.x / 2) - x, y: Math.round(town.y / 2) - y }, w: 1280, h: 800 },
      now,
    );
    p.end();
    await Bun.sleep(1);
  };
  return { far, frame };
}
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

  test("a drive to a place with a name says where in the bar; the next, to one with none, never keeps that name", () => {
    const me = outThere();
    me.call();
    run(me, () => me.abroad.phase === "riding");
    const at = { ...me.abroad.place };
    me.home({ x: at.x + 480, y: at.y }, 30, "Broadfield");
    run(me, () => trapWords(me).state?.startsWith("To Broadfield: ") === true, 3);
    expect(trapWords(me).state).toMatch(/^To Broadfield: .* left$/);
    me.home({ x: at.x + 480, y: at.y + 320 }, 30);
    run(me, () => trapWords(me).state?.endsWith(" left") === true, 3);
    expect(trapWords(me).state).toMatch(/^(Finding the way on, )?[0-9,]+ tiles? left$/);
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
    // The bar's own words, each frame, against the mark: "N tiles left" exactly while it shows, never blinking.
    const seen = { said: 0, apart: 0, blinks: 0, was: false };
    const marks = (): boolean => markedPlaces().some((p) => p.is === "town" && p.town === 0);
    const frame = (alsoMarked: () => boolean) => (): void => {
      const said = trapWords(me).state?.endsWith(" left") === true;
      if (said) seen.said++;
      if (said !== marks() || !alsoMarked()) seen.apart++;
      if (seen.was && !marks()) seen.blinks++;
      seen.was = marks();
    };
    run(
      me,
      () => false,
      4,
      frame(() => true),
    );
    // Another place's card while you drive: both marked, the drive's for as long as before.
    const town = { is: "town", town: 1 } as const;
    showPlace(me.region, town, BOX, () => []);
    run(
      me,
      () => false,
      2,
      frame(() => markedPlaces().includes(town)),
    );
    expect([seen.said > 300, seen.apart, seen.blinks]).toEqual([true, 0, 0]);
    // Got down: the drive over, its mark with it.
    close();
    me.call();
    run(me, () => me.abroad.phase === "foot");
    expect([trapWords(me).state, markedPlaces()]).toEqual([null, []]);
  });

  test("its drive ends where the trap draws up, however far the estimate said was left: counted down by its own way, the bar says In the trap, and nothing is marked", () => {
    const me = outThere();
    me.call();
    run(me, () => me.abroad.phase === "riding");
    // A site 20 tiles east of you, its road estimate a thousand tiles over (as from a town's square behind you).
    const here = toCountry(me.abroad.place.x, me.abroad.place.y);
    const [tx, ty] = [Math.floor(here.x / 16) + 20, Math.floor(here.y / 16)];
    const site = {
      n: 5,
      kind: "home",
      town: 0,
      x: tx - 2,
      y: ty - 2,
      w: 5,
      h: 5,
      cut: { x: tx, y: ty },
      gate: { x: tx, y: ty },
      way: [],
      area: 25,
      hash: 0,
    } as const;
    estimate.over = 1_000;
    const place = { is: "site", site, look: "taken", holder: "Quillon", name: "Ash Lea" } as const;
    showPlace(me.region, place, BOX, () => []);
    placeCard(me.region.layout, place, me).actions?.[0]?.on(document.createElement("button"));
    expect(me.trip.left ?? 0).toBeGreaterThan(1_000);
    // Driven to its end: the trap there, drawn up, a second on.
    run(me, () => me.abroad.trap?.goingTo === null && me.abroad.trap.speed === 0, 20);
    run(me, () => false, 1);
    expect(Math.hypot(me.abroad.place.x - (tx * 16 + 8), me.abroad.place.y - (ty * 16 + 8)) / 16).toBeLessThan(3);
    estimate.over = 0;
    // Once the trap drove its way, its own way's length left was counted (`Trap.wayLeft`), not the estimate.
    expect([(me.trip.left ?? 0) <= 2, trapWords(me).state, markedPlaces()]).toEqual([true, "In the trap", []]);
  });

  test("goes as the rung changes, and on a press on bare land (Escape: `map-press.test.ts`)", () => {
    const me = outThere();
    showPlace(me.region, capital, BOX, () => []);
    tellRung("town");
    expect([cardUp(), placeShown(), markedPlaces()]).toEqual([null, null, []]);
    showPlace(me.region, capital, BOX, () => []);
    expect(showPlace(me.region, null, BOX, () => [])).toBe(false);
    expect([cardUp(), placeShown(), markedPlaces()]).toEqual([null, null, []]);
  });

  test("Show the towns' rings stay till the map is pressed, or left once it has been seen", () => {
    const me = outThere();
    const towns = [
      { is: "town", town: 1 },
      { is: "town", town: 2 },
    ] as const;
    const rung = { now: "yard" as "yard" | "country" };
    rungHooks.now = () => rung.now;
    // Rung while the view still glides out to the Country rung: kept.
    markTowns(me.region, towns);
    stepPlace(placeShown());
    expect(markedPlaces()).toEqual([...towns]);
    // At the Country rung, a press on a town: its card, and the rings go.
    rung.now = "country";
    stepPlace(placeShown());
    showPlace(me.region, capital, BOX, () => []);
    expect(markedPlaces()).toEqual([capital]);
    close();
    // Rung again, seen at the map, and the view brought back to the yard: they go.
    markTowns(me.region, towns);
    stepPlace(placeShown());
    rung.now = "yard";
    stepPlace(placeShown());
    expect(markedPlaces()).toEqual([]);
    rungHooks.now = () => null;
  });

  test("says what is true now: somebody takes the site, the map hears it, and the card says so", async () => {
    const me = outThere();
    // The test country's site beside the capital (`test/country.ts`), and who holds what as Leaf answers.
    const site = me.region.layout.siteAt(32_580, 32_876);
    if (site === undefined) throw new Error("no site");
    const claims: { site: number; name: string | null }[] = [];
    const { far, frame } = farMap(me.region, async () => [...claims]);
    await frame(640, 400, 1_000);
    const free = far.placeNow({ is: "site", site, look: "free", holder: null, name: null });
    showPlace(me.region, free, BOX, () => []);
    expect(cardWords()).toContain("Free");
    // Quillon takes it; the map asks again half a minute on.
    claims.push({ site: site.n, name: "Quillon" });
    await frame(640, 400, 32_000);
    stepMapCard();
    expect(cardWords()).toContain("Quillon's");
    expect(cardWords()).not.toContain("Free");
  });

  test("an outpost taken from its offer: the card comes back where it stood, saying what is true now, yours", async () => {
    const me = outThere();
    const site = me.region.layout.siteAt(32_580, 32_876);
    const hills = me.region.layout.towns.find((t) => t.kind === "hills");
    if (site === undefined || hills === undefined) throw new Error("no site, or no hills town");
    // The site as an outpost town's, for a member who may take one; the map's word on it once it is taken.
    const there = { ...site, town: hills.id };
    const was = S.home;
    S.home = create({ seed: 6, tier: 8 });
    const free = { is: "site", site: there, look: "free", holder: null, name: null } as const;
    placeHooks.now = (place) => (place.is === "site" ? { ...place, look: "taken", holder: "Me" } : place);
    showPlace(me.region, free, BOX, () => []);
    expect(cardWords()).toContain("Outpost offer");
    // Its gold button, as the card shows it now.
    const shownNow = placeShown();
    const offer = shownNow === null ? undefined : placeCard(me.region.layout, shownNow, me).actions;
    offer?.find((a) => a.label === "Outpost offer")?.on(document.createElement("button"));
    expect([offered.site, cardUp(), typeof offered.taken]).toEqual([there.n, null, "function"]);
    // Taken (`outposts/offering.ts` calls `taken` once Leaf's yard is read again): the card is back on the site, as the map has it now.
    S.home = addOutpost(S.home, create({ seed: 7 }).land, there.n);
    offered.taken?.();
    expect(cardWords()).toContain("Your outpost");
    expect(cardWords()).not.toContain("Outpost offer");
    // Taken again, but another place's card opened meanwhile (while Leaf's yard was read again): that one stays.
    S.home = create({ seed: 6, tier: 8 });
    close();
    showPlace(me.region, free, BOX, () => []);
    placeCard(me.region.layout, free, me)
      .actions?.find((a) => a.label === "Outpost offer")
      ?.on(document.createElement("button"));
    expect(typeof offered.taken).toBe("function");
    showPlace(me.region, capital, BOX, () => []);
    offered.taken?.();
    expect(placeShown()).toEqual(capital);
    S.home = was;
    placeHooks.now = (place) => place;
  });

  test("looks at its words only when they can have changed: 60 frames of a drive, its distance four times a second", () => {
    const me = outThere();
    me.call();
    run(me, () => me.abroad.phase === "riding");
    showPlace(me.region, capital, BOX, () => []);
    me.abroad.tap({ x: me.abroad.place.x + 960, y: me.abroad.place.y });
    run(me, () => (me.abroad.trap?.speed ?? 0) > 0, 3);
    const was = { ...placeWork };
    // A second of driving at 60 frames, the page's slow tick every fifteenth (`main.ts`).
    run(
      me,
      () => false,
      1,
      () => {
        tick.n++;
        if (tick.n % 15 === 0) placeTick();
      },
    );
    const [built, drawn] = [placeWork.built - was.built, placeWork.drawn - was.drawn];
    // Built on the four ticks alone, nothing it says changed between; drawn again only where its words changed:
    // the drive told in minutes (`wayWords`), none in this second.
    expect([built, drawn]).toEqual([4, 0]);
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
    expect(at()).toEqual(first);
    // You come under it: placed again, clear of you.
    you.box = { x: first.x - 12, y: first.y - 12, w: 24, h: 24 };
    keepClearOf(you.box);
    const again = at();
    expect(again).not.toEqual(first);
    const inside = (p: { x: number; y: number }): boolean =>
      p.x >= you.box.x && p.x <= you.box.x + you.box.w && p.y >= you.box.y && p.y <= you.box.y + you.box.h;
    expect([inside(first), inside(again)]).toEqual([true, false]);
    // Clear of you, it stays where it is placed, frame after frame.
    for (let k = 0; k < 30; k++) keepClearOf(you.box);
    expect(at()).toEqual(again);
    expect(cardUp()?.ref).toBe("place:town-0");
  });

  test("goes once its place has left the screen", async () => {
    const me = outThere();
    const region = me.region;
    const { frame } = farMap(region, async () => []);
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
