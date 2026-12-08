/**
 * Whichever of your yards you stand in is the one you build in (`yours.ts`, `yard.ts`, `docs/COUNTRY.md`
 * 10 and 11): a command done in the outpost you stand in names its site, and lands on that outpost, on
 * the page's copy and on Leaf's alike, the home untouched; what is the player's reads the same in it.
 */
import { describe, expect, expect as expectNow, test } from "bun:test";

import { landPath } from "@sequoia-leaf/core";
import {
  addOutpost,
  CART_HOLDS,
  CARTDOCK,
  create,
  FACTORY as WORKS,
  HOUSE,
  KIND_INFO,
  kindNamed,
  LAND,
  LOADING,
  play,
  refusal,
  yardAt,
} from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { type Reply, standin } from "@sequoia-leaf/kit/standin.ts";

import { act, clear, ctx, fakeLeaf, isRecord, kindOn, net, until, useFakeLeaf } from "../test/fake-leaf.ts";
import { DOCK_FILLS, fillOf } from "./art/docks.ts";
import { GIVING_UP } from "./kinds/house.ts";
import { pageOf } from "./kinds/index.ts";
import { FEEDING_THE_HOUSE } from "./kinds/route-card.ts";
import { origin, runAt } from "./origin.ts";
import { giveUpHere } from "./outposts/offer.ts";
import type { YourPlace } from "./places.ts";
import { S } from "./state.ts";
import { artOf } from "./stills/land-art.ts";
import { undo, usable } from "./tools.ts";
import { piecesWords, undoneBy, undoSays } from "./undo-where.ts";
import { differences, doNow, openYard, runYard } from "./yard.ts";
import { crossFirst } from "./yours.ts";

useFakeLeaf();

/** The outpost's site. */
const SITE = 53_001;

/** An outpost's land as Leaf keeps it, a record of its own: a new one for each test (the page holds what it fetched for its life). */
const outpostLand = (seed: number) => sitedLand({ w: 120, h: 100, ring: 1, at: [60, 50], cell: 26, seed });

/**
 * The page opens a home past tier 4 with an outpost on site `SITE`, standing for Leaf's clock now,
 * from a stand-in Leaf that answers the outpost's land record too, with Coins in the purse.
 */
async function opened(seed: number, more: Record<string, Reply | (() => Promise<Reply | Response>)> = {}) {
  const home = create({ seed: 5, tier: 5 });
  home.at = ctx().now;
  const { land, text } = outpostLand(seed);
  addOutpost(home, land, SITE);
  const fake = fakeLeaf(home);
  fake.leaf.coins = 10_000;
  net.world = standin({
    ...fake.routes,
    [`GET ${landPath(land.id ?? "")}`]: () => Promise.resolve(new Response(text)),
    ...more,
  });
  expectNow(await openYard("p", () => undefined)).toBeNull();
  if (!("window" in globalThis))
    Object.defineProperty(globalThis, "window", { value: { setTimeout: () => 0 }, configurable: true });
  return fake;
}

describe("the yard you build in", () => {
  test("a command done in the outpost you stand in names its site and lands on that outpost, on the page and on Leaf alike; the home is untouched", async () => {
    const fake = await opened(301);
    S.site = SITE;
    expect(S.world.site).toBe(SITE);
    expect(S.world === yardAt(S.home, SITE)).toBe(true);
    const [a] = clear(1);
    if (!a) throw new Error("no room in the outpost");
    expect("refused" in doNow(act({ do: "build", kind: "belt", dir: 0, ...a }))).toBe(false);
    await until(() => fake.leaf.posts >= 1);
    await Bun.sleep(5);
    runYard(1000);
    const sent = fake.leaf.commands[0];
    expect(isRecord(sent) && sent.site).toBe(SITE);
    const leafs = yardAt(fake.leaf.yard, SITE);
    if (leafs === null) throw new Error("Leaf has no outpost");
    // Built in the outpost, on the page and on Leaf; nothing on the same tile at home; no difference found.
    expect([kindOn(S.world, a), kindOn(leafs, a)]).toEqual(["belt", "belt"]);
    expect([kindOn(S.home, a), kindOn(fake.leaf.yard, a)]).toEqual([undefined, undefined]);
    expect(differences()).toBe(0);
  });

  test("what is the player's reads the same in the outpost: Coins in the till, the tier, the board and Undo's history", async () => {
    await opened(302);
    const home = S.home;
    S.site = SITE;
    const w = S.world;
    expect(w).not.toBe(home);
    expect([w.till, w.open.tier, w.board, w.history, w.tick]).toEqual([
      home.till,
      home.open.tier,
      home.board,
      home.history,
      home.tick,
    ]);
    // Leaf's yard read afresh keeps you in the outpost you stand in.
    expect(WORKS.encode(S.home)).toContain(String(SITE));
  });

  test("where the yard you build in has gone from your state, the home is the one", async () => {
    await opened(303);
    S.site = SITE + 1;
    expect(S.world).toBe(S.home);
    S.world = create({ seed: 9 });
    expect(S.site).toBeNull();
    expect(S.world.land).toBe(LAND);
  });

  test("the loading dock and the cart dock are in the dock once you hold an outpost, in the home and the outpost alike, and not before", async () => {
    const lone = create({ seed: 5, tier: 5 });
    S.world = lone;
    expect([usable(LOADING), usable(CARTDOCK)]).toEqual([false, false]);
    await opened(304);
    expect([usable(LOADING), usable(CARTDOCK)]).toEqual([true, true]);
    S.site = SITE;
    expect([usable(LOADING), usable(CARTDOCK)]).toEqual([true, true]);
    // Each drawn filling by quarters of a cartload.
    expect([0, 1, 50, 100, 150, CART_HOLDS].map((n) => fillOf(n, CART_HOLDS))).toEqual([0, 1, 1, 2, 3, DOCK_FILLS - 1]);
  });

  test("the outpost's house says what it does in the rules' own words, and what giving it up loses before its button, pressed twice, does", () => {
    const standing = pageOf(HOUSE)?.standing;
    const blocks = standing?.blocks?.(Object.create(null));
    expect(blocks?.map((b) => b.body)).toEqual([KIND_INFO[HOUSE]?.what, FEEDING_THE_HOUSE, GIVING_UP]);
    expect(KIND_INFO[HOUSE]?.what).toContain("Takes what this outpost's clearing asks for");
    const given: string[] = [];
    const hands = { giveUp: () => given.push("given up") };
    const [button] =
      standing?.more?.(Object.create(null), Object.create(null), Object.assign(Object.create(null), hands)) ?? [];
    expect([button?.label, button?.ask?.again, button?.about]).toEqual([
      "Give up this outpost",
      "Give it up? Press again",
      GIVING_UP,
    ]);
    button?.on(Object.create(null));
    expect(given).toEqual(["given up"]);
  });
});

describe("Undo says what and where before it is pressed", () => {
  test("built at home and standing in the outpost: Undo says it undoes a belt at home, and pressed, it does", async () => {
    const fake = await opened(305);
    const [a] = clear(1);
    if (!a) throw new Error("no room at home");
    doNow(act({ do: "build", kind: "belt", dir: 0, ...a }));
    // Standing at home, where it was built: Undo says nothing more.
    expect(undoSays()).toBeNull();
    S.site = SITE;
    expect(undoSays()).toBe("Undo: a belt at home");
    expect(undo()).toBe(true);
    await until(() => fake.leaf.posts >= 2);
    expect([kindOn(S.home, a), kindOn(fake.leaf.yard, a)]).toEqual([undefined, undefined]);
    expect(undoSays()).toBeNull();
  });

  test("built in the outpost and standing at home: Undo says where, before Leaf has said where the outpost stands too", async () => {
    await opened(306);
    S.site = SITE;
    const [a] = clear(1);
    if (!a) throw new Error("no room in the outpost");
    doNow(act({ do: "build", kind: "belt", dir: 0, ...a }));
    S.site = null;
    expect(undoSays()).toBe("Undo: a belt at another of your yards");
  });

  test("pieces in words: one, many, and of more than one kind", () => {
    const [belt, mill] = [
      KIND_INFO.findIndex((k) => k?.name === "Belt"),
      KIND_INFO.findIndex((k) => k?.name === "Mill"),
    ];
    expect([piecesWords([belt]), piecesWords([belt, belt, belt]), piecesWords([mill, belt, belt])]).toEqual([
      "a belt",
      "3 belts",
      "a mill and 2 belts",
    ]);
  });

  test('a piece of more than one tile is in Undo\'s words: an assembler built is said, not "a change"', () => {
    const home = create({ seed: 5, tier: 6 });
    const k = kindNamed("assembler");
    if (k === null) throw new Error("no assembler");
    const spot = home.kind.findIndex(
      (_, i) => refusal(home, k, i % home.land.w, Math.floor(i / home.land.w), Infinity) === null,
    );
    const [x, y] = [spot % home.land.w, Math.floor(spot / home.land.w)];
    const built = { ...act({ do: "build", kind: "assembler", x, y, dir: 0 }), tick: home.tick, id: "built" };
    expect("refused" in play(home, built)).toBe(false);
    expect(undoneBy(home, "built", null)).toBe("an assembler");
  });
});

/** Your two places, the outpost's site 4,000 tiles east of the home's, as Leaf would say where each stands. */
function twoPlaces(): YourPlace[] {
  const outpost = yardAt(S.home, SITE);
  if (outpost === null) throw new Error("no outpost");
  const where = (x: number, yard: typeof outpost, kind: "home" | "outpost") => ({
    kind,
    town: 0,
    box: { x, y: 0, w: yard.land.w, h: yard.land.h },
    gate: { x: 0, y: 0 },
    owner: "p",
  });
  return [
    { yard: S.home, site: null, kind: "home", where: where(0, S.home, "home") },
    { yard: outpost, site: SITE, kind: "outpost", where: where(4000, outpost, "outpost") },
  ];
}

describe("a press on your outpost's land as you walk over it, not yet come to rest", () => {
  test("crosses first, then acts on the outpost: built there, its command names its site; with your feet at home it does not cross", async () => {
    const fake = await opened(308);
    const places = twoPlaces();
    const outpost = places[1]?.yard;
    if (outpost === undefined) throw new Error("no outpost");
    // Its land's art made, as being drawn beside makes it.
    const putBack = standInCanvases(new FakeCard());
    try {
      artOf(outpost.land, Number.POSITIVE_INFINITY);
    } finally {
      putBack();
    }
    runAt({ x: 0, y: 0 });
    const ground = { land: S.home.land };
    const country = {
      ground,
      run: (land: typeof ground.land, corner: { x: number; y: number }) => {
        ground.land = land;
        runAt(corner);
      },
    };
    const art = { trunks: [], under: [] };
    // A free tile of the outpost's; the page's pixels of a tile of it, and of your home's depot, while the home runs.
    S.site = SITE;
    const [a] = clear(1);
    S.site = null;
    if (!a) throw new Error("no room in the outpost");
    const pressed = { x: (4000 + a.x) * 16 + 8, y: a.y * 16 + 8 };
    const atHome = { x: S.home.land.depot[0] * 16 + 8, y: S.home.land.depot[1] * 16 + 8 };
    try {
      expect(crossFirst(atHome, pressed, country, art, places)).toBe(false);
      expect(S.world).toBe(S.home);
      expect(crossFirst(pressed, pressed, country, art, places)).toBe(true);
      expect(S.world.site).toBe(SITE);
      expect(origin()).toEqual({ x: 4000 * 16, y: 0 });
      // The press acts on the tile it is on now: the outpost's.
      expect("refused" in doNow(act({ do: "build", kind: "belt", dir: 0, ...a }))).toBe(false);
      await until(() => fake.leaf.posts >= 1);
      const sent = fake.leaf.commands[0];
      expect(isRecord(sent) && sent.site).toBe(SITE);
      const leafs = yardAt(fake.leaf.yard, SITE);
      expect([leafs && kindOn(leafs, a), kindOn(fake.leaf.yard, a)]).toEqual(["belt", undefined]);
    } finally {
      runAt({ x: 0, y: 0 });
    }
  });
});

describe("giving up the outpost you stand in, from its house's card", () => {
  test("with anything but its house on it: the rules' own words why, and Leaf is not asked", async () => {
    const asked: string[] = [];
    await opened(309, {
      [`DELETE /v1/game/country/outposts/${SITE}`]: () => (
        asked.push("delete"),
        Promise.resolve({ status: 200, body: { rev: 9 } })
      ),
    });
    S.site = SITE;
    const [a] = clear(1);
    if (!a) throw new Error("no room in the outpost");
    expect("refused" in doNow(act({ do: "build", kind: "belt", dir: 0, ...a }))).toBe(false);
    const said: string[] = [];
    await giveUpHere((w) => said.push(w));
    expect([said, asked]).toEqual([["Take up everything on the outpost first."], []]);
  });

  test("bare: Leaf asked, and its refusal said in its own words", async () => {
    const message = "Your yard changed as the outpost was given up. Try again";
    await opened(310, {
      [`DELETE /v1/game/country/outposts/${SITE}`]: { status: 409, body: { code: "not_bare", message } },
    });
    S.site = SITE;
    const said: string[] = [];
    await giveUpHere((w) => said.push(w));
    expect(said).toEqual([`${message}.`]);
  });
});
