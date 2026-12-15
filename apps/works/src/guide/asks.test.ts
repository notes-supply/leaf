/**
 * What Fika is asked and answers (`asks.ts`): each question a player's, listed only while the yard
 * has what it is about, those about the card or panel open first; an answer two or three sentences,
 * its numbers the rules' own for the player's own yard, and "Show me" where the page can show it.
 */
import { describe, expect, test } from "bun:test";

import {
  addOutpost,
  at,
  cartEvery,
  cartsMost,
  create,
  item,
  LAND,
  nextCart,
  OUTPOST_FLAT,
  outpostPrice,
  type Towns,
  type Yard,
} from "@sequoia-leaf/factory";
import { tileNear } from "@sequoia-leaf/factory/test/near.ts";
import { smelterBanks } from "@sequoia-leaf/factory/test/smelteryard.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { coinsText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { heardWorld } from "../outposts/calls.ts";
import { WAY } from "../outposts/clearing-way.ts";
import { S } from "../state.ts";
import { asked, ASKS, SHOWN } from "./asks.ts";

/** The towns Leaf tells: town 0 not joined by road, town 1 at 1,600 tiles, town 2 at 3,200. */
const TOWNS: Towns = { names: ["Guild Town", "Saltby", "Windhill"], ways: [null, 1_600, 3_200], orders: [] };

/** A home past tier 2's commission, told the roads, with a loading dock east of the depot sending to Saltby. Gives the dock's tile. */
function routed(): number {
  const y: Yard = create({ seed: 3, tier: 3 });
  y.towns = TOWNS;
  const [dx, dz] = y.land.depot;
  must(y, { do: "build", kind: "loading", x: dx + 4, y: dz, dir: 0 });
  must(y, { do: "send", town: 1, x: dx + 4, y: dz });
  S.world = y;
  return at(y, dx + 4, dz);
}

const NOTHING_OPEN = { picked: -1, panel: null, lists: true } as const;
const ids = (open: { picked: number; panel: string | null; lists: boolean }): string[] => asked(open).map((a) => a.id);

function showCause(picked: number) {
  const open = { picked, panel: null, lists: false };
  return asked(open)
    .find((a) => a.id === "stopped")
    ?.answer(open).show;
}

describe("the questions", () => {
  test("Show me takes the member to the machine they asked about, including one waiting for its supply", () => {
    S.world = create({ seed: 3 });
    expect(showCause(-1)).toBeNull();
    S.world = smelterBanks();
    for (const tile of [tileNear(2, 0), tileNear(-4, 0), tileNear(-2, 0)]) {
      expect(ids({ ...NOTHING_OPEN, picked: tile }).slice(0, SHOWN)).toContain("stopped");
      expect(showCause(tile)).toMatchObject({ card: tile, button: null });
    }
  });

  test("are a player's, each finishing How do I ... with a question mark: 10 or more, six shown at once", () => {
    expect(ASKS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(ASKS.map((a) => a.id)).size).toBe(ASKS.length);
    for (const a of ASKS) expect(a.ask).toMatch(/^[a-z][^?]*\?$/);
    expect(SHOWN).toBe(6);
  });

  test("a new yard is asked nothing about carts, towns or outposts it does not have", () => {
    S.world = create({ seed: 3 });
    const listed = ids(NOTHING_OPEN);
    for (const none of ["carts", "send", "wants", "full", "outpost", "feed"]) expect(listed).not.toContain(none);
    for (const some of ["coins", "power", "undo", "town"]) expect(listed).toContain(some);
  });

  test("Fika points to the commission while it is in hand, then to the map after it is finished", () => {
    const land = { ...LAND, id: "home" };
    const world = (open: boolean) => heardWorld({ outposts: [], my_outposts: { open } });
    const answer = () =>
      asked(NOTHING_OPEN)
        .find((a) => a.id === "outpost")
        ?.answer(NOTHING_OPEN);
    world(true);
    try {
      S.world = create({ land, seed: 3, tier: 3 });
      expect(answer()).toBeUndefined();
      S.world = create({ land, seed: 3, tier: 4 });
      expect(answer()?.show).toEqual({ panel: "tier" });
      expect(answer()?.lines[0]).toContain("Finish the tier 4 commission");
      world(false);
      expect(answer()).toBeUndefined();
      world(true);
      S.world = create({ land, seed: 3, tier: 5 });
      expect(answer()?.show).toEqual({ outposts: true });
    } finally {
      world(false);
    }
  });

  test("Fika still opens the map and quotes the next gate after the last commission and beyond the flat price", () => {
    const home = create({ land: { ...LAND, id: "home" }, seed: 3, tier: 9 });
    S.world = home;
    heardWorld({ outposts: [], my_outposts: { open: true } });
    try {
      for (let held = 0; held <= OUTPOST_FLAT; held++) {
        const answer = asked(NOTHING_OPEN)
          .find((a) => a.id === "outpost")
          ?.answer(NOTHING_OPEN);
        expect(answer?.show).toEqual({ outposts: true });
        expect(answer?.lines.join(" ")).toContain(coinsText(outpostPrice(held)));
        addOutpost(home, LAND, held + 1);
      }
    } finally {
      heardWorld({ outposts: [], my_outposts: { open: false } });
    }
  });

  test("a dock's card open puts the cart questions on top; the power panel open, power's", () => {
    const dock = routed();
    expect(ids({ picked: dock, panel: null, lists: true })[0]).toBe("carts");
    expect(ids({ picked: -1, panel: "power", lists: true })[0]).toBe("power");
    // Nothing open: what the yard got most recently first, the loading dock's tier before what a new yard has.
    expect(ids(NOTHING_OPEN).indexOf("carts")).toBeLessThan(ids(NOTHING_OPEN).indexOf("coins"));
  });
});

describe("the answers", () => {
  test("clearing a plot at an outpost: the way from home in five steps, each Show me in its own yard; what is asked and on the road", () => {
    const home = create({ seed: 3, tier: 7 });
    const outpost = addOutpost(home, LAND, 7);
    S.home = home;
    S.world = home;
    const answer = ASKS.find((a) => a.id === "feed")?.answer(NOTHING_OPEN);
    expect(answer?.steps?.map((s) => s.text)).toEqual([...WAY]);
    expect(answer?.steps?.map((s) => s.site)).toEqual([7, 7, null, null, 7]);
    expect(answer?.lines.slice(1)).toEqual(["No plot there is being cleared.", "Nothing is on the road to it."]);
    // At the outpost, the same way: it is the outpost the answer is about.
    S.world = outpost;
    expect(
      ASKS.find((a) => a.id === "feed")
        ?.answer(NOTHING_OPEN)
        .steps?.map((s) => s.site),
    ).toEqual([7, 7, null, null, 7]);
  });

  test("more carts: the route's next price, how often a cart would then leave, and the most its road takes, from the rules", () => {
    const dock = routed();
    const r = S.world.routes[0];
    if (!r) throw new Error("no route");
    const price = nextCart(r);
    if (price === null) throw new Error("no next cart");
    const said = ASKS.find((a) => a.id === "carts")?.answer({ picked: dock, panel: null, lists: true });
    expect(said?.lines[1]).toContain(coinsText(price));
    expect(said?.lines[1]).toContain(`every ${timeText(cartEvery(r.length, r.carts + 1))}`);
    expect(said?.lines[2]).toContain(whole(cartsMost(r.length)));
    expect(said?.show).toEqual({ card: dock, button: "Max" });
  });

  test("each is two or three short sentences, the first what to do", () => {
    const dock = routed();
    for (const open of [NOTHING_OPEN, { picked: dock, panel: null, lists: true }])
      for (const a of asked(open)) {
        const said = a.answer(open);
        expect(said.lines.length).toBeGreaterThanOrEqual(2);
        expect(said.lines.length).toBeLessThanOrEqual(3);
        for (const line of said.lines) expect(line).toMatch(/[.!]$/);
        expect(said.lines.join(" ").match(/[.!?](?=\s|$)/g)?.length ?? 0).toBeLessThanOrEqual(3);
      }
  });

  test("paying less for land: the rise in the rules' numbers, and Show me opens the cheapest plot for sale that rises", () => {
    const y = create({ seed: 3, tier: 5 });
    for (const p of y.land.plots) if (p.ring === 1) y.plots.push(p.plot);
    S.world = y;
    const said = ASKS.find((a) => a.id === "dearer")?.answer(NOTHING_OPEN);
    expect(said?.lines).toEqual([
      "Every 500,000 Coins of land you own past the first ring makes the rest 8% dearer.",
      "A dear plot raises prices more than a cheap one.",
      "So the order you buy in does not change what you pay in total.",
      "It stops at 2.152 times a plot's starting price.",
    ]);
    const shown = said?.show;
    if (!shown || !("card" in shown)) throw new Error("no card shown");
    expect(y.land.plots[y.land.plot[shown.card] ?? -1]?.id).toBe("workings");
  });

  test("sending to a town and what a town wants are shown on the map, from a loading dock with no route", () => {
    const dock = routed();
    const free = at(S.world, S.world.land.depot[0] + 4, S.world.land.depot[1] + 2);
    must(S.world, {
      do: "build",
      kind: "loading",
      x: free % S.world.land.w,
      y: Math.floor(free / S.world.land.w),
      dir: 0,
    });
    for (const id of ["send", "wants"])
      expect(ASKS.find((a) => a.id === id)?.answer({ picked: dock, panel: null, lists: true }).show).toEqual({
        send: free,
      });
  });

  test("selling for full price names what the route's town is not asking for as selling for half", () => {
    const dock = routed();
    const said = ASKS.find((a) => a.id === "full")?.answer({ picked: dock, panel: null, lists: true });
    expect(said?.lines[0]).toBe(
      "Send a town what its order wants or what it builds with: anything else sells for half.",
    );
    // Saltby has no order: everything sells at full price.
    expect(said?.lines[1]).toBe("A town with no order buys everything at full price.");
  });

  test("selling for twice the depot's price is asked only once Leaf has told what a town builds with, and names the route's town's goods", () => {
    const dock = routed();
    expect(ids({ picked: dock, panel: null, lists: true })).not.toContain("builds");
    S.world.towns = { ...TOWNS, builds: [[], [item("hull"), item("steelhull")], [item("girder")]] };
    expect(ids({ picked: dock, panel: null, lists: true })).toContain("builds");
    const said = ASKS.find((a) => a.id === "builds")?.answer({ picked: dock, panel: null, lists: true });
    expect(said?.lines).toEqual([
      "Send a town what it builds with: it buys as many as you send at twice the depot's price.",
      "Saltby builds with hull sections and steel hulls.",
    ]);
  });
});
