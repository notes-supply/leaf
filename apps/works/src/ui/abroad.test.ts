/**
 * What the country's interface says out of the gate (`abroad.ts`): whose site you are on or beside,
 * how the trap is as it is called, comes, takes you up and drives, and what Home does near your gate
 * and far from it; and that the page is told each time you cross the fence, out and in, and at no
 * other time, which is when the yard's interface steps back and returns.
 */
import { describe, expect, test } from "bun:test";

import { townNames } from "@sequoia-leaf/country";
import { addOutpost, create, NONE, type Place, type Solid, type Yard } from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";
import type { Claim } from "../figure/claims.ts";
import { gateOf } from "../figure/gate.ts";
import { HOME_WALK, lettingGo, Out, SENT_AWAY } from "../figure/out.ts";
import { CountrySolid } from "../figure/solid.ts";
import { townGate } from "../figure/square.ts";
import { fromCountry } from "../origin.ts";
import { drivingOn } from "../places.ts";
import { S, toolHooks } from "../state.ts";
import { noYard } from "../wander.ts";
import {
  barShows,
  callWords,
  homeHere,
  homeName,
  homeWords,
  landHere,
  notLive,
  siteWords,
  TOWN_GATE,
  type TrapPlace,
  trapPlace,
  trapWords,
  whereWords,
} from "./abroad.ts";

const OPEN: Solid = { version: () => 0, at: () => null };
const quillon: Claim = {
  site: 7,
  kind: "home",
  owner: "p-quillon",
  name: "Quillon",
  land: "ab12",
  gate: { x: 0, y: 0 },
};
const mine: Claim = { ...quillon, owner: "p-me", name: "Me" };
const nameless: Claim = { ...quillon, name: null };

/** A yard at tier 4 on the guild land, and the depot's door. */
const yard = (): Yard => create({ seed: 4, tier: 4 });
const doorOf = (y: Yard): Place => ({ x: y.land.depot[0] * 16 + 8, y: (y.land.depot[1] + 2) * 16 + 3 });

/** The trap's button and its tip where you stand, in one line. */
const where = (p: TrapPlace): string => {
  const w = callWords(p);
  return `${w.button} | ${w.tip}`;
};

/** Steps `me` at 60 frames a second until `done`, or `most` seconds. */
function run(me: Out, done: () => boolean, most = 20): void {
  for (let k = 0; k < most * 60 && !done(); k++) me.step(1 / 60);
}

describe("the country's interface", () => {
  test("whose site you are on or beside, in the game's words", () => {
    expect(siteWords({ claim: quillon, on: true }, "p-me")).toBe("Quillon's yard");
    expect(siteWords({ claim: quillon, on: false }, "p-me")).toBe("Beside Quillon's yard");
    // Inside their fence you are their visitor; never in your own.
    expect(siteWords({ claim: quillon, on: true }, "p-me", true)).toBe("Visiting Quillon's yard");
    expect(siteWords({ claim: { ...quillon, owner: "p-me" }, on: true }, "p-me", true)).toBe("Your yard");
    expect(siteWords({ claim: mine, on: true }, "p-me")).toBe("Your yard");
    expect(siteWords({ claim: mine, on: false }, "p-me")).toBe("Beside your yard");
    expect(siteWords({ claim: nameless, on: true }, "p-me")).toBe("A home");
    // A neighbour's yard not drawn yet says so; a site Leaf says holds no yard names no yard; your own is your yard whatever comes.
    expect(siteWords({ claim: quillon, on: true }, "p-me", false, "coming")).toBe("Quillon's yard, coming");
    expect(siteWords({ claim: quillon, on: false }, "p-me", false, "coming")).toBe("Beside Quillon's yard, coming");
    expect(siteWords({ claim: nameless, on: true }, "p-me", false, "coming")).toBe("A home, its yard coming");
    expect(siteWords({ claim: quillon, on: true }, "p-me", false, "none")).toBe("Quillon's site");
    expect(siteWords({ claim: quillon, on: false }, "p-me", false, "none")).toBe("Beside Quillon's site");
    expect(siteWords({ claim: nameless, on: false }, "p-me", false, "none")).toBe("Beside a held site");
    expect(siteWords({ claim: mine, on: true }, "p-me", false, "coming")).toBe("Your yard");
    // A neighbour's outpost is called what it is.
    const outpost: Claim = { ...quillon, kind: "outpost" };
    expect(siteWords({ claim: outpost, on: true }, "p-me")).toBe("Quillon's outpost");
    expect(siteWords({ claim: { ...outpost, name: null }, on: false }, "p-me")).toBe("Beside an outpost");
    expect(siteWords({ claim: { ...outpost, owner: "p-me" }, on: true }, "p-me")).toBe("Your yard");
    expect(siteWords(null, "p-me")).toBeNull();
    // Inside a yard whose watch gave up, the town's line says it is not live; nowhere else.
    expect(notLive({ site: 7, state: "failed" }, 7)).toBe("Not live");
    expect([
      notLive({ site: 7, state: "following" }, 7),
      notLive({ site: 7, state: "failed" }, 8),
      notLive(null, 7),
    ]).toEqual([null, null, null]);
  });

  test("the trap's button says what it does now: call it, then it comes, you get up, and in it you get down", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    me.put(me.solids.outside());
    const here = callWords(trapPlace(me));
    expect(trapWords(me)).toEqual({ button: "Call the trap", busy: false, state: null, tip: here.tip });
    me.call();
    expect(trapWords(me)).toEqual({
      button: "The trap is coming",
      busy: true,
      state: null,
      tip: "It draws up for you.",
    });
    run(me, () => me.abroad.phase === "up");
    expect(trapWords(me).button).toBe("Getting up");
    run(me, () => me.abroad.phase === "riding");
    expect(trapWords(me)).toEqual({
      button: "Get down",
      busy: false,
      state: "In the trap",
      tip: "It draws up, and you get down beside it.",
    });
    me.tap({ x: me.place.x + 200, y: me.place.y + 160 });
    run(me, () => (me.abroad.trap?.speed ?? 0) > 0, 2);
    expect(trapWords(me).state).toBe("Driving");
  });

  test("driven to a place you chose, the trap says how far is left: the length of its own way left, only ever going down, and nothing driven to a tap", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    me.put(me.solids.outside());
    me.call();
    run(me, () => me.abroad.phase === "riding");
    // Home to a place the list says is 500 tiles away, though the trap's way there is 200 tiles straight: its way is what is counted.
    const to = { x: me.place.x + 3_200, y: me.place.y };
    expect(me.home(to, 500)).toBe("drive");
    const left = (): number =>
      Number(/^([\d,]+) tiles left$/.exec(trapWords(me).state ?? "")?.[1]?.replaceAll(",", "") ?? NaN);
    run(me, () => (me.abroad.trap?.speed ?? 0) > 0, 2);
    const first = left();
    // Its way: a little longer than straight, far short of the list's 500.
    expect(first).toBeGreaterThan(180);
    expect(first).toBeLessThan(250);
    // A second on, it is less by what the trap went along its way: at most a trap's pace, never more than it was.
    run(me, () => false, 1);
    const later = left();
    expect(later).toBeLessThan(first);
    expect(first - later).toBeLessThanOrEqual(73);
    // Sent to a tap instead, how far is left cannot be known: it drives on while its new way is looked for, then on it.
    me.tap({ x: me.place.x - 800, y: me.place.y });
    expect(trapWords(me).state).toBe("Driving");
    run(me, () => me.abroad.trap?.settingOff === false && (me.abroad.trap?.speed ?? 0) > 0, 2);
    expect(trapWords(me).state).toBe("Driving");
  });

  test("driven to a place you chose a long way off, the trap says where to and about how long is left, in the words the press said", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    me.put(me.solids.outside());
    me.call();
    run(me, () => me.abroad.phase === "riding");
    // A drive the press said was 1,204 tiles of lanes and 35,802 of roads (Leaf's), about 9 minutes at 28 and 72 a second.
    const parts = { lanes: 1_204, roads: 35_802 };
    expect(me.home({ x: me.place.x + 3_200, y: me.place.y }, 37_006, "Broadfield")).toBe("drive");
    drivingOn(me.trip, { parts, drive: parts });
    run(me, () => (me.abroad.trap?.speed ?? 0) > 0, 2);
    expect(trapWords(me).state).toBe("To Broadfield: about 9 minutes left");
  });

  test("a drive the page noted nothing of says the all-road words, though another trip's drive of the same number was noted", () => {
    /** An `Out` up in the trap, set off for Broadfield 37,006 tiles off: its trip's first drive. */
    const setOff = (): Out => {
      const y = yard();
      const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
      me.put(me.solids.outside());
      me.call();
      run(me, () => me.abroad.phase === "riding");
      expect(me.home({ x: me.place.x + 3_200, y: me.place.y }, 37_006, "Broadfield")).toBe("drive");
      return me;
    };
    // The first noted as all lanes, 37,006 tiles at 28 a second: about 22 minutes.
    const first = setOff();
    const lanes = { lanes: 37_006, roads: 0 };
    drivingOn(first.trip, { parts: lanes, drive: lanes });
    run(first, () => (first.abroad.trap?.speed ?? 0) > 0, 2);
    expect(trapWords(first).state).toBe("To Broadfield: about 22 minutes left");
    const second = setOff();
    expect(second.trip.leg).toBe(first.trip.leg);
    run(second, () => (second.abroad.trap?.speed ?? 0) > 0, 2);
    // All of it road, at 72 a second.
    expect(trapWords(second).state).toBe("To Broadfield: about 9 minutes left");
  });

  test("the trap's button and its tip say what it does wherever you stand: inside a fence, on a road or a lane, on your land, on a neighbour's, in the open", () => {
    expect(where({ is: "fence", gate: "Quillon's gate" })).toBe(
      "Trap to the gate | A trap cannot come inside a fence. It waits at Quillon's gate, and you walk out to it and get up.",
    );
    expect(where({ is: "fence", gate: "your gate" })).toContain("It waits at your gate");
    expect(where({ is: "way", way: "lane" })).toBe(
      "Call the trap | It draws up beside you on the lane. Press again to get down.",
    );
    expect(where({ is: "way", way: "road" })).toBe(
      "Call the trap | It draws up beside you on the road. Press again to get down.",
    );
    expect(where({ is: "open", land: "your land" })).toBe(
      "Call the trap | It draws up beside you on your land. It is slower off the lanes and roads. Press again to get down.",
    );
    expect(where({ is: "open", land: "Quillon's land" })).toContain("beside you on Quillon's land.");
    expect(where({ is: "open", land: null })).toBe(
      "Call the trap | It draws up beside you. It is slower off the lanes and roads. Press again to get down.",
    );
  });

  test("inside your fence the button is the trap to your gate; pressed, it waits there and says so, and the button sends it away", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    expect(trapPlace(me)).toEqual({ is: "fence", gate: "your gate" });
    expect(trapWords(me).button).toBe("Trap to the gate");
    expect(me.call()).toBe("gate");
    // Where it waits is found off the frame (`figure/asking.ts`): said once it comes.
    run(me, () => me.abroad.trap !== null, 1);
    expect(me.trapWaitsAt).toBe("your gate");
    run(me, () => me.abroad.phase === "waiting");
    expect(trapWords(me)).toEqual({
      button: "Send the trap away",
      busy: false,
      state: "At your gate",
      tip: "It waits at your gate: walk to it and you get up. Press this, or walk 12 tiles away from it, and it goes.",
    });
    run(me, () => me.abroad.phase === "riding");
    expect(me.solids.inside(me.place)).toBe(false);
  });

  test("waiting at your gate, the trap's button sends it away, and pressed, the yard's line says it goes", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    // Called to your gate from inside the fence, then pressed again before you are up.
    expect(me.call()).toBe("gate");
    run(me, () => me.abroad.phase === "waiting");
    expect(trapWords(me).button).toBe("Send the trap away");
    const said: string[] = [];
    const was = toolHooks.said;
    toolHooks.said = (words) => void said.push(words);
    try {
      expect(me.call()).toBe(true);
    } finally {
      toolHooks.said = was;
    }
    // Gone, the button calls it to the gate again: you are still inside your fence.
    expect([said, trapWords(me).button]).toEqual([[SENT_AWAY], "Trap to the gate"]);
  });

  test("the bar shows out of your fence, and from the Site rung out inside it too, where it alone calls the trap; Home only where it goes anywhere", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    // Inside your own fence: no bar near in, the bar far out, and no Home on it (you are home).
    expect([barShows(me, false), barShows(me, true), homeHere(me)]).toEqual([false, true, false]);
    me.put(me.solids.outside());
    me.step(1 / 60);
    expect([barShows(me, false), barShows(me, true), homeHere(me)]).toEqual([true, true, true]);
  });

  test("inside a neighbour's fence far from home, Home and the trap's button say the trap waits at their gate and then drives you", () => {
    const y = yard();
    const them = create({ seed: 5, tier: 4 });
    const at = { x: y.land.w * 16 + 2400, y: 0 };
    const me = new Out(
      testCountry(),
      OPEN,
      () => y,
      doorOf(y),
      null,
      () => {},
      () => [{ yard: them, at }],
    );
    const g = gateOf(
      them.land,
      them.land.plots.map((p) => them.plots.includes(p.plot)),
    );
    me.put({ x: at.x + g.x, y: at.y + g.y - 48 });
    expect(homeWords(me)).toMatch(
      /^Calls the trap to the gate, walks you out to it, and drives you to your gate by the roads\. It is [\d,]+ tiles away\.$/,
    );
    expect(me.home()).toBe("drive");
    run(me, () => me.abroad.phase === "waiting");
    expect(homeWords(me)).toMatch(/^Walks you to the trap at the gate, and it drives you to your gate by the roads\./);
    expect(trapWords(me).tip).toBe(
      "It waits at the gate: walk to it and you get up, and it drives you where you chose. Press this, or walk 12 tiles away from it, and it goes.",
    );
  });

  test("Home with an outpost: its tip says it shows your places, which is what its press does", () => {
    const y = yard();
    addOutpost(y, { ...create({ seed: 5 }).land, id: "an-outpost-land" }, 701);
    const was = S.world;
    S.world = y;
    try {
      const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
      me.put({ x: me.solids.outside().x, y: me.solids.outside().y + 2_000 });
      expect(homeWords(me)).toBe(
        "Shows your places: home, then each outpost, with how far each is. Choose one to go there.",
      );
    } finally {
      S.world = was;
    }
  });

  test("Home: near your gate it walks you there; far, it calls the trap and drives you; in the trap, it drives; inside the fence, nothing", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    expect(me.home()).toBeNull();
    const gate = me.solids.outside();
    me.put({ x: gate.x + 96, y: gate.y + 96 });
    expect(homeWords(me)).toBe("Walks you to your gate. It is 8 tiles away.");
    expect(me.home()).toBe("walk");
    run(me, () => !me.abroad.figure.going);
    expect(Math.hypot(me.place.x - gate.x, me.place.y - gate.y)).toBeLessThan(4);
    me.put({ x: gate.x, y: gate.y + (HOME_WALK + 20) * 16 });
    expect(homeWords(me)).toBe("Calls the trap and drives you to your gate by the roads. It is 68 tiles away.");
    expect(me.home()).toBe("drive");
    run(me, () => me.abroad.phase === "riding");
    expect(homeWords(me).startsWith("Drives you to your gate by the roads.")).toBe(true);
    run(me, () => Math.hypot(me.place.x - gate.x, me.place.y - gate.y) < 16, 30);
    expect(Math.hypot(me.place.x - gate.x, me.place.y - gate.y)).toBeLessThan(16);
  });

  test("a pinned card stays while you stand and look; it lets go once you have gone two tiles, or the trap moves at all", () => {
    const held: { ref: string | null; at: Place | null } = { ref: null, at: null };
    const at = { x: 100, y: 100 };
    expect(lettingGo(held, "plot:0", at, false)).toBe(false);
    expect(lettingGo(held, "plot:0", { x: 116, y: 108 }, false)).toBe(false);
    expect(lettingGo(held, "plot:0", { x: 140, y: 100 }, false)).toBe(true);
    // Shut, nothing is kept: the next card is held from where you then stand.
    expect(lettingGo(held, null, { x: 140, y: 100 }, false)).toBe(false);
    expect(held.at).toBeNull();
    expect(lettingGo(held, "plot:0", { x: 140, y: 100 }, false)).toBe(false);
    expect(lettingGo(held, "plot:0", { x: 141, y: 100 }, true)).toBe(true);
  });

  test("where a card lets go from is its own: another card pinned while one is up is held from where you stand then", () => {
    const held: { ref: string | null; at: Place | null } = { ref: null, at: null };
    expect(lettingGo(held, "plot:0", { x: 100, y: 100 }, false)).toBe(false);
    expect(lettingGo(held, "plot:0", { x: 124, y: 100 }, false)).toBe(false);
    // Another sign pressed a tile and a half on: its card is held from there, not from the first's place.
    expect(lettingGo(held, "plot:1", { x: 124, y: 100 }, false)).toBe(false);
    expect(lettingGo(held, "plot:1", { x: 136, y: 100 }, false)).toBe(false);
    // Drawn again as it follows its thing, or refreshed, the same card keeps the place it was opened.
    expect(lettingGo(held, "plot:1", { x: 150, y: 100 }, false)).toBe(false);
    expect(lettingGo(held, "plot:1", { x: 160, y: 100 }, false)).toBe(true);
  });

  test("the bar carries Land out of the gate on your own site's land, and not off it or inside the fence", () => {
    const y = yard();
    const me = new Out(testCountry(), OPEN, () => y, doorOf(y));
    me.step(1 / 60);
    expect(landHere(me)).toBe(false);
    const gate = me.solids.outside();
    me.put({ x: gate.x, y: gate.y + 48 });
    me.step(1 / 60);
    expect([me.outside, me.onSite, landHere(me)]).toEqual([true, true, true]);
    me.put({ x: -200, y: gate.y });
    me.step(1 / 60);
    expect([me.outside, me.onSite, landHere(me)]).toEqual([true, false, false]);
    // Inside the site's box but off its land (round its outline, where a neighbour's box may lie): not on your site.
    const off = { x: gate.x, y: gate.y + 48 };
    const i = Math.floor(off.y / 16) * y.land.w + Math.floor(off.x / 16);
    const plot = Uint8Array.from(y.land.plot);
    plot[i] = NONE;
    const outlined: Yard = { ...y, land: { ...y.land, plot } };
    const beside = new Out(testCountry(), OPEN, () => outlined, doorOf(y));
    beside.put(off);
    beside.step(1 / 60);
    expect([beside.outside, beside.onSite, landHere(beside)]).toEqual([true, false, false]);
  });

  test("the page is told each time you cross the fence, out and back in, and at no other time", () => {
    const y = yard();
    const told: boolean[] = [];
    const me = new Out(
      testCountry(),
      OPEN,
      () => y,
      doorOf(y),
      null,
      (away) => void told.push(away),
    );
    const g = gateOf(
      y.land,
      y.land.plots.map((p) => y.plots.includes(p.plot)),
    );
    const walk = (to: Place): void => {
      me.tap(to);
      run(me, () => !me.abroad.figure.going, 30);
    };
    walk({ x: doorOf(y).x + 24, y: doorOf(y).y });
    expect(told).toEqual([]);
    walk({ x: g.x, y: g.y + 40 });
    expect([told, me.outside]).toEqual([[true], true]);
    walk({ x: g.x + 60, y: g.y + 60 });
    expect(told).toEqual([true]);
    walk(doorOf(y));
    expect([told, me.outside]).toEqual([[true, false], false]);
  });

  test("where you are, in a town with nobody's site to name: the town, and what kind of town under it; out of every town, the country", () => {
    const region = testCountry();
    const y = noYard();
    const me = new Out(region, OPEN, () => y, { x: 0, y: 0 });
    me.yardless = true;
    const on = (t: { x: number; y: number }) => {
      const at = fromCountry(t.x * 16 + 8, t.y * 16 + 40);
      me.put(at);
      return whereWords(me);
    };
    const [capital, hills] = [region.layout.towns[0], region.layout.towns.find((t) => t.kind === "hills")];
    if (capital === undefined || hills === undefined) throw new Error("no towns");
    const name = townNames(region.layout.towns).get(hills.id) ?? null;
    expect([on(capital), on(hills)]).toEqual([
      { town: "The capital", site: "Guild Town" },
      { town: "A hills town", site: name },
    ]);
    // Far out of every town's reach.
    expect(on({ x: hills.x + hills.home + 600, y: hills.y + hills.home + 600 })).toEqual({
      town: "The country",
      site: null,
    });
  });

  test("with no yard here: Home is Guild Town and takes you to its gate; at the gate the bar's first line says so; no Land", () => {
    const region = testCountry();
    const gate = townGate(region);
    if (gate === null) throw new Error("no gate");
    const y = noYard();
    const me = new Out(region, new CountrySolid(region), () => y, { x: gate.stand.x, y: gate.stand.y + 160 });
    me.yardless = true;
    expect(homeName(me)).toBe("Guild Town");
    expect(homeWords(me)).toBe("Walks you to Guild Town's gate. It is 10 tiles away.");
    expect(whereWords(me).site).not.toBe(TOWN_GATE);
    me.put(gate.stand);
    expect(whereWords(me)).toEqual({ town: "Guild Town", site: "Guild Town's gate" });
    expect(landHere(me)).toBe(false);
    me.yardless = false;
    expect(homeName(me)).toBe("Home");
    expect(homeWords(me)).toMatch(/your gate/);
  });
});
