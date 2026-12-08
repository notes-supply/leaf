/**
 * "Send to…" and a dock's route on the page (`sends/`):
 * - the card's words: each of your other yards with the road and a cart's time there and back and
 *   "Send here", or Leaf's words why not; one join at a time;
 * - a dock's card in the rules' numbers, from a real yard (`dockView`): where it sends, the carts and
 *   how often one leaves, what is on the road; "Buy a cart" at its price with how often one would
 *   leave with it; a cart dock not joined, and which yards could send to it;
 * - a join through a stand-in Leaf, pressed on the card's own button: Leaf asked, the route joined and
 *   the card put away, or Leaf's words under it; a second press during a join starts nothing.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { FEEDING_THE_HOUSE, HANDS_AHEAD, routeActions, routeBlocks, type RouteHands } from "../kinds/route-card.ts";
import { S } from "../state.ts";
import { type Dock, sendsBody, type SendsShown } from "./card.ts";
import { dockSays, dockView } from "./docks.ts";
import type { Joining, RouteCalls, Sends, SendYard } from "./leaf.ts";
import { SendOffer } from "./offering.ts";

const SITE = 52_001;
const DOCK: Dock = { from: SITE, load: { x: 20, y: 18 }, name: "Outpost in Stonehill" };
const HOME: SendYard = { site: null, town: 0, drop: { x: 12, y: 30 }, length: 412, round: 51.6, refused: null };
const OTHER: SendYard = {
  site: 77,
  town: 3,
  drop: null,
  length: null,
  round: null,
  refused: { code: "not_joined", message: "Build a cart dock there first" },
};
const SENDS: Sends = { is: "sends", carries: 200, refused: null, yards: [HOME, OTHER] };
const nameOf = (site: number | null): string => (site === null ? "Home" : "Outpost in Kettle Ford");
const SHOWN: SendsShown = { dock: DOCK, sends: SENDS, said: null, busy: null, nameOf };
const NONE = { send: () => {}, close: () => {} };

/** The text of a part and all under it. */
const textOf = (p: unknown): string => (p instanceof Part ? `${p.textContent} ${p.kids.map(textOf).join(" ")}` : "");
/** The parts under `p` whose classes include `cls`. */
const allIn = (p: unknown, cls: string): Part[] =>
  p instanceof Part ? [...(p.className.includes(cls) ? [p] : []), ...p.kids.flatMap((k) => allIn(k, cls))] : [];

const page: { done: () => void; feed: Part } = { done: () => {}, feed: new Part("div") };
afterEach(() => page.done());
beforeEach(() => {
  page.done = aPage().done;
  const feed = Object.defineProperties(new Part("div"), {
    children: { get: (): Part[] => feed.kids },
    firstElementChild: { get: (): Part | undefined => feed.kids[0] },
  });
  page.feed = feed;
  Object.assign(document, { getElementById: (id: string) => (id === "feed" ? feed : null) });
});

describe("a loading dock's Send to… card", () => {
  test("each other yard: its name, the road and a cart's time there and back with Send here; or Leaf's words why not", () => {
    const { body } = sendsBody(SHOWN, NONE);
    const words = body.map(textOf).join(" | ");
    expect(words).toContain("A cart carries 200 things. A route costs nothing, and comes with 2 carts.");
    expect(words).toContain("Home");
    expect(words).toContain("412 tiles of road. A cart's way there and back: 52 s.");
    expect(words).toContain("Outpost in Kettle Ford");
    expect(words).toContain("Build a cart dock there first.");
    const sends = body.flatMap((b) => allIn(b, "send-here"));
    expect(sends.map((b) => b.hasAttribute("disabled"))).toEqual([false]);
  });

  test("a dock that may send nowhere, and another dock's route being joined: said, and nothing offered", () => {
    const refused = { ...SENDS, refused: { code: "not_joined", message: "That dock has a route already" } };
    const one = sendsBody({ ...SHOWN, sends: refused }, NONE);
    expect(one.foot.map(textOf).join(" ")).toContain("That dock has a route already.");
    expect(one.body.flatMap((b) => allIn(b, "send-here")).map((b) => b.hasAttribute("disabled"))).toEqual([true]);
    const other = sendsBody({ ...SHOWN, busy: { from: null, load: { x: 1, y: 1 }, name: "Home" } }, NONE);
    expect(other.foot.map(textOf).join(" ")).toContain("A route from home is being joined. One is joined at a time.");
    expect(other.body.flatMap((b) => allIn(b, "send-here")).map((b) => b.hasAttribute("disabled"))).toEqual([true]);
  });
});

/** Tiles of a yard's owned plots with nothing on or under them. */
const bare = (y: F.Yard): number[] =>
  Array.from(y.kind.keys()).filter(
    (i) =>
      y.kind[i] === F.NONE &&
      y.land.deposit[i] === F.NONE &&
      y.land.water[i] === 0 &&
      y.plots.some((p) => p === y.land.plot[i]),
  );

/** A player with an outpost: a loading dock there and a cart dock at home, joined by a route of 160 tiles; the outpost the yard you build in. */
function joined(): { y: F.Yard; load: { x: number; y: number }; drop: { x: number; y: number } } {
  const y = F.create({ seed: 3, tier: 5 });
  const land = F.create({ seed: 4, tier: 5 }).land;
  const o = F.addOutpost(y, land, SITE);
  const [tiles, homes] = [bare(o), bare(y)];
  const [load = 0, drop = 0] = [tiles[40], homes[40]];
  const build = (kind: string, i: number, w: number, site: number | null) => {
    const c = F.readCommand({
      do: "build",
      kind,
      x: i % w,
      y: Math.floor(i / w),
      dir: 0,
      tick: y.tick,
      ...(site === null ? {} : { site }),
    });
    const did = c === null ? null : F.play(y, c);
    if (did === null || "refused" in did) throw new Error(`no ${kind}: ${JSON.stringify(did)}`);
  };
  build("loading", load, o.land.w, SITE);
  build("cartdock", drop, y.land.w, null);
  expect(F.joinDocks(y, { from: SITE, load, to: null, drop }, 160)).toBeNull();
  S.world = y;
  S.site = SITE;
  return {
    y,
    load: { x: load % o.land.w, y: Math.floor(load / o.land.w) },
    drop: { x: drop % y.land.w, y: Math.floor(drop / y.land.w) },
  };
}

/** Hands that read the yard as the page does and keep what is pressed. */
function handsOn(): RouteHands & { readonly pressed: string[] } {
  const pressed: string[] = [];
  return {
    pressed,
    dockAt: dockView,
    send: (x, y) => void pressed.push(`send ${x},${y}`),
    cart: (route, price) => void pressed.push(`cart ${route} at ${price}`),
    refuse: (why) => void pressed.push(why),
  };
}

describe("a dock's card in the rules' numbers", () => {
  test("a loading dock joined: where it sends, the road, the carts and how often one leaves, what is on the road; Buy a cart at its price", () => {
    const { y, load } = joined();
    const r = y.routes[0];
    if (r === undefined) throw new Error("no route");
    for (let k = 0; k < 30; k++) F.push(r, F.WAITING, F.item("resin"));
    const hands = handsOn();
    const words = routeBlocks(load.x, load.y, true, hands)
      .map((b) => (typeof b.body === "string" ? b.body : ""))
      .join(" | ");
    expect(words).toContain("Sends to home: 160 tiles of road.");
    expect(words).toContain(
      "2 carts. A cart carries 200 things and takes 30 s there and back, standing 5 s at each end, so one leaves every 15 s.",
    );
    expect(words).toContain("On the road: 0 things. At the cart dock there, waiting to go on: 0.");
    // Its carts begin 3 minutes after the join (`CARTS_WAIT`): until then, how long until the first leaves.
    expect(words).toContain("The first cart leaves in 3 min.");
    const [another] = routeActions(load.x, load.y, true, hands);
    expect([another?.label, another?.about]).toEqual([
      "Buy a cart",
      "With another cart, one leaves every 10 s instead of every 15 s.",
    ]);
    // Short of Coins: said why, and nothing bought.
    another?.on(document.createElement("button"));
    expect(hands.pressed).toEqual(["Not enough Coins: 2,000 short"]);
  });

  test("Buy a cart with Coins enough: its own button names the route by its own name at the price shown, and once it is bought the card's numbers move", () => {
    const { y, load } = joined();
    y.till = 10_000 * F.MILLI;
    const r = y.routes[0];
    if (r === undefined) throw new Error("no route");
    const hands = handsOn();
    const [another] = routeActions(load.x, load.y, true, hands);
    expect(another?.label).toBe("Buy a cart");
    another?.on(document.createElement("button"));
    const price = F.cartPrice(F.CARTS_FIRST) ?? 0;
    expect(hands.pressed).toEqual([`cart ${r.id} at ${price}`]);
    // From the cart dock's card at home: the same route by the same name.
    const { drop } = joined();
    const route = S.home.routes[0];
    if (route === undefined) throw new Error("no route");
    S.world = S.home;
    S.site = null;
    S.home.till = 10_000 * F.MILLI;
    const atHome = handsOn();
    routeActions(drop.x, drop.y, false, atHome)[0]?.on(document.createElement("button"));
    expect(atHome.pressed).toEqual([`cart ${route.id} at ${price}`]);
    S.world = y;
    S.site = SITE;
    // Leaf's yes, as the rules make it: the card says the third cart.
    expect(F.buyCart(y, r.id, 0, price).ok).toBe(true);
    const words = routeBlocks(load.x, load.y, true, handsOn())
      .map((b) => (typeof b.body === "string" ? b.body : ""))
      .join(" | ");
    expect(words).toContain(
      "3 carts. A cart carries 200 things and takes 30 s there and back, standing 5 s at each end, so one leaves every 10 s.",
    );
  });

  test("at the most carts a route of its length may have: one leaves every 5 s, no Buy a cart, and the rules' words why", () => {
    const { y, load } = joined();
    y.till = 1e6 * F.MILLI;
    const r = y.routes[0];
    if (r === undefined) throw new Error("no route");
    // 160 tiles: with five carts a sixth still helps; with six, one leaves a stand apart.
    r.carts = 5;
    expect(routeActions(load.x, load.y, true, handsOn())[0]?.about).toBe(
      "With another cart, one leaves every 5 s instead of every 6 s.",
    );
    r.carts = F.cartsMost(r.length);
    const words = routeBlocks(load.x, load.y, true, handsOn())
      .map((b) => (typeof b.body === "string" ? b.body : ""))
      .join(" | ");
    expect(words).toContain(
      "6 carts. A cart carries 200 things and takes 30 s there and back, standing 5 s at each end, so one leaves every 5 s.",
    );
    expect(words).toContain("A route of 160 tiles has at most 6 carts: one more would wait in line.");
    expect(routeActions(load.x, load.y, true, handsOn())).toEqual([]);
  });

  test("the first cart's wait counts down on the card, and is gone once the carts have begun", () => {
    const { y, load } = joined();
    const said = (): string =>
      routeBlocks(load.x, load.y, true, handsOn())
        .map((b) => (typeof b.body === "string" ? b.body : ""))
        .join(" | ");
    y.tick += 600;
    expect(said()).toContain("The first cart leaves in 2 min.");
    y.tick += 1195;
    expect(said()).toContain("The first cart leaves in 1 s.");
    y.tick += 5;
    expect(said()).not.toContain("The first cart leaves");
  });

  test("what a dock's card shows of its route changes when a cart is bought, and not with every Coin the till gains", () => {
    const { y, load } = joined();
    const said = dockSays(load.x, load.y, true);
    y.till += 5 * F.MILLI;
    expect(dockSays(load.x, load.y, true)).toBe(said);
    const r = y.routes[0];
    if (r === undefined) throw new Error("no route");
    r.carts += 1;
    expect(dockSays(load.x, load.y, true)).not.toBe(said);
    expect(dockSays(0, 0, true)).toBe("");
  });

  test("a loading dock not joined offers Send to…; a cart dock not joined says nothing is sent there, and which yards could send", () => {
    const { y } = joined();
    y.routes = [];
    const hands = handsOn();
    const o = F.yardAt(y, SITE);
    const i = Array.from(o?.kind.keys() ?? []).find((k) => o?.kind[k] === F.LOADING) ?? 0;
    const [x, z] = [i % (o?.land.w ?? 1), Math.floor(i / (o?.land.w ?? 1))];
    expect(routeBlocks(x, z, true, hands)[0]?.body).toContain("Not sending anywhere yet.");
    expect(routeBlocks(x, z, true, hands)[1]?.body).toBe("The first cart leaves 3 minutes after you join the docks.");
    routeActions(x, z, true, hands)[0]?.on(document.createElement("button"));
    expect(hands.pressed).toEqual([`send ${x},${z}`]);
    // At home, its cart dock: the outpost has a loading dock free to send here.
    S.site = null;
    const d = Array.from(y.kind.keys()).find((k) => y.kind[k] === F.CARTDOCK) ?? 0;
    const words = routeBlocks(d % y.land.w, Math.floor(d / y.land.w), false, hands).map((b) =>
      typeof b.body === "string" ? b.body : "",
    );
    expect(words[0]).toBe("Nothing is sent here yet.");
    expect(words[1]).toContain("A loading dock free to send here stands at:");
  });
});

/** A stand-in Leaf: where the dock may send, and each join's answer in turn; every call. */
function leafOf(joins: Joining[]): RouteCalls & { readonly calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    sends: async (from) => {
      calls.push(`sends ${from}`);
      return SENDS;
    },
    join: async (ends) => {
      calls.push(`join ${ends.from} to ${ends.to} at ${ends.drop.x},${ends.drop.y}`);
      return joins.shift() ?? { is: "failed" };
    },
    buyCart: async () => ({ is: "failed" }),
  };
}

/** The card's Send here buttons on the page, as a browser presses them: nothing where one is not offered. */
const pressSend = (): void => {
  const body: unknown = document.body;
  const [b] = allIn(body, "send-here");
  if (b !== undefined && !b.hasAttribute("disabled")) b.dispatchEvent(new Event("click"));
};

/** A player with an outpost: a loading dock at home and a cart dock at the outpost against its house's west side, facing it, joined; the outpost the yard you build in. */
function intoHouse(): { y: F.Yard; o: F.Yard; dock: { x: number; y: number }; route: F.Route } {
  const y = F.create({ seed: 3, tier: 5 });
  const o = F.addOutpost(y, F.create({ seed: 4, tier: 5 }).land, SITE);
  const [dx, dz] = o.land.depot;
  const load = bare(y)[40] ?? 0;
  const play = (c: Record<string, unknown>) => {
    const read = F.readCommand({ tick: y.tick, ...c });
    const did = read === null ? null : F.play(y, read);
    if (did === null || "refused" in did) throw new Error(`refused: ${JSON.stringify(did)}`);
  };
  play({ do: "build", kind: "loading", x: load % y.land.w, y: Math.floor(load / y.land.w), dir: 0 });
  play({ do: "build", kind: "cartdock", x: dx - 2, y: dz, dir: 0, site: SITE });
  expect(F.joinDocks(y, { from: null, load, to: SITE, drop: F.at(o, dx - 2, dz) }, 160)).toBeNull();
  const route = y.routes[0];
  if (route === undefined) throw new Error("no route");
  S.world = y;
  S.site = SITE;
  return { y, o, dock: { x: dx - 2, y: dz }, route };
}

describe("a cart dock's card: which way it hands on, and what stops it", () => {
  test("at an outpost, facing its house: its way and how the house is fed; a thing the house does not take, held and named", () => {
    const { y, dock, route } = intoHouse();
    const hands = handsOn();
    const words = () =>
      routeBlocks(dock.x, dock.y, false, hands).map((b) => (typeof b.body === "string" ? b.body : ""));
    expect(words()).toContain(HANDS_AHEAD);
    expect(words()).toContain(FEEDING_THE_HOUSE);
    expect(words().some((w) => w.startsWith("Stopped"))).toBe(false);
    // No clearing is under way: the house takes nothing, so the pipe come by cart stops the dock, and what is behind it waits.
    F.push(route, F.ARRIVED, F.item("pipe"));
    F.push(route, F.ARRIVED, F.item("lantern"));
    for (let k = 0; k < 20; k++) F.step(y);
    expect(words()[0]).toBe("Stopped: the outpost house ahead does not take pipes.");
    expect(F.ringSize(route, F.ARRIVED)).toBe(1);
    // Turned away from the house, onto bare ground: nothing ahead takes it.
    const turn = F.readCommand({ do: "turn", x: dock.x, y: dock.y, dir: 2, site: SITE, tick: y.tick });
    if (turn === null) throw new Error("no turn");
    F.play(y, turn);
    expect(words()[0]).toBe(
      "Stopped: nothing stands ahead of it to take what it holds. Rotate it toward a belt, or the piece its load is for.",
    );
  });

  test("at home: its way, and nothing of a house", () => {
    const { y } = joined();
    S.site = null;
    const d = Array.from(y.kind.keys()).find((k) => y.kind[k] === F.CARTDOCK) ?? 0;
    const words = routeBlocks(d % y.land.w, Math.floor(d / y.land.w), false, handsOn()).map((b) =>
      typeof b.body === "string" ? b.body : "",
    );
    expect(words).toContain(HANDS_AHEAD);
    expect(words).not.toContain(FEEDING_THE_HOUSE);
  });
});

describe("joining a route at Send to…", () => {
  test("Send here: Leaf asked to join the dock to that yard's cart dock, the card put away, and the feed says so", async () => {
    const leaf = leafOf([{ is: "joined", route: 0, dock: { site: null, tile: 412 }, length: 412, rev: 3 }]);
    const offer = new SendOffer(leaf, nameOf);
    offer.open(DOCK);
    await Bun.sleep(1);
    pressSend();
    pressSend();
    await Bun.sleep(1);
    expect(leaf.calls).toEqual([`sends ${SITE}`, `join ${SITE} to null at 12,30`]);
    expect(offer.shown).toBeNull();
    expect(page.feed.kids.map((k) => k.textContent)).toContain(
      "The route is joined. The first cart leaves in 3 minutes.",
    );
  });

  test("refused: Leaf's words under the card, and where it may send asked again", async () => {
    const leaf = leafOf([{ is: "refused", code: "no_way", message: "No lane or road joins those two yards" }]);
    const offer = new SendOffer(leaf, nameOf);
    offer.open(DOCK);
    await Bun.sleep(1);
    pressSend();
    await Bun.sleep(1);
    expect(offer.shown?.said).toBe("No lane or road joins those two yards.");
    expect(leaf.calls.filter((c) => c.startsWith("sends"))).toHaveLength(2);
  });
});
