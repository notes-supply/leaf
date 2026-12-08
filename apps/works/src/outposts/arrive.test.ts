/**
 * Arriving in an outpost town (`arrive.ts`): on foot on its square, a member who may take an outpost is
 * pointed at the nearest free site Leaf names, over them, then over its sign once in view; nothing up in
 * the trap, after an offer is opened on the visit, or to a member who may not take one; with none free,
 * the nearest town with one, asked nearest first.
 */
import { beforeEach, describe, expect, mock, test } from "bun:test";

import { OUTPOST_THINGS, townNames } from "@sequoia-leaf/country";
import { create, type Yard } from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";
import type { OutpostChoices, Outposts } from "./leaf.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there first.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });

const { towns } = testCountry().layout;
/** An outpost town, and the next one nearest it that also takes outposts. */
const [T, U] = (() => {
  const takers = towns.filter((t) => OUTPOST_THINGS[t.kind] !== null);
  const t = takers[0];
  if (t === undefined) throw new Error("no town takes outposts");
  const u = takers
    .filter((o) => o.id !== t.id)
    .toSorted((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
  if (u === undefined) throw new Error("one town alone takes outposts");
  return [t, u];
})();
/** Two sites of T: one 30 tiles south-east of its square, one 60 tiles west; their gates. */
const SITES = new Map([
  [101, { n: 101, town: T.id, gate: { x: T.x + 21, y: T.y + 21 } }],
  [102, { n: 102, town: T.id, gate: { x: T.x - 60, y: T.y } }],
]);
const plan = { towns, siteKnown: (n: number) => SITES.get(n) };

/** The test's page: how you go and where you stand (tiles), the signs drawn, and Leaf's word on each town. */
const page = {
  phase: "foot",
  at: { x: T.x, y: T.y },
  signs: [] as {
    site: number;
    foot: { x: number; y: number };
    board: { x: number; y: number; w: number; h: number };
  }[],
  free: new Map<number, readonly number[]>(),
  coming: new Set<number>(),
  asked: [] as number[],
};
const countryModule = await import("../countryside.ts");
void mock.module("../countryside.ts", () => ({
  ...countryModule,
  countryside: () => ({ region: { region: { layout: plan } } }),
}));
const outModule = await import("../figure/out.ts");
void mock.module("../figure/out.ts", () => ({
  ...outModule,
  out: () => ({ abroad: { phase: page.phase, place: { x: page.at.x * 16 + 8, y: page.at.y * 16 + 8 } } }),
}));
const offerModule = await import("./offer.ts");
void mock.module("./offer.ts", () => ({ ...offerModule, outpostSigns: () => page.signs }));
const { arriveWith, asked, FREE_HERE, freeAway, noneFree, outpostTip } = await import("./arrive.ts");
const { offersOpened } = await import("./offer.ts");
const { S } = await import("../state.ts");

const leaf: Outposts = {
  choices: async (town): Promise<OutpostChoices> => {
    page.asked.push(town);
    // Leaf works a town out the first time it is asked ("coming"), and answers the next.
    if (page.coming.delete(town)) return { is: "coming", seconds: 2 };
    const sites = (page.free.get(town) ?? []).map((site) => ({ site, free: true, yours: false, drive: null }));
    return { is: "chosen", town, sites, price: 50_000, refused: null };
  },
  take: async () => ({ is: "failed" }),
  giveUp: async () => ({ is: "failed" }),
};

/** A yard of a tier in its home. */
function homeAt(tier: number): Yard {
  const y = create({ seed: 4, tier });
  Object.assign(y, { land: { ...y.land, id: "land-1" } });
  return y;
}
const unseen = (): boolean => false;
/**
 * The test's own clock: each wait Leaf's "coming" asks for, in milliseconds, written down and passed at
 * once, so nothing turns on how fast the runner is.
 */
const clock = { waited: [] as number[] };
const wait = async (ms: number): Promise<void> => void clock.waited.push(ms);

beforeEach(() => {
  Object.assign(page, {
    phase: "foot",
    at: { x: T.x, y: T.y },
    signs: [],
    free: new Map(),
    coming: new Set([T.id, U.id]),
    asked: [],
  });
  clock.waited = [];
  S.world = homeAt(7);
  S.visiting = null;
  S.alone = false;
  arriveWith(leaf, wait);
});

describe("arriving in an outpost town", () => {
  test("on its square: Leaf asked once, and the nearest free site's way and distance over you", async () => {
    page.free.set(T.id, [102, 101]);
    expect(outpostTip(unseen)).toBeNull();
    await asked();
    const tip = outpostTip(unseen);
    expect(tip?.text).toBe(freeAway(30, "south-east"));
    expect([tip?.x, tip?.y]).toEqual([T.x * 16 + 8, T.y * 16 + 8 - 28]);
    // Asked again once the 2 seconds Leaf said had passed, by the test's clock.
    expect([page.asked, clock.waited]).toEqual([[T.id, T.id], [2000]]);
  });

  test("a free site's sign in view: the tip stands over the nearest such sign, never pointing past it", async () => {
    page.free.set(T.id, [101, 102]);
    const you = { x: T.x * 16 + 8, y: T.y * 16 + 8 };
    // 102's sign is nearer you than 101's: the tip stands over 102's, whichever Leaf named first.
    page.signs = [
      { site: 101, foot: { x: you.x + 300, y: you.y }, board: { x: you.x + 280, y: you.y - 24, w: 40, h: 20 } },
      { site: 102, foot: { x: you.x - 100, y: you.y }, board: { x: you.x - 120, y: you.y - 24, w: 40, h: 20 } },
    ];
    outpostTip(unseen);
    await asked();
    expect(outpostTip(() => true)?.x).toBe(you.x - 100);
  });

  test("its sign in view: the tip stands over it", async () => {
    page.free.set(T.id, [101]);
    page.signs = [{ site: 101, foot: { x: 500, y: 400 }, board: { x: 480, y: 376, w: 40, h: 20 } }];
    outpostTip(unseen);
    await asked();
    expect(outpostTip(() => true)).toEqual({ text: FREE_HERE, x: 500, y: 374, under: 404 });
  });

  test("none up in the trap, none once an offer is opened on the visit, none to a member who may not take one", async () => {
    page.free.set(T.id, [101]);
    outpostTip(unseen);
    await asked();
    page.phase = "riding";
    expect(outpostTip(unseen)).toBeNull();
    page.phase = "foot";
    offersOpened.n++;
    expect(outpostTip(unseen)).toBeNull();
    arriveWith(leaf, wait);
    S.world = homeAt(6);
    expect(outpostTip(unseen)).toBeNull();
  });

  test("off the square, nothing till you come to it", () => {
    page.at = { x: T.x + T.square[0] + 20, y: T.y };
    expect(outpostTip(unseen)).toBeNull();
    expect(page.asked).toEqual([]);
  });

  test("none free there: says so, and names the nearest town Leaf says has one", async () => {
    page.free.set(U.id, [7]);
    outpostTip(unseen);
    await asked();
    const names = townNames(towns);
    expect(outpostTip(unseen)?.text).toBe(noneFree(names.get(T.id) ?? "", names.get(U.id) ?? null));
    expect([page.asked, clock.waited]).toEqual([
      [T.id, T.id, U.id, U.id],
      [2000, 2000],
    ]);
  });
});
