/**
 * Outposts opening to a member (`open.ts`): offered by the rules' own test (`may.ts`), only round your
 * own yard in its home with the country open; told once, when nothing else is being said; the tier's
 * screen carrying the line while you may take one; and Show the towns: the Country rung, the towns that
 * take outposts ringed, and what to do next in the feed.
 */
import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";

import { create, type Yard } from "@sequoia-leaf/factory";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { testCountry } from "../../test/country.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it; each test has the kit's stand-in page.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });

const region = testCountry();
/** The test's page: whether the country is open round the yard, and what was told, rung, stepped to and said. */
const page = {
  country: true,
  told: [] as string[],
  rung: [] as string[],
  towns: [] as number[],
  fed: [] as string[],
};
const countryModule = await import("../countryside.ts");
void mock.module("../countryside.ts", () => ({
  ...countryModule,
  countryside: () => (page.country ? { region: { region } } : null),
}));
const notesModule = await import("../ui/notes.ts");
void mock.module("../ui/notes.ts", () => ({
  ...notesModule,
  tellOpened: (title: string, line: string, go: { readonly words: string }) =>
    void page.told.push(`${title} | ${line} | ${go.words}`),
  feed: (text: string) => void page.fed.push(text),
}));
const cardModule = await import("../ui/place-card.ts");
void mock.module("../ui/place-card.ts", () => ({
  ...cardModule,
  markTowns: (_: unknown, towns: readonly { readonly town?: number }[]) =>
    void page.towns.push(...towns.map((t) => t.town ?? -1)),
}));
const { mayTakeOutpost } = await import("./may.ts");
const { OUTPOSTS_LINE, OUTPOSTS_OPEN, SHOW_TOWNS, TOLD, TOWNS_NEXT, outpostsOffered, showTheTowns, tellOutpostsOnce } =
  await import("./open.ts");
const { S } = await import("../state.ts");
const { screen } = await import("../yard.ts");
const { countryFar } = await import("../map/country.ts");
const { rungHooks } = await import("../ui/rungs.ts");
const { tierPrint } = await import("../ui/tier.ts");

/** A yard of a tier in its home: its land a record of its own. */
function homeAt(tier: number): Yard {
  const y = create({ seed: 4, tier });
  Object.assign(y, { land: { ...y.land, id: "land-1" } });
  return y;
}

/** The page's own elements the telling looks at: the letter of a time away and the notice, each put away. */
const parts = { letter: new Part("div"), banner: new Part("div") };
const held = { done: () => {} };
beforeEach(() => {
  held.done = aPage().done;
  Object.assign(document, { getElementById: (id: string) => (id === "letter" || id === "banner" ? parts[id] : null) });
  parts.letter.hidden = true;
  parts.banner.hidden = true;
  Object.assign(page, { country: true, told: [], rung: [], towns: [], fed: [] });
  screen.taught = [];
  S.world = homeAt(7);
  S.visiting = null;
  S.alone = false;
});
afterEach(() => held.done());

describe("outposts opening to a member", () => {
  test("go by the rules' own test: not before tier 6's commission is done, then while fewer are held than may be", () => {
    expect(mayTakeOutpost(homeAt(6))).toBe(false);
    // Coins and the price are the offer's to say, not whether outposts are open.
    expect(mayTakeOutpost(homeAt(7))).toBe(true);
  });

  test("are offered only round your own yard in its home, with the country open", () => {
    expect(outpostsOffered()).toBe(true);
    page.country = false;
    expect(outpostsOffered()).toBe(false);
    page.country = true;
    S.visiting = { id: "p-2", name: "Quillon" };
    expect(outpostsOffered()).toBe(false);
    S.visiting = null;
    S.world = create({ seed: 4, tier: 7 });
    expect(outpostsOffered()).toBe(false);
    S.world = homeAt(6);
    expect(outpostsOffered()).toBe(false);
  });

  test("are told once, the first moment nothing else is being said; never to a yard that may not take one", () => {
    S.world = homeAt(6);
    tellOutpostsOnce();
    expect(page.told).toEqual([]);
    S.world = homeAt(7);
    // The letter of a time away up, then a notice (the commission's own, say): it waits for both.
    parts.letter.hidden = false;
    tellOutpostsOnce();
    parts.letter.hidden = true;
    parts.banner.hidden = false;
    tellOutpostsOnce();
    expect(page.told).toEqual([]);
    parts.banner.hidden = true;
    tellOutpostsOnce();
    tellOutpostsOnce();
    expect(page.told).toEqual([`${OUTPOSTS_OPEN} | ${OUTPOSTS_LINE} | ${SHOW_TOWNS}`]);
    expect(screen.taught).toEqual([TOLD]);
  });

  test("the tier's screen carries the line exactly while one may be taken", () => {
    expect(tierPrint().outposts).toBe(true);
    S.world = homeAt(6);
    expect(tierPrint().outposts).toBe(false);
  });

  test("Show the towns: the Country rung, every town but the capital ringed, and what to do next", () => {
    rungHooks.to = (r) => void page.rung.push(r);
    Reflect.set(countryFar, "now", { region });
    showTheTowns();
    const takers = region.layout.towns.map((_, i) => i).filter((i) => i !== 0);
    expect([page.rung, page.towns, page.fed]).toEqual([["country"], takers, [TOWNS_NEXT]]);
    Reflect.set(countryFar, "now", null);
    rungHooks.to = () => undefined;
  });
});
