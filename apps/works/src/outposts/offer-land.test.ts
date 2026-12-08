/**
 * An outpost's offer from afar (`offer.ts`'s `offerOutpost`): where the near view holds the site's land,
 * its lines are in your own numbers at once; where it does not (a site pressed on the map, far off), the
 * card says "Looking at the land…", the land is got from Leaf, asked again while Leaf works its town out,
 * and the card is drawn again with its lines; where it cannot be had, each thing and that how much is
 * not known. Never "first wanted at tier 0".
 */
import { beforeEach, describe, expect, mock, test } from "bun:test";

import { create, type Land, outpostWords } from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there first.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });

const { towns } = testCountry().layout;
const { OUTPOST_THINGS } = await import("@sequoia-leaf/country");
const T = towns.find((t) => OUTPOST_THINGS[t.kind] !== null);
if (T === undefined) throw new Error("no town takes outposts");
const SITE = { n: 101, town: T.id, gate: { x: 40, y: 30 } };
const plan = { towns, siteKnown: (n: number) => (n === 101 ? SITE : undefined) };
/** A land with the town's two things on it, as Leaf would make it. */
const LAND: Land = create({ seed: 7 }).land;

/** The test's page: the near view's free lands, what Leaf answers for the site's land, and the card. */
const page = {
  held: [] as { tag: string; land: Land }[],
  answers: [] as ({ land: Land; ids: string[] } | { comingIn: number } | null)[],
  asked: 0,
  given: [] as string[],
  card: { facts: null as { lines: readonly string[] } | null, drawn: [] as string[][] },
};
const countryModule = await import("../countryside.ts");
void mock.module("../countryside.ts", () => ({
  ...countryModule,
  countryside: () => ({ region: { region: { layout: plan } } }),
}));
const drawnModule = await import("../stills/drawn.ts");
void mock.module("../stills/drawn.ts", () => ({ ...drawnModule, freesShown: () => page.held }));
const freeModule = await import("../stills/free.ts");
void mock.module("../stills/free.ts", () => ({
  ...freeModule,
  fromLeaf: () => ({
    landOf: async () => {
      page.asked++;
      return page.answers.shift() ?? null;
    },
    give: (ids: readonly string[]) => void page.given.push(...ids),
  }),
}));
const offeringModule = await import("./offering.ts");
void mock.module("./offering.ts", () => ({
  ...offeringModule,
  OutpostOffer: class {
    site: number | null = null;
    open(facts: { site: number; lines: readonly string[] }): void {
      this.site = facts.site;
      page.card.facts = facts;
      page.card.drawn.push([...facts.lines]);
    }
    redraw(): void {
      page.card.drawn.push([...(page.card.facts?.lines ?? [])]);
    }
  },
}));
const { offerOutpost } = await import("./offer.ts");
const { LOOKING } = await import("./card.ts");
const { S } = await import("../state.ts");

const things = OUTPOST_THINGS[T.kind] ?? ["stone", "coal"];

beforeEach(() => {
  S.world = create({ seed: 6, tier: 7 });
  Object.assign(page, { held: [], answers: [], asked: 0, given: [], card: { facts: null, drawn: [] } });
});

describe("an outpost's offer", () => {
  test("with the land held near: your own numbers at once, Leaf not asked", async () => {
    page.held = [{ tag: "free-101", land: LAND }];
    await offerOutpost(101);
    expect(page.card.drawn).toEqual([[...outpostWords(S.home, LAND, things)]]);
    expect(page.asked).toBe(0);
  });

  test("from afar: Looking at the land…, Leaf asked again while it works the town out, then your own numbers", async () => {
    page.answers = [{ comingIn: 0 }, { land: LAND, ids: ["land-9"] }];
    await offerOutpost(101);
    expect(page.card.drawn).toEqual([[LOOKING], [...outpostWords(S.home, LAND, things)]]);
    expect(page.asked).toBe(2);
    // The record read is given back at once: the offer keeps only its lines.
    expect(page.given).toEqual(["land-9"]);
    expect(page.card.drawn.flat().join(" ")).not.toMatch(/first wanted/);
  });

  test("where the land cannot be had: each thing, and that how much is not known", async () => {
    page.answers = [null];
    await offerOutpost(101);
    expect(page.card.drawn.at(-1)?.every((l) => l.endsWith("how much this land holds is not known."))).toBe(true);
  });
});
