import { describe, expect, test } from "bun:test";

import { POST_PAY, POST_RUNS } from "@sequoia-leaf/core";
import { PLACES } from "@sequoia-leaf/core/places.ts";
import { fits, yardNeeds } from "@sequoia-leaf/country";
import { shopTrail } from "@sequoia-leaf/country/city/walk.ts";
import * as F from "@sequoia-leaf/factory";
import { aPage } from "@sequoia-leaf/kit/standin.ts";
import { readWorld, type Site, STAND } from "@sequoia-leaf/world";
import { facadeBounds, REDWOOD, type Shop } from "@sequoia-leaf/world/city";
import { go, seconds } from "@sequoia-leaf/world/ride";

import {
  type Asked,
  type Board,
  type Box,
  cardOf,
  type Claims,
  coinsGiven,
  type Country,
  FIRST_HOME,
  hasRoom,
  homeFor,
  type Label,
  type LabelSize,
  labelsOf,
  type Lays,
  marksOf,
  MOVE_HERE,
  movesOn,
  type Need,
  nextCard,
  NO_FIT,
  NO_HOME_YET,
  type Placed,
  placeLabels,
  plateOf,
  PLATES_FROM,
  refusalOf,
  rideTo,
  ROOM_MARGIN,
  SEEING,
  shareOf,
  signOf,
  statusOf,
  suggestHome,
  tooSmall,
  townLabel,
} from "./card.ts";
import type { Shown } from "./country.ts";
import { doorUnder } from "./landmarks.ts";

const world = readWorld(await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text());
// Sites picked by kind and town, never by name, so the test stands on any seed's file; names come from what was picked.
const capital = world.towns.find((t) => t.kind === "capital") ?? expect.unreachable("a capital");
const town = world.towns.find((t) => t.kind !== "capital") ?? expect.unreachable("a town");
const square = capital.node;
const capitalHomes = world.sites.filter((s) => s.kind === "home" && s.town === capital.id);
const nth = (k: number): Site => capitalHomes[k] ?? expect.unreachable("three home sites in the capital");
const [homeSite, freeSite, takenSite] = [nth(0), nth(1), nth(2)];
const outpost = world.sites.find((s) => s.kind === "outpost") ?? expect.unreachable("an outpost");

/** What a new yard needs on a site (the homestead), which every home site holds; and the largest a guild yard needs today. */
const NEW_YARD = yardNeeds(null);
const LARGE = { w: 120, h: 92 };

const NONE: Claims = {
  claims: [{ site: takenSite.id, player: "bob", name: "Bob" }],
  mine: null,
  placed: false,
  settled: false,
  stood: [],
  housed: false,
  returned: [],
};
const HOME: Claims = {
  ...NONE,
  claims: [...NONE.claims, { site: homeSite.id, player: "me", name: "Me" }],
  mine: homeSite.id,
};
/** At home on its land and grown into it: neither moved nor given up. */
const SETTLED: Claims = { ...HOME, placed: true, settled: true, housed: false };
const at = (claims: Claims, picked: Country["picked"], trap: Country["trap"] = { at: square }): Country => ({
  world,
  claims,
  me: "me",
  trap,
  picked,
  now: 0,
  need: NEW_YARD,
});
const labels = (c: Country, asked?: Asked): string[] => cardOf(c, asked)?.buttons.map((b) => b.label) ?? [];

describe("what the card offers", () => {
  test("a settled map and a held site's card never size a move, a free home's card still does", () => {
    let calls = 0;
    const need = () => {
      calls++;
      return NEW_YARD;
    };
    expect(marksOf(world, HOME, need)).toEqual(marksOf(world, HOME, NEW_YARD));
    cardOf({ ...at(HOME, { site: homeSite.id }), need });
    expect(calls).toBe(0);
    expect(cardOf({ ...at(HOME, { site: freeSite.id }), need })).toEqual(cardOf(at(HOME, { site: freeSite.id })));
    expect(calls).toBe(1);
  });

  test("a free home site, to a member with no home: Go, and make it theirs", () => {
    const c = at(NONE, { site: freeSite.id });
    expect(cardOf(c)?.lines[0]).toBe("Free.");
    expect(labels(c)).toEqual(["Go", "Make this my home"]);
  });

  test("the same home and town follow a new holder and the site becoming free again", () => {
    const held = { ...NONE, claims: [...NONE.claims, { site: freeSite.id, player: "other", name: "Other" }] };
    const home = { site: freeSite.id };
    const town = { town: capital.id };
    const states = [NONE, held, NONE];
    expect(states.map((c) => labels(at(c, home)).length)).toEqual([2, 1, 2]);
    expect(states.map((c) => cardOf(at(c, town))?.town?.homes.free)).toEqual([
      capitalHomes.length - 1,
      capitalHomes.length - 2,
      capitalHomes.length - 1,
    ]);
  });

  test("a free home site, to a member with a home: moving there is asked once", () => {
    const c = at(HOME, { site: freeSite.id });
    expect(labels(c)).toEqual(["Go", "Move my home here"]);
    const asked = cardOf(c, { asking: { move: freeSite.id }, refused: null });
    expect(asked?.question).toBe(`Move your home from ${homeSite.name} to ${freeSite.name}?`);
    expect(asked?.buttons.map((b) => [b.label, b.does])).toEqual([
      ["Move", { claim: freeSite.id }],
      ["Cancel", { cancel: true }],
    ]);
  });

  test("a free home site offers Move only once the member's yard is seen to lay there, and says why where it does not", () => {
    const told = (lays: Lays) => cardOf({ ...at(HOME, { site: freeSite.id }), lays: () => lays });
    expect([told("seeing")?.lines, told("seeing")?.buttons.map((b) => b.label)]).toEqual([
      ["Free.", SEEING, expect.any(String)],
      ["Go"],
    ]);
    const why = "This site has no room for the land your yard could buy next.";
    expect([told({ refused: why })?.lines[1], told({ refused: why })?.buttons.map((b) => b.label)]).toEqual([
      why,
      ["Go"],
    ]);
    expect(told("lays")?.buttons.map((b) => b.label)).toEqual(["Go", "Move my home here"]);
  });

  test("a yard that has bought land moves where the move lays it, told what a site must hold where not; at home, no giving up", () => {
    const why = "Your yard has bought land, so it moves only to a site of 9,113 tiles or more. This one has 7,299.";
    const free = (lays: Lays) => ({ ...at(SETTLED, { site: freeSite.id }), lays: () => lays });
    expect(labels(free("lays"))).toContain("Move my home here");
    expect(cardOf(free({ refused: why }))?.lines).toContain(why);
    expect(labels(free({ refused: why }))).not.toContain("Move my home here");
    expect(labels(at(SETTLED, { site: homeSite.id }))).not.toContain("Give up this home");
  });

  test("somebody else's home, and an outpost: only Go", () => {
    expect(cardOf(at(NONE, { site: takenSite.id }))?.lines[0]).toEqual({ name: "Bob" });
    expect(labels(at(NONE, { site: takenSite.id }))).toEqual(["Go"]);
    const nameless = { ...NONE, claims: [{ site: takenSite.id, player: "bob", name: null }] };
    expect(cardOf(at(nameless, { site: takenSite.id }))?.lines[0]).toEqual({ name: null });
    expect(cardOf(at(NONE, { site: outpost.id }))?.lines[0]).toBe("Outposts come later.");
    expect(labels(at(HOME, { site: outpost.id }))).toEqual(["Go"]);
    // Somebody else's outpost says whose it is.
    const theirs = { live: true, mine: [], building: null, holder: (s: number) => (s === outpost.id ? "Bob" : null) };
    expect(cardOf({ ...at(HOME, { site: outpost.id }), outposts: theirs })?.lines[0]).toBe("Bob's outpost.");
  });

  test("their own home, with the trap at its gate: Go greyed in its place, and giving it up is asked once", () => {
    const c = at(HOME, { site: homeSite.id }, { at: homeSite.node });
    expect(cardOf(c)?.lines).toEqual(["Your home.", "Your trap is here."]);
    expect(labels(c)).toEqual(["Go", "Give up this home"]);
    expect(cardOf(c)?.buttons[0]?.off).toBeTrue();
    expect(labels(c, { asking: { giveUp: homeSite.id }, refused: null })).toEqual(["Give it up", "Cancel"]);
  });

  test("a claim refused is said in the card it was pressed in, and only there", () => {
    const refused: Asked = { asking: null, refused: { site: freeSite.id, why: "taken" } };
    expect(cardOf(at(NONE, { site: freeSite.id }), refused)?.said).toBe("Somebody took it a moment ago.");
    expect(cardOf(at(NONE, { site: takenSite.id }), refused)?.said).toBeNull();
  });

  test("a claim refused is said in Leaf's own words for each code it answers, and `failed` for any other", () => {
    const said = (status: number, body: unknown) => {
      const why = refusalOf(status, body);
      return why === null
        ? null
        : cardOf(at(NONE, { site: freeSite.id }), { asking: null, refused: { site: freeSite.id, why } })?.said;
    };
    expect(said(200, { site: freeSite.id })).toBeNull();
    expect(said(409, { code: "settled" })).toContain("50%");
    expect(said(409, { code: "too_small" })).toBe("This site cannot hold all your yard's plots.");
    expect(said(409, { code: "no_room" })).toBe("This site has no room for your yard. Choose another.");
    expect(said(409, { code: "not_placed" })).toBe("Your yard cannot be set on this site.");
    expect(said(409, { code: "not_laid" })).toBe("Leaf could not make that land just now. Try again.");
    expect(said(409, { code: "gone" })).toBe("This account was joined to another. Sign in again.");
    expect(said(429, { code: "slow_down" })).toBe("Homes are being taken fast right now. Try again in a few seconds.");
    expect(said(502, null)).toBe("Leaf did not answer. Try again.");
  });

  test("only at the square with a home, a passenger for the next town, once per run", () => {
    const picked = { town: capital.id };
    const post = { sent: [0], received: [0], riding: null };
    const here = { ...at(HOME, picked), post };
    const passenger = (c: Country) => cardOf(c)?.buttons.find((b) => "post" in b.does)?.does;
    expect(passenger({ ...at(NONE, picked), post })).toBeUndefined();
    expect(passenger({ ...here, trap: { at: homeSite.node } })).toBeUndefined();
    const walking = { ...here, traveller: { x: 43, y: 58, driving: false } };
    expect(cardOf(walking)?.town?.post).toEqual(cardOf(here)?.town?.post);
    expect(passenger(walking)).toBeUndefined();
    expect(passenger({ ...walking, onFoot: true })).toEqual({ post: { from: 0, to: 1, n: 1 } });
    expect(passenger(here)).toEqual({ post: { from: 0, to: 1, n: 1 } });
    expect(passenger({ ...here, post: { ...post, sent: [POST_RUNS] } })).toBeUndefined();
    const riding = { ...here, post: { ...post, riding: { from: 0, to: 1, n: 1, ms: 10 } } };
    expect(passenger(riding)).toBeUndefined();
    expect(cardOf(riding)?.buttons.some((b) => "follow" in b.does)).toBe(true);
  });

  test("Market keeps the shop your letter opened even when the next delivery comes in", () => {
    const atCapital = at(HOME, { town: capital.id });
    const arrival = (marks: number, received: number) =>
      cardOf({
        ...atCapital,
        post: { sent: [0], received: [received], riding: null },
        receipt: { town: 0, paid: POST_PAY, marks },
      })?.town?.post;
    expect(arrival(3, 4)).toMatchObject({ marks: 4, opened: 1 });
    expect(arrival(2, 3)).toMatchObject({ marks: 3, opened: -1 });
    // The local board hasn't heard from the cart yet. The receipt already knows about it.
    expect(arrival(3, 1)).toMatchObject({ marks: 3, opened: 1 });
  });

  test("the square can fly the new kite as soon as the receipt arrives, even after the last fare", () => {
    const place = at(HOME, { town: capital.id });
    const after = (marks: number, received: number) =>
      cardOf({
        ...place,
        post: { sent: [POST_RUNS], received: [received], riding: null },
        receipt: { town: 0, paid: POST_PAY, marks },
      })?.town?.post;
    expect(after(0, 0)).toMatchObject({ kite: null, newKite: false });
    expect(after(1, 0)).toMatchObject({ kite: { cut: "Owl", n: 1, tail: "Paper" }, newKite: true });
    expect(after(9, 8)).toMatchObject({ kite: { n: 9 }, newKite: true });
    expect(after(9, 10)).toMatchObject({ kite: { n: 10 }, newKite: false });
    expect(after(8, 9)).toMatchObject({ newKite: false });
    expect(after(9, 36)).toMatchObject({ kite: { n: 36 }, newKite: false });
    expect(after(2187, 2187)).toMatchObject({ kite: { n: 2187 }, newKite: true });
    expect(after(0, Number.MAX_SAFE_INTEGER)).toMatchObject({ kite: { n: Number.MAX_SAFE_INTEGER } });
  });

  test("a town: its free home sites of all, and Ride there, greyed where the trap is", () => {
    const homes = world.sites.filter((s) => s.town === town.id && s.kind === "home").length;
    const c = at(NONE, { town: town.id });
    expect(cardOf(c)?.town).toEqual({
      builds: expect.any(Array),
      homes: { free: homes, of: homes },
      away: rideTo(c, town.node),
      riding: false,
      order: null,
    });
    const empty = { town: world.towns.indexOf(town), order: null, next: null, filled: 0, paid: null };
    expect(cardOf({ ...c, boards: [empty] })?.town?.order).toBeNull();
    expect(cardOf(at(NONE, { town: capital.id }))?.town?.away).toBe(0);
    expect(labels(c)).toEqual(["Ride there"]);
    expect(cardOf(c)?.buttons[0]?.off).toBeUndefined();
    expect(cardOf(at(NONE, { town: capital.id }))?.buttons.map((b) => [b.label, b.off])).toEqual([
      ["Ride there", true],
    ]);
  });

  test("the map offers one journey from your feet or wheels, independent of the post carriage", () => {
    const partner = world.nodes[town.node] ?? expect.unreachable("town centre");
    const walker = { x: partner.x + 5, y: partner.y + 12, driving: false };
    const here = { ...at(SETTLED, { town: town.id }, { at: town.node }), traveller: walker };
    expect(labels(here)).toEqual(["Walk there"]);
    expect(cardOf(here)?.town?.distance).toBe("13 tiles");
    const away = { ...here, traveller: { ...walker, driving: true } };
    expect(labels(away)).toEqual(["Drive there"]);
    expect(cardOf(away)?.buttons[0]).toEqual({ label: "Drive there", does: { go: town.node }, tone: "go" });
    const home = { ...at(SETTLED, { site: homeSite.id }, { at: homeSite.node }), traveller: away.traveller };
    expect(labels(home)).toEqual(["Drive there"]);
    expect(cardOf(home)?.buttons[0]?.off).toBeUndefined();
    expect(labels({ ...home, traveller: { ...walker, yard: homeSite.id } })).toEqual(["Walk out"]);
  });

  test("before and after the depot price changes, every town quotes what a cart of that good earns there", () => {
    for (const tier of [3, 4]) {
      const yard = F.create({ tier, seed: 3 });
      for (const t of world.towns) {
        const goods = F.buildsOfKind(t.kind).map((name) => F.itemNamed(name) ?? expect.unreachable(name));
        yard.towns = { names: [t.name], ways: [1_600], orders: [], builds: [goods] };
        const offers = goods.map((item) => {
          const quote = F.buyerFor(yard, [item]) ?? expect.unreachable("no buyer");
          return { item, each: Math.round(quote.each * F.MILLI) };
        });
        expect(cardOf({ ...at(HOME, { town: t.id }), tier })?.town?.builds).toEqual(offers);
      }
    }
  });

  test("the capital card points to the same public doors as the street", () => {
    const visits = [{ label: PLACES.assembly.name, trail: shopTrail("assembly") }];
    expect(labels(at(NONE, { town: capital.id }))).toEqual(["Ride there"]);
    expect(labels({ ...at(NONE, { town: capital.id }), visits })).toEqual(["Ride there", PLACES.assembly.name]);
    expect(labels({ ...at(NONE, { town: town.id }), visits })).toEqual(["Ride there"]);
  });
  test("the door and roof of the hall lead inside, leaving the outdoor board and neighbours alone", () => {
    const place = PLACES.assembly;
    const [x, y, w, h] = place.site;
    const hall: Shop = {
      x: REDWOOD.x + x - w / 2,
      y: REDWOOD.y + y - h,
      w,
      h,
      floors: place.rooms.length,
      use: place.id,
      stage: 0,
      ward: 0,
      look: 0,
    };
    const roof = facadeBounds(hall);
    const mid = hall.x + w / 2;
    expect(doorUnder([hall], { x: mid, y: hall.y + h - 0.2 })).toBe(shopTrail(hall.use));
    expect(doorUnder([hall], { x: mid, y: roof.y + 0.5 })).toBe(shopTrail(hall.use));
    expect(doorUnder([hall], { x: mid, y: roof.y - 0.5 })).toBeUndefined();
    expect(doorUnder([hall], { x: mid + 3.875, y: hall.y + h + 3 })).toBeUndefined();
    expect(doorUnder([hall], { x: hall.x - 1, y: hall.y + h - 1 })).toBeUndefined();
  });

  const board: Board = {
    town: world.towns.indexOf(town),
    order: {
      n: 3,
      want: { pipe: 60, pot: 60 },
      target: 60,
      help: 540,
      helpGiven: 300,
      given: { pipe: 30, pot: 5 },
      members: 3,
      yours: { pipe: 10 },
      cap: { pipe: 35, pot: 35 },
      pay: 1_000,
      cartPay: 10,
    },
    next: { plank: 400 },
    filled: 2,
    paid: null,
  };

  test("a town keeps its cut of silk as the guild changes its tail", () => {
    const place = at(HOME, { town: capital.id });
    const given = (building: number, orders: number, letters: number) =>
      cardOf({
        ...place,
        post: { sent: [0], received: [letters], riding: null },
        boards: [{ ...board, town: 0, filled: 0, orderGoods: orders, built: { all: { glass: building }, yours: {} } }],
      })?.town?.post?.kite;
    expect(given(0, 0, 9)).toMatchObject({ cut: "Owl", n: 9, tail: "Paper" });
    expect(given(0, 7291, 9)).toMatchObject({ cut: "Owl", n: 18, tail: "Brass" });
    expect(given(70_000, 7291, 9)).toMatchObject({ cut: "Owl", n: 37, tail: "Glass" });
  });

  test("a town with an order: what it wants and how far along, how many gave and yours, its pay and the next, a bar; no names", () => {
    const card = cardOf({ ...at(NONE, { town: town.id }), boards: [board], many });
    expect(card?.town?.order).toMatchObject({
      n: 3,
      bar: { done: 35, of: 60 },
      members: 3,
      filled: 2,
      goods: [
        { item: "pipe", name: "pipes", given: 30, yours: 10 },
        { item: "pot", name: "pots", given: 5, yours: 0 },
      ],
      pay: 1_000,
      cartPay: 10,
      gave: 10,
      share: { now: 166, most: 583, help: 300, possible: 525 },
      next: [{ item: "plank", name: "planks" }],
    });
  });

  test("a ride tick changes the seconds and keeps the focused Next good in place until the order changes", async () => {
    const page = aPage();
    try {
      const { countryUi } = await import("./country.ts");
      const idle = (): never => expect.unreachable("no action pressed");
      const ui = countryUi(document.body, null, {
        select: idle,
        go: idle,
        claim: idle,
        giveUp: idle,
        pickup: idle,
        again: idle,
        yard: idle,
        later: idle,
        map: idle,
        frame: idle,
        told: idle,
        gift: idle,
        land: idle,
        visit: idle,
        post: idle,
        market: idle,
        follow: idle,
        send: idle,
        back: idle,
        take: idle,
        nextGate: idle,
        buildHere: idle,
        home: idle,
      });
      const ride = go(world, square, town.node, 0);
      const shown: Shown = {
        ...at(NONE, { town: town.id }, { ride }),
        boards: [board],
        many,
        view: "map",
        pick: null,
      };
      ui.draw(shown);
      const next = () => document.body.querySelector(".c-next")?.querySelector<HTMLElement>(".k-link");
      const good = next() ?? expect.unreachable("a link to the next good");
      good.focus();
      const left = Math.ceil(seconds(world, ride));
      const time = page.body.querySelectorAll("b").find((b) => b.childNodes[0]?.textContent === `${left} s`);
      if (!time) throw new Error("no travel time");
      ui.draw({ ...shown, now: 1 });
      expect(time.childNodes[0]?.textContent).toBe(`${left - 1} s`);
      expect(next()).toBe(good);
      expect(good.isConnected).toBeTrue();
      expect(document.activeElement).toBe(good);
      ui.draw({ ...shown, now: left, trap: { at: town.node } });
      expect(time.childNodes[0]?.textContent).toBe("Here");
      expect(next()).toBe(good);
      ui.draw({ ...shown, now: left, boards: [{ ...board, next: null }] });
      expect(next()).toBeUndefined();
    } finally {
      page.done();
    }
  });
});

describe("what an order pays you", () => {
  // Guild Town's order from a tester's screenshot: 1,400 Coins for 970 goods, 98 ingots given of 244 a member may.
  const order = {
    n: 1,
    want: { ingot: 390, gear: 350, hamper: 230 },
    given: { ingot: 98 },
    members: 1,
    yours: { ingot: 98 },
    cap: { ingot: 98, gear: 88, hamper: 58 },
    pay: 1_400,
  };

  test("says your share of what you gave so far and of all you may give, by the rule Leaf pays by", () => {
    expect(shareOf(order)).toEqual({ now: 141, most: 352 });
  });

  test("a member who has given nothing can see what is possible", () => {
    expect(shareOf({ ...order, given: {}, members: 0, yours: {} })).toEqual({ now: 0, most: 352 });
  });

  test("more than the cap counts no more", () => {
    expect(shareOf({ ...order, yours: { ingot: 200, gear: 88, hamper: 58 } })).toEqual({ now: 352, most: 352 });
  });
});

/** A good's name as many of it, for the tests. */
const many = (name: string): string => `${name}s`;

describe("the status line", () => {
  test("with no home it says how to get one, and offers no Go home", () => {
    expect(statusOf(at(NONE, null))).toEqual({
      text: `At ${capital.name} square. Press a free site to make it your home.`,
      goHome: null,
      goOutposts: [],
      buildAtHome: null,
    });
  });

  test("with a home elsewhere it names it, and Go home rides to its gate, greyed in its place once there", () => {
    expect(statusOf(at(HOME, null))).toEqual({
      text: `At ${capital.name} square. Your home: ${homeSite.name}, ${capital.name}.`,
      goHome: { node: homeSite.node, off: false },
      goOutposts: [],
      buildAtHome: null,
    });
    expect(statusOf(at(HOME, null, { at: homeSite.node })).goHome).toEqual({ node: homeSite.node, off: true });
  });

  test("with outposts, each is one press away as home is, greyed in its place where the trap stands", () => {
    const yours = { live: true, mine: [outpost.id], building: null, holder: () => null };
    expect(statusOf({ ...at(HOME, null), outposts: yours }).goOutposts).toEqual([
      { node: outpost.node, name: outpost.name, off: false },
    ]);
    expect(statusOf({ ...at(HOME, null, { at: outpost.node }), outposts: yours }).goOutposts).toEqual([
      { node: outpost.node, name: outpost.name, off: true },
    ]);
    // Build at home from anywhere on the map, greyed while you build at home.
    expect(statusOf({ ...at(HOME, null), outposts: yours }).buildAtHome).toEqual({ off: true });
    expect(statusOf({ ...at(HOME, null), outposts: { ...yours, building: outpost.id } }).buildAtHome).toEqual({
      off: false,
    });
  });

  test("riding, it counts the ride's own seconds down; riding home, Go home greyed", () => {
    const ride = go(world, square, homeSite.node, 0);
    const all = Math.ceil(seconds(world, ride));
    const riding = (now: number): Country => ({ ...at(HOME, null, { ride }), now });
    expect(statusOf(riding(0)).text).toBe(
      `Riding to ${homeSite.name}: ${all} seconds. Your home: ${homeSite.name}, ${capital.name}.`,
    );
    // Halfway, whatever the map makes the ride.
    const half = Math.floor(all / 2);
    expect(half).toBeGreaterThan(0);
    expect(statusOf(riding(half)).text).toStartWith(`Riding to ${homeSite.name}: ${all - half} seconds.`);
    expect(statusOf(riding(half)).goHome).toEqual({ node: homeSite.node, off: true });
    expect(statusOf(riding(all)).text).toStartWith(`At ${homeSite.name}.`);
    expect(rideTo(riding(half), homeSite.node)).toBe(all - half);
  });
});

test("the map marks every site somebody else holds, and the member's home, or every free home site while they have none", () => {
  expect(marksOf(world, HOME, NEW_YARD)).toEqual([
    { site: takenSite.id, is: "held" },
    { site: homeSite.id, is: "home" },
  ]);
  const marks = marksOf(world, NONE, NEW_YARD);
  expect(marks.filter((m) => m.is === "free").length).toBe(world.sites.filter((s) => s.kind === "home").length - 1);
  expect(marks.filter((m) => m.site === takenSite.id)).toEqual([{ site: takenSite.id, is: "held" }]);
});

test("a site's plate marks an occupied yard without putting a member’s name on the map", () => {
  expect(plateOf(takenSite, HOME)).toBe(`${takenSite.name} · Yard`);
  expect(plateOf(homeSite, HOME)).toBe(homeSite.name);
  expect(plateOf(freeSite, HOME)).toBe(freeSite.name);
});

test("a site's signpost keeps its place name on both sides of the gate", () => {
  expect(signOf(takenSite, HOME)).toBe(`${takenSite.name} · Yard`);
  expect(signOf(homeSite, HOME)).toBe(homeSite.name);
  expect(signOf(freeSite, HOME)).toBe(freeSite.name);
});

describe("a yard too large for most home sites", () => {
  const fitting = world.sites.filter((s) => s.kind === "home" && fits(s, LARGE));
  const small = world.sites.find((s) => s.kind === "home" && !fits(s, LARGE)) ?? expect.unreachable("a small site");

  test("every home site holds a new yard, and some but not all hold the largest", () => {
    expect(world.sites.filter((s) => s.kind === "home").every((s) => fits(s, NEW_YARD))).toBe(true);
    expect(fitting.length).toBeGreaterThan(0);
    expect(fitting.length).toBeLessThan(world.sites.filter((s) => s.kind === "home").length);
  });

  test("is suggested the nearest free home that holds it, and the map dims the free ones that do not", () => {
    const first = suggestHome(world, NONE, LARGE) ?? expect.unreachable("a site that holds it");
    expect(fits(first, LARGE)).toBe(true);
    const next = suggestHome(world, NONE, LARGE, new Set([first.id]));
    expect(next === undefined || fits(next, LARGE)).toBe(true);
    const marks = marksOf(world, NONE, LARGE);
    expect(marks.find((m) => m.site === small.id)?.is).toBe("small");
    expect(marks.filter((m) => m.is === "free").every((m) => fitting.some((s) => s.id === m.site))).toBe(true);
  });

  test("is neither marked free nor suggested a home its box fits but the move finds no room on (13-12)", () => {
    const first = suggestHome(world, NONE, LARGE) ?? expect.unreachable("a site that holds it");
    // The move's room, as the site-land worker measures it: none on the first home its box fits, unknown elsewhere.
    const room = (site: number): boolean | undefined => (site === first.id ? false : undefined);
    expect(marksOf(world, NONE, LARGE, room).find((m) => m.site === first.id)?.is).toBe("small");
    expect(suggestHome(world, NONE, LARGE, new Set(), room)?.id).not.toBe(first.id);
    // Till the worker answers, only the box is judged, as before.
    expect(marksOf(world, NONE, LARGE, () => undefined).find((m) => m.site === first.id)?.is).toBe("free");
  });

  test("a free home too small for it says both sizes and offers no take, first home or not", () => {
    for (const first of [true, false]) {
      const card = cardOf({ ...at(NONE, { site: small.id }), need: LARGE, first }) ?? expect.unreachable("a card");
      expect(card.lines).toContain(tooSmall(small, LARGE));
      expect(card.lines).toContain(
        `Too small for your yard. It holds a yard up to ${small.w} by ${small.h}; yours is 120 by 92.`,
      );
      expect(card.buttons.filter((b) => "claim" in b.does || "askMove" in b.does)).toEqual([]);
    }
  });
});

/** The claims with the member holding `site`, as a merge leaves a yard on no land with a site held. */
const holding = (site: Site): Claims => ({
  ...NONE,
  claims: [...NONE.claims, { site: site.id, player: "me", name: "Me" }],
  mine: site.id,
});

/** The country for a built yard that stands on no site yet. */
const homeless = (picked: Country["picked"], need: Need = NEW_YARD): Country => ({
  ...at(NONE, picked),
  homeless: true,
  need,
});

describe("a built yard that stands on no site yet", () => {
  test("a free home that fits offers to move it there, whole, or later", () => {
    const card = cardOf(homeless({ site: freeSite.id })) ?? expect.unreachable("a card");
    expect(card.lines[0]).toBe(MOVE_HERE);
    expect(card.buttons.map((b) => [b.label, b.does])).toEqual([
      ["Move my yard here", { claim: freeSite.id }],
      ["Later", { later: true }],
    ]);
  });

  test("a free home too small for it says so and offers no move; a held one offers nothing of it", () => {
    const small = world.sites.find((s) => s.kind === "home" && !fits(s, LARGE)) ?? expect.unreachable("a small site");
    const card = cardOf(homeless({ site: small.id }, LARGE)) ?? expect.unreachable("a card");
    expect(card.lines).toContain(tooSmall(small, LARGE));
    expect(card.buttons.filter((b) => "claim" in b.does)).toEqual([]);
    const held = cardOf(homeless({ site: takenSite.id })) ?? expect.unreachable("a card");
    expect(held.buttons.filter((b) => "claim" in b.does || "later" in b.does)).toEqual([]);
  });

  test("no free home that fits it: a card says so, its one button Later", () => {
    expect(homeFor(world, NONE, { w: 999, h: 999 })).toBeUndefined();
    const card = cardOf({ ...homeless(null), picked: { nowhere: true } }) ?? expect.unreachable("a card");
    expect(card.lines).toEqual([NO_FIT]);
    expect(card.buttons.map((b) => [b.label, b.does])).toEqual([["Later", { later: true }]]);
  });

  test("a refusal for a moment keeps the site; one that rules it out moves on, and the next card says why", () => {
    expect((["taken", "too_small", "no_room", "gone"] as const).every(movesOn)).toBe(true);
    expect((["slow_down", "failed", "not_placed", "settled"] as const).some(movesOn)).toBe(false);
    const card = cardOf(homeless({ site: freeSite.id }), {
      asking: null,
      refused: { site: takenSite.id, why: "taken" },
    });
    expect(card?.said).toBe(`${takenSite.name}: Somebody took it a moment ago.`);
  });

  test("a site it already holds is suggested only if it fits; else the nearest free one that does", () => {
    const small = world.sites.find((s) => s.kind === "home" && !fits(s, LARGE)) ?? expect.unreachable("a small site");
    expect(homeFor(world, holding(small), NEW_YARD)?.id).toBe(small.id);
    const instead = homeFor(world, holding(small), LARGE) ?? expect.unreachable("a site that fits");
    expect([instead.id === small.id, fits(instead, LARGE)]).toEqual([false, true]);
  });

  test("the status line says it has no home yet, and how to give it one", () => {
    expect(statusOf(homeless(null)).text).toEndWith(NO_HOME_YET);
  });
});

test("a claim told to slow down is said plainly", () => {
  expect(refusalOf(429, { code: "slow_down" })).toBe("slow_down");
});

const freeHomes = (claims: Claims): Site[] =>
  world.sites.filter((s) => s.kind === "home" && !claims.claims.some((c) => c.site === s.id));

describe("a new member's first home, with no yard yet", () => {
  const capitalMiddle = { x: capital.square.x + capital.square.w / 2, y: capital.square.y + capital.square.h / 2 };
  const far = (s: Site): number => Math.hypot(s.x + s.w / 2 - capitalMiddle.x, s.y + s.h / 2 - capitalMiddle.y);

  test("suggested: of the free homes with the smallest yard box that holds it, the nearest the capital's square", () => {
    const first = suggestHome(world, NONE, NEW_YARD) ?? expect.unreachable("a free home");
    const smallest = (s: Site): boolean => s.yard.w * s.yard.h === first.yard.w * first.yard.h;
    for (const s of freeHomes(NONE).filter(smallest)) expect(far(first)).toBeLessThanOrEqual(far(s));
    expect(first.id).not.toBe(takenSite.id);
    const next = suggestHome(world, NONE, NEW_YARD, new Set([first.id])) ?? expect.unreachable("another");
    expect(next.id).not.toBe(first.id);
    expect(far(next)).toBeGreaterThanOrEqual(far(first));
  });

  test("its card: its name, its town, the ride, its land, and one button that makes the yard there", () => {
    const site = suggestHome(world, NONE, NEW_YARD) ?? expect.unreachable("a free home");
    const card = cardOf({ ...at(NONE, { site: site.id }), first: true }) ?? expect.unreachable("a card");
    expect([card.title, card.under]).toEqual([site.name, world.towns.find((t) => t.id === site.town)?.name ?? ""]);
    expect(card.lines[0]).toBe(FIRST_HOME);
    expect(card.lines[1]).toMatch(/seconds? away\.$|Your trap is here\./);
    expect(card.land).toBe(site.id);
    expect(card.buttons.map((b) => [b.label, b.does])).toEqual([["Make my home here", { claim: site.id }]]);
  });

  test("refused, the next suggestion's card says why the last was not made", () => {
    const [last, next] = [freeSite, homeSite];
    const asked: Asked = { asking: null, refused: { site: last.id, why: "no_room" } };
    const card = cardOf({ ...at(NONE, { site: next.id }), first: true }, asked);
    expect(card?.said).toBe(`${last.name}: This site has no room for your yard. Choose another.`);
    expect(cardOf(at(NONE, { site: next.id }), asked)?.said).toBeNull();
  });

  test("a held site's card is as ever: only a free home is offered", () => {
    expect(cardOf({ ...at(NONE, { site: takenSite.id }), first: true })?.buttons).toEqual([
      { label: "Go", does: { go: takenSite.node }, tone: "go" },
    ]);
  });
});

describe("the Map's labels, best first", () => {
  const texts = (scale: number, picked: Country["picked"] = null, signs = false): string[] =>
    labelsOf(world, HOME, picked, scale, signs).map((l) => l.text);
  const towns = world.towns.map((t) => t.name);
  const homeLabel = `${homeSite.name}: your home`;

  test("the towns first, then your home: where no site is named, in two words", () => {
    for (const scale of [PLATES_FROM, 4, 7.9])
      expect(texts(scale).slice(0, towns.length + 1)).toEqual([...towns, homeLabel]);
    expect(texts(0.25)).toEqual([...towns, "Your home"]);
  });

  test("your outposts are signed as your home is, in your words, at every step", () => {
    const at = (scale: number): string[] => labelsOf(world, HOME, null, scale, false, [outpost.id]).map((l) => l.text);
    expect(at(0.25)).toEqual([...towns, "Your home", "Your outpost"]);
    expect(at(4).slice(0, towns.length + 2)).toEqual([...towns, homeLabel, `${outpost.name}: your outpost`]);
    expect(at(4).filter((t) => t === outpost.name)).toEqual([]);
    expect(signOf(outpost, HOME, [outpost.id])).toBe(outpost.name);
  });

  test("where the gate signs are drawn, they are the sites' names: no site has a label, your home included", () => {
    expect(texts(8, { site: freeSite.id }, true)).toEqual(towns);
    expect(texts(16, null, true)).not.toContain(homeLabel);
  });

  test("far out: the site picked, and nothing else of the sites", () => {
    expect(texts(0.25, { site: freeSite.id }).at(-1)).toBe(freeSite.name);
  });

  test("from the plates' step: held sites, then free ones, each carrying its kind's room", () => {
    const all = labelsOf(world, HOME, null, 4, false);
    const held = all.findIndex((l) => l.text === `${takenSite.name} · Yard`);
    const free = all.findIndex((l) => l.text === freeSite.name);
    expect(held).toBeGreaterThan(towns.length);
    expect(free).toBeGreaterThan(held);
    expect(all[held]?.room).toEqual({ tiles: takenSite.w, among: "held" });
    expect(all[free]?.room).toEqual({ tiles: freeSite.w, among: "free" });
    expect(
      labelsOf(world, HOME, { site: freeSite.id }, 4, false).find((l) => l.text === freeSite.name)?.room,
    ).toBeUndefined();
  });
});

// Ten pixels a letter, boards 12 high on posts 10 long and 2 wide, on a screen 400 by 300, world points as pixels.
const SCREEN = { w: 400, h: 300, clear: [], pxPerTile: 1 };
const lettered = ({ text }: Label): LabelSize => ({
  w: 10 * text.length,
  h: 12,
  ax: 5 * text.length,
  post: 10,
  postW: 2,
  postX: -1,
});
const asPixels = (x: number, y: number): { x: number; y: number } => ({ x, y });

const sited = (text: string, x: number, tiles: number, among: "held" | "free"): Label => ({
  text,
  x,
  y: 150,
  room: { tiles, among },
});
const place = (...given: Label[]): Placed[] => placeLabels(given, SCREEN, lettered, asPixels);

describe("placing the Map's labels", () => {
  const saltby: Label = { text: "Saltby", x: 200, y: 100 };

  test("a label is whole on the screen: its board slides inward along its post's top, its post on its foot", () => {
    expect(place({ text: "Saltby", x: 395, y: 150 })).toEqual([
      { text: "Saltby", board: [340, 128, 60, 12], post: [394, 140, 2, 10] },
    ]);
    expect(place({ text: "Saltby", x: 3, y: 150 })[0]?.board[0]).toBe(0);
    expect(place({ text: "Saltby", x: 200, y: 16 })[0]).toEqual({
      text: "Saltby",
      board: [170, 0, 60, 12],
      post: [199, 12, 2, 4],
    });
    expect(place({ text: "Saltby", x: 200, y: 5 })[0]?.post).toBeNull();
  });

  test("with its foot off the screen, a label is not drawn", () => {
    expect(place({ text: "Saltby", x: -1, y: 150 })).toEqual([]);
    expect(place({ text: "Saltby", x: 200, y: 300 })).toEqual([]);
  });

  test("a town's name is never dropped for a site's", () => {
    expect(place(saltby, { text: "Old Green: Bob", x: 210, y: 100 }).map((l) => l.text)).toEqual(["Saltby"]);
  });

  test("your home gives way by moving: below its site, then to its side, before it is dropped", () => {
    const home: Label = {
      text: "Home",
      x: 200,
      y: 100,
      otherwise: [
        { x: 200, y: 140, way: "down" },
        { x: 150, y: 120, way: "left" },
        { x: 250, y: 120, way: "right" },
      ],
    };
    expect(place(saltby, home)[1]).toEqual({ text: "Home", board: [180, 150, 40, 12], post: [199, 140, 2, 10] });
    const under: Label = { text: "Wheatley", x: 200, y: 172 };
    expect(place(saltby, under, home)[2]).toEqual({ text: "Home", board: [111, 98, 40, 12], post: [149, 110, 2, 10] });
    const sides: Label[] = [
      { text: "Westby", x: 120, y: 120 },
      { text: "Eastby", x: 280, y: 120 },
    ];
    expect(place(saltby, under, ...sides, home).map((l) => l.text)).toEqual(["Saltby", "Wheatley", "Westby", "Eastby"]);
  });

  test("a home directly below a town shortens its board and post only when needed", () => {
    const home = { text: "Your home", small: "Home", x: 200, y: 120, keep: true };
    expect(place(home)[0]?.text).toBe(home.text);
    expect(place(saltby, home)).toEqual([
      { text: saltby.text, board: [170, 78, 60, 12], post: [199, 90, 2, 10] },
      { text: home.small, board: [180, 106, 40, 12], post: [199, 118, 2, 2] },
    ]);
  });

  test("a site's name needs room for the widest of its kind: a step names every site of a kind, or none", () => {
    const free = [sited("Oak End", 60, 100, "free"), sited("Linnet Meadow", 200, 100, "free")];
    expect(place(...free)).toEqual([]);
    expect(place(...free.map((l) => sited(l.text, l.x, 160, "free"))).length).toBe(2);
    const held = sited("Old Green: Bob", 340, 100, "held");
    expect(place(held, sited("Oak End", 60, 100, "free")).map((l) => l.text)).toEqual(["Oak End"]);
  });

  test("crowded dock and outpost signs stay readable and individually pressable beside the walker", () => {
    const targets = ["Saltby", "Windhill", "Home", "High Meadow", "Green Field", "Fair Acre", "Wren Meadow"];
    const marks = targets.map((text, i) => ({ text, x: 200 + i, y: 100, keep: true, of: { site: i } }));
    const walker = [186, 98, 36, 24] as const;
    const bars = [
      [0, 0, 400, 22],
      [300, 30, 100, 45],
    ] as const;
    const placed = placeLabels(marks, { ...SCREEN, walker, clear: bars }, lettered, asPixels);
    expect(placed.map((m) => m.text)).toEqual(targets);
    const obstacles: Box[] = [walker, ...bars];
    for (const { board, post } of placed) {
      const [x, y, w, h] = board;
      expect(x >= 0 && x + w <= SCREEN.w && y >= 0 && y + h <= SCREEN.h).toBeTrue();
      for (const [a, b, c, d] of obstacles) expect(x + w <= a || a + c <= x || y + h <= b || b + d <= y).toBeTrue();
      obstacles.push(board);
      if (post) obstacles.push(post);
    }
    expect(place({ text: "Saltby", x: -1, y: 100, keep: true })).toEqual([]);
  });

  test("a town's mark a dock may send to stands on a taller post before it covers another", () => {
    const marks: Label[] = [
      { text: "Saltby", x: 200, y: 100, keep: true },
      { text: "Windhill", x: 260, y: 100, keep: true },
    ];
    expect(place(...marks)[1]).toEqual({ text: "Windhill", board: [220, 62, 80, 12], post: [259, 74, 2, 26] });
  });

  test("labels keep a gap between them, and the lower-ranked of two that come too near is dropped", () => {
    expect(place({ text: "Aa", x: 100, y: 100 }, { text: "Bb", x: 100, y: 124 }).length).toBe(1);
    expect(place({ text: "Aa", x: 100, y: 100 }, { text: "Bb", x: 100, y: 126 }).length).toBe(2);
  });
});

describe("a town's name", () => {
  test("stands above the row fronting its square's north side, clear of every roof there: the capital's hall's", () => {
    const hall = world.stands.find((s) => s.kind === "hall") ?? expect.unreachable("the capital's hall");
    const name = townLabel(world, capital);
    expect(name.x).toBeWithin(hall.x, hall.x + hall.w);
    expect(name.y).toBeLessThanOrEqual(hall.y - STAND.hall.reach);
    const [, door, , depth] = PLACES.assembly.site;
    expect(name.y).toBeLessThanOrEqual(REDWOOD.y + door - depth);
    for (const t of world.towns) {
      const q = t.square;
      const row = world.stands.filter((s) => s.x + s.w > q.x && s.x < q.x + q.w && s.y + s.h === q.y - 1);
      expect(row.length).toBeGreaterThan(0);
      for (const s of row) expect(townLabel(world, t).y).toBeLessThanOrEqual(s.y - STAND[s.kind].reach);
    }
  });
});

describe("a free site's name, by room", () => {
  test("named where its box on screen carries the name with margin each side", () => {
    expect(hasRoom(140, 144, 4)).toBeTrue();
    expect(hasRoom(140, 144, 1)).toBeFalse();
    expect(hasRoom(144 - 2 * ROOM_MARGIN, 144, 1)).toBeTrue();
    expect(hasRoom(145 - 2 * ROOM_MARGIN, 144, 1)).toBeFalse();
  });
});

describe("a founder", () => {
  const founders: Claims = {
    ...HOME,
    claims: HOME.claims.map((c) => ({ ...c, founder: true })),
  };

  test("has a home's card like anybody's: no line about being a founder", () => {
    expect(cardOf(at(founders, { site: takenSite.id }))?.lines).toEqual(
      cardOf(at(HOME, { site: takenSite.id }))?.lines,
    );
    expect(cardOf(at(founders, { site: homeSite.id }))?.lines).toEqual(cardOf(at(HOME, { site: homeSite.id }))?.lines);
  });

  test("wears a title beside their name only when chosen", () => {
    const title = { id: "founder", at: 1 } as const;
    const wearing = { ...founders, claims: founders.claims.map((c) => ({ ...c, title })) };
    expect(cardOf(at(wearing, { site: takenSite.id }))?.lines[0]).toEqual({ name: "Bob", title });
    expect(cardOf(at(founders, { site: takenSite.id }))?.lines[0]).toEqual({ name: "Bob" });
  });

  test("leaves the gift card however it is left, told once: closed, the card behind it shows; a press elsewhere keeps it", () => {
    const [gift, home, other] = [{ gift: 1000 }, { site: homeSite.id }, { site: takenSite.id }] as const;
    expect(nextCard(gift, null, home)).toEqual({ picked: home, told: "gift", shown: true });
    expect(nextCard(gift, other, home)).toEqual({ picked: other, told: "gift", shown: false });
    expect(nextCard(gift, null, null)).toEqual({ picked: null, told: "gift", shown: false });
    expect(nextCard(home, other, null)).toEqual({ picked: other, told: null, shown: false });
  });

  test("is told their gift once: its pictures, the Coins it paid, a line under each, and one button", () => {
    const card = cardOf(at(founders, { gift: 12_400 }));
    expect(card?.title).toBe("A founder's gift");
    expect(card?.lines).toEqual(["Thank you for testing Leaf."]);
    expect(card?.gift).toEqual({ banner: "Banner", trap: "Trap", coins: "12,400" });
    expect(card?.buttons).toEqual([{ label: "Thanks", does: { told: true }, tone: "yes" }]);
  });
});

describe("Works refunds", () => {
  test("explains the returned study goods on a Works refund card", () => {
    const card = cardOf(at(HOME, { refund: 56_000, equipment: true }));
    expect(card?.given).toBe(56_000);
    expect(card?.lines).toHaveLength(1);
    expect(card?.lines[0]).toContain("depot");
  });

  test("shows the returned launches with their Coins on the same card as land", () => {
    const one = cardOf(at(HOME, { refund: 1_000_000, sky: { coins: 1_000_000, launches: 1 } }));
    expect(one?.given).toBe(1_000_000);
    expect(one?.lines[0]).toContain("1 rocket launch.");
    const together = cardOf(at(HOME, { refund: 30_020_000, flat: true, sky: { coins: 30_000_000, launches: 24 } }));
    expect(together?.given).toBe(30_020_000);
    expect(together?.lines[0]).toContain("30,000,000 Coins and 24 rocket launches.");
    expect(together?.lines).toHaveLength(2);
    expect(together?.buttons).toHaveLength(1);
  });

  test("is told once: its title, the Coins paid back as a value, and one button", () => {
    const card = cardOf(at(HOME, { refund: 5_401_000 }));
    expect(card?.title).toBe("Land got cheaper");
    expect(card?.lines).toEqual([]);
    expect(card?.given).toBe(5_401_000);
    expect(coinsGiven(5_401_000)).toBe("+5,401,000 Coins");
    expect(card?.buttons).toEqual([{ label: "Thanks", does: { told: true }, tone: "yes" }]);
    expect(card?.gift).toBeUndefined();
  });

  test("shows the outpost payment alone or with the other refunds on one card", () => {
    const card = cardOf(at(HOME, { refund: 35_000, outposts: true }));
    expect(card?.given).toBe(35_000);
    expect(card?.title).toBe("Outposts got cheaper");
    expect(card?.buttons).toEqual([{ label: "Thanks", does: { told: true }, tone: "yes" }]);
    const both = cardOf(at(HOME, { refund: 90_000, outposts: true, room: true }));
    expect(both?.lines).toHaveLength(2);
    expect(both?.given).toBe(90_000);
  });

  test("paid because land stops rising at step 10, says why in one line", () => {
    const card = cardOf(at(HOME, { refund: 90_223_000, flat: true }));
    expect(card?.title).toBe("Land got cheaper");
    expect(card?.lines).toEqual([
      "Land stops rising at 2.152 times its starting price, so what you paid above that came back.",
    ]);
    expect(card?.given).toBe(90_223_000);
  });

  test("comes after a founder's gift, each told by its own kind, and the card they held back last", () => {
    const [gift, refund, home] = [{ gift: 1000 }, { refund: 5000 }, { site: homeSite.id }] as const;
    expect(nextCard(gift, null, refund)).toEqual({ picked: refund, told: "gift", shown: true });
    expect(nextCard(refund, null, home)).toEqual({ picked: home, told: "refund", shown: true });
    expect(nextCard(refund, { site: takenSite.id }, home)).toEqual({
      picked: { site: takenSite.id },
      told: "refund",
      shown: false,
    });
  });
});
