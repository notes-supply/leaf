/**
 * A card is kept by everything it prints. Its print is what it shows of the yard and the purse, as
 * plain values; the card that is up is drawn again when that differs, and the module that draws a
 * card from its print reaches no yard. So a value that changes alone (a machine's rate as power runs
 * short, the Coins a plot still needs) changes what the card is kept by.
 */
import { describe, expect, spyOn, test } from "bun:test";

import {
  ACROSS,
  addOutpost,
  ALL_GOALS,
  ALL_ITEMS,
  ALL_KINDS,
  arrivalOf,
  at,
  BELT,
  BENCH,
  build,
  CHARGED,
  create,
  DEPOT,
  direction,
  GATHERER,
  giveResearch,
  goal,
  holderOf,
  HOUSE,
  isGraded,
  isRaw,
  type Item,
  item,
  ITEM_INFO,
  kind,
  LAND,
  landFrom,
  LEAPFROG,
  litOf,
  MILL,
  MILLI,
  play,
  plotOn,
  PLOTS,
  power,
  REACTOR,
  refusal,
  reopen,
  setFirst,
  setHop,
  setMouth,
  setRecipe,
  setSort,
  setWay,
  SORTER,
  SPLITTER,
  START,
  STOP,
  STUDY,
  study,
  SWAP_EVERY,
  takeClearing,
  TOOLS,
  TUNNEL,
  turn,
  unlocked,
  unlockedBy,
  upgradePrice,
  WORKSHOP,
  type Yard,
} from "@sequoia-leaf/factory";
import { bareYard, crate, fill, put, until } from "@sequoia-leaf/factory/test/launch.ts";
import { near, tileNear, xy } from "@sequoia-leaf/factory/test/near.ts";
import { smelterBanks } from "@sequoia-leaf/factory/test/smelteryard.ts";
import { bought, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { deck } from "@sequoia-leaf/kit/card.ts";
import { pressHeld } from "@sequoia-leaf/kit/dom.ts";
import { namedIn } from "@sequoia-leaf/kit/face.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { depot } from "../kinds/depot.ts";
import { study as studyPage } from "../kinds/study.ts";
import { draws, S, tileTip } from "../state.ts";
import { cardKey, itemRef, machineRef, nodeRef, orderRef, plotRef, refreshCard, tileRef } from "./card.ts";
import { saidOf } from "./cards.ts";
import { stepCard } from "./made.ts";
import { printOf } from "./prints.ts";
import { giftRef, machineMention, stepRef, tierRef, toolRef, unlockRef } from "./refs.ts";

function purposeLinks(ref: string) {
  const p = printOf(ref);
  if ((p?.card !== "item" && p?.card !== "standing") || !p.purpose) throw Error(`No purpose for ${ref}`);
  const { what, next, mentions } = p.purpose;
  return namedIn(`${what} ${next}`, mentions).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]));
}
const useLinks = (n: Item) => purposeLinks(itemRef(n));

function causeLinks(i: number) {
  const p = printOf(tileRef(i));
  if (p?.card !== "standing" || !p.cause) throw Error(`No cause for ${i}`);
  return namedIn(p.cause.line, p.cause.mentions).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]));
}

test("the Grower follows a feeder along its edge and the splitter at its outlet, even while waiting for seed", () => {
  const y = create({ tier: 8, seed: 3 });
  S.world = y;
  const i = at(y, ...xy(3, -2));
  expect(build(y, kind("grower"), ...xy(3, -2), 0, Infinity).ok).toBe(true);
  const incoming = put(y, "belt", xy(1, -3), 0);
  const outgoing = put(y, "splitter", xy(5, -2), 0);
  const here = tileRef(i);
  const goods = [itemRef(item("crystal")), itemRef(item("feed"))] as const;
  expect(purposeLinks(here)).toEqual([...goods, tileRef(incoming), tileRef(outgoing)]);
  fill(y, i, item("feed"), 4);
  expect(causeLinks(i)).toEqual([goods[0]]);
  expect(turn(y, ...xy(1, -3), 3)).toBe(true);
  expect(purposeLinks(here)).toEqual([...goods, tileRef(outgoing)]);
});

test("the full Assembler has made its varnish and points to the belt, with neither input marked short", () => {
  S.world = smelterBanks();
  const machine = tileNear(-1, -5);
  const holder = holderOf(S.world, machine);
  expect(S.world.holders.out[holder]).toBe(item("varnish"));
  expect(S.world.holders.more[holder]).toBe(8);
  const p = printOf(tileRef(machine));
  if (p?.card !== "standing") throw Error("No Assembler");
  expect(p.flow?.parts.map(({ have }) => have)).toEqual([36, 36]);
  expect(p.flow?.waiting).toBe(false);
  expect(p.cause?.line).toBe(saidOf(p));
  expect(causeLinks(machine)).toEqual([itemRef(item("varnish")), tileRef(tileNear(-1, -3))]);
  expect(purposeLinks(tileRef(machine))).toEqual((["spirit", "oil", "varnish"] as const).map((n) => itemRef(item(n))));
});

test("the two smelters keep their purpose, but lead to different goods and to the actual neighbouring pieces", () => {
  S.world = smelterBanks();
  const west = tileNear(-4, 0);
  const east = tileNear(2, 0);
  const belt = tileNear(-2, 0);
  const feed = tileNear(2, 2);
  const mix = (["salvage", "copper", "ingot", "slag"] as const).map((n) => itemRef(item(n)));
  expect(purposeLinks(tileRef(west))).toEqual(mix);
  expect(purposeLinks(tileRef(east))).toEqual(mix);
  expect(causeLinks(west)).toEqual([itemRef(item("copper")), tileRef(belt)]);
  expect(causeLinks(belt)).toEqual([tileRef(tileNear(0, 0)), itemRef(item("slag"))]);
  expect(causeLinks(east)).toEqual([itemRef(item("salvage")), tileRef(feed)]);
  expect(purposeLinks(tileRef(feed))).toContain(tileRef(tileNear(2, 3)));
});

test("a Joiner distinguishes its three feeds, the belt it sends to and an ordinary belt", () => {
  const y = create({ tier: 7, seed: 3 });
  S.world = y;
  const i = put(y, "joiner", xy(-3, 0), 0);
  const ref = tileRef(i);
  const belt = machineRef(BELT);
  expect(purposeLinks(ref)).toEqual([belt]);
  const west = tileRef(put(y, "belt", xy(-4, 0), 0));
  const north = tileRef(put(y, "belt", xy(-3, -1), 1));
  const south = tileRef(put(y, "belt", xy(-3, 1), 3));
  const east = tileRef(put(y, "belt", xy(-2, 0), 0));
  expect(purposeLinks(ref)).toEqual([belt, south, west, north, east]);
  expect(turn(y, ...xy(-3, -1), 0)).toBe(true);
  expect(purposeLinks(ref)).toEqual([belt, south, west, east]);
  expect(turn(y, ...xy(-3, 0), 1)).toBe(true);
  y.item[i] = item("gear");
  y.prog[i] = ACROSS;
  until(y, y.tick + 20);
  expect(purposeLinks(ref)).toEqual([belt, west]);
  expect(causeLinks(i)).toContain(south);
});

test("the crate keeps the inlet and the outlet straight, including its last gear backed up on a belt", () => {
  const y = create({ tier: 7, seed: 3 });
  S.world = y;
  const gear = item("gear");
  const i = crate(y, xy(-4, 0), 0, gear, 2, true);
  const from = put(y, "belt", xy(-5, 0), 0);
  const to = put(y, "belt", xy(-3, 0), 0);
  put(y, "belt", xy(-4, -1), 0); // Passes by.
  expect(purposeLinks(tileRef(i))).toEqual([tileRef(from), tileRef(to)]);
  expect("refused" in play(y, { do: "crate", ...near(-4, 0), open: true, tick: y.tick })).toBe(false);
  until(y, 30);
  expect(printOf(tileRef(i))).toMatchObject({ count: 0, atOutlet: gear });
  expect(purposeLinks(tileRef(i))).toEqual([tileRef(from)]);
  expect(causeLinks(i)).toEqual([itemRef(gear), tileRef(to)]);
});

test("a crate drawn on release still shows the next change of its lid", async () => {
  const y = create({ tier: 7, seed: 3 });
  S.world = y;
  const ref = tileRef(crate(y, xy(-4, 0), 0, item("gear"), 1));
  const lid = (open: boolean) =>
    expect("refused" in play(y, { do: "crate", ...near(-4, 0), open, tick: y.tick })).toBe(false);
  const page = aPage();
  Object.defineProperty(globalThis, "window", { value: { innerWidth: 360 }, configurable: true });
  let open: boolean | undefined;
  const draw = spyOn(deck, "refresh").mockImplementation(() => {
    const p = printOf(ref);
    if (p?.card === "standing") open = p.open;
  });
  try {
    deck.open = { stack: [ref], pinned: true, via: "touch", at: {}, from: {}, side: false, preview: false };
    pressHeld({ pointerType: "touch", target: document.createElement("button") });
    refreshCard();
    expect(open).toBeUndefined();
    pressHeld(null);
    lid(false); // The click follows the lift, before the queued draw.
    await Bun.sleep(1);
    expect(open).toBe(false);
    lid(true);
    refreshCard();
    expect(open).toBe(true);
  } finally {
    pressHeld(null);
    deck.open = null;
    draw.mockRestore();
    Reflect.deleteProperty(globalThis, "window");
    page.done();
  }
});

test("a pylon follows the wires in both directions and switches to the remaining post when one goes", () => {
  const y = create({ tier: 1, seed: 3 });
  S.world = y;
  const first = put(y, "pylon", xy(-3, 0), 0);
  const second = put(y, "pylon", xy(-6, 0), 0);
  const end = put(y, "pylon", xy(-8, -5), 0);
  const post = (i: number) => {
    const p = printOf(tileRef(i));
    if (p?.card !== "standing" || !p.pylon) throw Error("No pylon");
    const { via, branches } = p.pylon;
    return {
      back: namedIn(saidOf(p), [via]).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref])),
      next: branches.map((b) => b.ref),
      dark: p.trouble,
    };
  };
  expect(post(second)).toEqual({ back: [tileRef(first)], next: [tileRef(end)], dark: false });
  expect(post(first).back).toEqual([tileRef(tileNear(0, 0))]);
  expect(post(end).back).toEqual([tileRef(second)]);
  expect("refused" in play(y, { do: "remove", ...near(-6, 0), tick: y.tick })).toBe(false);
  expect(post(end).back).toEqual([tileRef(first)]);
  expect("refused" in play(y, { do: "remove", ...near(-3, 0), tick: y.tick })).toBe(false);
  expect(post(end)).toMatchObject({ back: [tileRef(tileNear(0, 0))], next: [], dark: true });
});

test("the house keeps its dock, links its clearing and lists the goods just once", () => {
  const y = addOutpost(create({ tier: 7, seed: 3 }), LAND, 91001);
  S.world = y;
  const house = tileRef(at(y, ...y.land.depot));
  const dock = tileRef(put(y, "cartdock", xy(-2, 0), 0));
  const read = () => {
    const p = printOf(house);
    if (p?.card !== "standing" || !p.house) throw Error("No outpost house");
    const refs = namedIn(saidOf(p), p.inlets ?? []).parts.flatMap((part) =>
      typeof part === "string" ? [] : [part.ref],
    );
    return { refs, asks: p.house.asks };
  };
  expect(purposeLinks(house)).toEqual([machineRef(DEPOT)]);
  expect(read()).toEqual({ refs: [dock], asks: null });
  bought(y, "meadow");
  const plot = plotOn(y.land, "workings");
  expect(takeClearing(y, plot, "#1")).toBe(true);
  expect(read().refs).toEqual([plotRef(plot), dock]);
  expect(read().asks?.length).toBe(2);
  y.clearing?.filled.set(y.clearing.want);
  expect(read()).toEqual({ refs: [plotRef(plot), dock], asks: [] });
  expect(turn(y, ...xy(-2, 0), 2)).toBe(true);
  expect(read().refs).toEqual([plotRef(plot)]);
});

test("a pylon on an outpost leads back to the house", () => {
  const outpost = addOutpost(create({ tier: 7, seed: 3 }), LAND, 91001);
  S.world = outpost;
  const p = printOf(tileRef(put(outpost, "pylon", xy(-3, 0), 0)));
  if (p?.card !== "standing" || !p.pylon) throw Error("No pylon");
  expect(p.pylon.via).toEqual({ name: machineMention(HOUSE).name, ref: tileRef(at(outpost, ...outpost.land.depot)) });
  expect(namedIn(saidOf(p), [p.pylon.via]).parts).toContainEqual({ ref: p.pylon.via.ref, text: p.pylon.via.name });
});

test("a waterwheel names the plot and loses its connection when the last post goes", () => {
  const y = create({ tier: 7, seed: 3 });
  bought(y, "stream");
  S.world = y;
  const post = put(y, "pylon", xy(6, -3), 0);
  const wheel = put(y, "wheel", xy(11, -5), 0);
  const other = put(y, "wheel", xy(12, 2), 0);
  const ref = tileRef(wheel);
  const plot = plotRef(plotOn(y.land, "stream"));
  expect(purposeLinks(ref)).toEqual([plot]);
  expect(purposeLinks(tileRef(other))).toEqual([plot]);
  const p = printOf(ref);
  if (p?.card !== "standing" || !p.connection) throw Error("No wire");
  expect(p.connection.via.ref).toBe(tileRef(post));
  expect(namedIn(saidOf(p), [p.connection.via]).parts).toContainEqual({
    ref: tileRef(post),
    text: p.connection.via.name,
  });
  expect(printOf(tileRef(other))).toMatchObject({ state: "unpowered", trouble: true });
  expect(printOf(tileRef(other))).toMatchObject({ connection: null });
  expect("refused" in play(y, { do: "remove", ...near(6, -3), tick: y.tick })).toBe(false);
  expect(printOf(ref)).toMatchObject({ connection: null });
  expect(purposeLinks(ref)).toEqual([plot]);
});

test("a full Reactor points to the Generator beyond power reach until a post connects it", () => {
  const y = bareYard(32, 32, [14, 12], 10);
  S.world = y;
  const i = put(y, "reactor", [19, 14], 0);
  const g = put(y, "generator", [22, 14], 0);
  fill(y, i, item("rod"), 1);
  until(y, 150);
  const p = printOf(tileRef(i));
  if (p?.card !== "standing" || !p.rods) throw Error("No rods");
  expect(p.state).toBe("waiting");
  expect(printOf(tileRef(g))).toMatchObject({ state: "unpowered" });
  expect(
    namedIn(saidOf(p), p.rods.names).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref])),
  ).toEqual([tileRef(g)]);
  put(y, "pylon", [18, 11], 0);
  until(y, 170);
  expect(printOf(tileRef(i))).toMatchObject({ state: "giving" });
  expect(purposeLinks(tileRef(i))).toContain(tileRef(g));
});

test("a cold Generator links to its unpowered Reactor, then draws heat when a post reaches it", () => {
  const y = bareYard(32, 32, [14, 12], 10);
  S.world = y;
  const g = put(y, "generator", [19, 14], 0);
  const r = put(y, "reactor", [22, 14], 0);
  fill(y, r, item("rod"), 1);
  until(y, 10);
  const p = printOf(tileRef(g));
  if (p?.card !== "standing" || !p.heatFrom) throw Error("No heat sources");
  expect(p.state).toBe("cold");
  expect(printOf(tileRef(r))).toMatchObject({ state: "unpowered" });
  expect(namedIn(saidOf(p), p.heatFrom).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]))).toEqual([
    tileRef(r),
  ]);
  put(y, "pylon", [18, 11], 0);
  until(y, 20);
  expect(printOf(tileRef(g))).toMatchObject({ state: "giving" });
  expect(purposeLinks(tileRef(g))).toEqual([tileRef(r)]);
});

test("a Generator follows the same Reactor through a cold start and names both when another joins", () => {
  const y = create({ tier: 7, seed: 3 });
  S.world = y;
  y.done = [...y.done, goal("reactor")];
  reopen(y);
  const g = put(y, "generator", xy(-4, 2), 0);
  const ref = tileRef(g);
  expect(printOf(ref)).toMatchObject({ heatFrom: [], state: "cold" });
  const one = put(y, "reactor", xy(-4, 0), 0);
  expect(purposeLinks(ref)).toEqual([tileRef(one)]);
  fill(y, one, item("rod"), 1);
  until(y, y.tick + 20);
  expect(purposeLinks(ref)).toEqual([tileRef(one)]);
  expect(printOf(ref)).toMatchObject({ state: "giving", connection: { via: { ref: tileRef(tileNear(0, 0)) } } });
  const two = put(y, "reactor", xy(-7, 2), 1);
  const paired = printOf(ref);
  if (paired?.card !== "standing" || !paired.heatFrom) throw Error("No heat sources");
  expect(paired.heatFrom.map((m) => m.ref)).toEqual([tileRef(one), tileRef(two)]);
  expect(paired.heatFrom.map((m) => m.name)).toEqual(
    [3, 2].map((d) => `${direction(d)} ${machineMention(REACTOR).name}`),
  );
});

test("the Charger countdown keeps the card until a displayed second changes", () => {
  const y = create({ tier: 9, seed: 3 });
  S.world = y;
  const ref = tileRef(put(y, "charger", xy(2, 3), 0));
  until(y, 101);
  const key = cardKey(ref);
  until(y, 109);
  expect(cardKey(ref)).toEqual(key);
  until(y, 111);
  expect(cardKey(ref)).not.toEqual(key);
});

test("a Charger keeps the two crates distinct and follows the actual charge when its outlet backs up", () => {
  const y = create({ tier: 9, seed: 3 });
  S.world = y;
  const i = put(y, "charger", xy(2, 3), 0);
  const from = crate(y, xy(1, 3), 0, CHARGED.plain, 200);
  const to = crate(y, xy(4, 3), 0, CHARGED.gives, 0, true);
  const empty = put(y, "charger", xy(-4, 0), 0);
  const inlet = put(y, "belt", xy(-5, 0), 0);
  put(y, "belt", xy(-2, 0), 0);
  const waiting = printOf(tileRef(empty));
  if (waiting?.card !== "standing" || !waiting.launch?.charge) throw Error("No cell inlet");
  const source = waiting.cause?.mentions.find((m) => m.ref === tileRef(inlet));
  expect(source).toEqual(waiting.launch.charge.from[0]);
  expect(source?.name).not.toBe(waiting.launch.charge.to?.name);
  const held = put(y, "charger", xy(3, -3), 0);
  const belt = put(y, "belt", xy(5, -3), 0);
  fill(y, held, CHARGED.plain, 3);
  until(y, 100);
  const p = printOf(tileRef(i));
  if (p?.card !== "standing" || !p.launch?.charge) throw Error("No cell supply");
  const ends = p.launch.charge;
  expect(ends.to?.ref).toBe(tileRef(to));
  expect(ends.from[0]?.name).not.toBe(ends.to?.name);
  expect(namedIn(saidOf(p), ends.from).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]))).toEqual([
    tileRef(from),
  ]);
  const purpose = [itemRef(CHARGED.plain), itemRef(CHARGED.gives)];
  expect(purposeLinks(tileRef(i))).toEqual(purpose);
  expect(purposeLinks(tileRef(held))).toEqual(purpose);
  expect(causeLinks(held)).toEqual([itemRef(CHARGED.gives), tileRef(belt)]);
  until(y, CHARGED.beat + 1);
  expect(causeLinks(held)).toEqual([itemRef(item("charged2")), tileRef(belt)]);
});

test("the Reactor links an inlet and outlet on opposite edges and only generators sharing a side", () => {
  const y = create({ tier: 7, seed: 3 });
  S.world = y;
  y.done = [...y.done, goal("reactor")];
  reopen(y);
  const i = put(y, "reactor", xy(-4, 0), 0);
  const feed = put(y, "belt", xy(-6, 0), 0);
  const out = put(y, "belt", xy(-2, 0), 0);
  put(y, "generator", xy(-7, 2), 0);
  const gen = put(y, "generator", xy(-4, 2), 0);
  const ref = tileRef(i);
  expect(purposeLinks(ref)).toEqual([itemRef(item("rod")), tileRef(gen)]);
  const p = printOf(ref);
  if (p?.card !== "standing" || !p.rods) throw Error("No rods");
  expect(p.rods.to?.ref).toBe(tileRef(out));
  expect(p.rods.names.find((m) => m.ref === tileRef(feed))?.name).not.toBe(p.rods.to?.name);
  expect(
    namedIn(saidOf(p), p.rods.names).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref])),
  ).toEqual([itemRef(item("rod")), tileRef(feed)]);
  const other = put(y, "generator", xy(-4, -3), 0);
  const more = printOf(ref);
  if (more?.card !== "standing" || !more.rods) throw Error("No rods");
  expect(more.rods.generators.map((g) => g.ref)).toEqual([tileRef(other), tileRef(gen)]);
  expect(new Set(more.rods.generators.map((g) => g.name)).size).toBe(2);
  expect("refused" in play(y, { do: "remove", ...near(-2, 0), tick: y.tick })).toBe(false);
  put(y, "belt", xy(-2, 0), 2);
  expect(printOf(ref)).toMatchObject({ rods: { to: null } });
});

test("a cold boiler links both fuels and its inlet, and keeps the feed in reach as it starts burning", () => {
  const y = create({ tier: 7, seed: 3 });
  S.world = y;
  const post = put(y, "pylon", xy(-3, 0), 0);
  const piece = put(y, "boiler", xy(-3, 3), 0);
  const belt = put(y, "belt", xy(-4, 3), 0);
  put(y, "belt", xy(-3, 4), 0);
  const ref = tileRef(piece);
  const links = () => {
    const p = printOf(ref);
    if (p?.card !== "standing" || !p.fuelFrom) throw Error("No feeder");
    expect(p.connection?.via.ref).toBe(tileRef(post));
    return namedIn(saidOf(p), p.fuelFrom).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]));
  };
  expect(purposeLinks(ref)).toEqual([itemRef(item("deadfall")), itemRef(item("coal"))]);
  expect(printOf(ref)).toMatchObject({ state: "cold", burning: null });
  expect(links()).toEqual([tileRef(belt)]);
  fill(y, piece, item("coal"), 2);
  until(y, 20);
  expect(printOf(ref)).toMatchObject({ state: "giving", burning: { fuel: item("coal") } });
  expect(links()).toEqual([tileRef(belt)]);
});

test("a powerhouse takes fuel on either tile and finishes spirit before switching to pitch", () => {
  const y = create({ tier: 7, seed: 3 });
  S.world = y;
  put(y, "pylon", xy(-3, 0), 0);
  const fire = put(y, "powerhouse", xy(-5, -3), 0);
  const feeder = put(y, "belt", xy(-6, -2), 0);
  put(y, "belt", xy(-6, -3), 2);
  const ref = tileRef(fire);
  const pitch = item("pitch"),
    spirit = item("spirit");
  expect(purposeLinks(ref)).toEqual([itemRef(pitch), itemRef(item("creosote")), itemRef(spirit)]);
  expect(printOf(ref)).toMatchObject({ state: "cold", fuelFrom: [{ ref: tileRef(feeder) }] });
  fill(y, fire, spirit, 2);
  until(y, 8);
  fill(y, fire, pitch, 5);
  // Let the card leave its cold state while the first spirit is still alight.
  until(y, 18);
  expect(printOf(ref)).toMatchObject({ state: "giving", burning: { fuel: spirit } });
  until(y, 30);
  expect(printOf(ref)).toMatchObject({ state: "giving", burning: { fuel: pitch } });
});

/** How many words Leaf has said on the purse in these tests: each newer than the last. */
let words = 0;
/** Leaf says the member's Coins are now `coins`. */
const coinsAre = (coins: number): boolean => fromLeaf({ coins, leaf: 0, version: ++words });

/** A bench told to make tools, waiting for its planks and ingots, and `others` more benches drawing power near the depot. */
function benches(others: number): Yard {
  const y = create({ seed: 5, tier: 2 });
  build(y, BENCH, ...xy(-4, -3), 0, Infinity);
  setRecipe(y, ...xy(-4, -3), item("tool"));
  for (let k = 0; k < others; k++) build(y, BENCH, ...xy(-6 + (k % 6) * 2, 3 + Math.floor(k / 6) * 2), 0, Infinity);
  return y;
}

describe("a card", () => {
  test("the Mill shows its shortcut with a keyboard and leaves that space for rates on touch", () => {
    S.world = create({ seed: 5, tier: 2 });
    const ref = machineRef(MILL);
    const finger = S.finger;
    try {
      S.finger = false;
      const keyboard = printOf(ref);
      if (keyboard?.card !== "machine") throw new Error("Missing Mill card");
      expect(keyboard.key).toBeString();
      S.finger = true;
      expect(printOf(ref)).toEqual({ ...keyboard, key: null });
    } finally {
      S.finger = finger;
    }
  });

  test("the last lesson offers the plot on this land at its own price", () => {
    const plots = PLOTS.toReversed();
    const index = plots.findIndex((p) => p.id === "meadow");
    const meadow = plots[index];
    if (!meadow) throw new Error("Missing meadow");
    plots[index] = { ...meadow, name: "Near Field", price: 470 };
    const land = landFrom(plots);
    S.world = create({ seed: 5, tier: 1, land });
    const card = printOf(nodeRef(goal("gears")));
    expect(card?.card === "node" && card.gives.filter((u) => u.is === "plot")).toMatchObject([
      { plot: plotOn(land, "meadow"), name: "Near Field", price: 470 },
    ]);
  });

  test("of a machine is kept by what it makes a minute: power run short changes it, though nothing else on the card does", () => {
    const ref = tileRef(at(S.world, ...xy(-4, -3)));
    const enough = benches(0);
    const short = benches(8);
    expect([power(enough).pace, power(short).pace < 1]).toEqual([1, true]);
    S.world = enough;
    const before = printOf(ref);
    const key = cardKey(ref);
    // The same count of changes: only power, which the card does not name, differs.
    S.world = short;
    const after = printOf(ref);
    expect(before).toMatchObject({ line: "Waiting for planks and ingots to make tools.", perMinute: "30 /min" });
    expect(after).toMatchObject({ line: "Waiting for planks and ingots to make tools.", perMinute: "21 /min" });
    expect(cardKey(ref)).not.toBe(key);
  });

  test("an Arm follows both ends across a change of reach and a turn, even between matching belts", () => {
    const y = create({ seed: 3, tier: 5 });
    S.world = y;
    const here = xy(0, 3);
    const ref = tileRef(tileNear(0, 3));
    expect(build(y, LEAPFROG, ...here, 0, Infinity).ok).toBe(true);
    for (const x of [-4, -1, 2, 4]) expect(build(y, BELT, ...xy(x, 3), 0, Infinity).ok).toBe(true);
    const west = tileRef(tileNear(-4, 3));
    const east = tileRef(tileNear(4, 3));
    expect(purposeLinks(ref)).toEqual([tileRef(tileNear(-1, 3)), tileRef(tileNear(2, 3))]);
    expect(setHop(y, ...here, { pickup: 4, reach: 3, item: item("gear") })).toBe(true);
    expect(purposeLinks(ref)).toEqual([west, east]);
    const p = printOf(ref);
    if (p?.card !== "standing") throw Error("No Arm");
    expect(saidOf(p)).toContain(ITEM_INFO[item("gear")]?.many ?? "missing item");
    expect(turn(y, ...here, 2)).toBe(true);
    expect(purposeLinks(ref)).toEqual([east, west]);
    // The north drop is on the far edge of the depot, not its own tile.
    expect(turn(y, ...here, 3)).toBe(true);
    expect(purposeLinks(ref)).toEqual([tileRef(tileNear(0, 0))]);
  });

  test("of a splitter prints each way shut and the way it puts first, and changes when another is put first", () => {
    S.world = create({ seed: 5, tier: 5 });
    build(S.world, SPLITTER, ...xy(-4, -3), 0, Infinity);
    setWay(S.world, ...xy(-4, -3), 2, false);
    const ref = tileRef(at(S.world, ...xy(-4, -3)));
    expect(printOf(ref)).toMatchObject({ ways: { shut: [false, false, true], first: -1 } });
    const key = cardKey(ref);
    expect(setFirst(S.world, ...xy(-4, -3), 1)).toBeNull();
    expect(printOf(ref)).toMatchObject({ ways: { first: 1 } });
    expect(cardKey(ref)).not.toBe(key);
  });

  test("a splitter keeps each neighbour on its own square when the outlets turn", () => {
    const y = create({ seed: 3, tier: 7 });
    S.world = y;
    const atSplit = xy(-3, 0);
    build(y, SPLITTER, ...atSplit, 0, Infinity);
    for (const [x, z, dir] of [
      [-2, 0, 0],
      [-3, 1, 1],
      [-4, 0, 0],
      [-3, -1, 3],
    ] as const)
      expect(build(y, BELT, ...xy(x, z), dir, Infinity).ok).toBe(true);
    const ref = tileRef(at(y, ...atSplit));
    const beside = [tileNear(-2, 0), tileNear(-3, 1), tileNear(-4, 0), tileNear(-3, -1)].map((t) => ({
      ref: tileRef(t),
    }));
    expect(printOf(ref)).toMatchObject({ ways: { fed: true, beside } });
    expect(turn(y, ...atSplit, 1)).toBe(true);
    expect(printOf(ref)).toMatchObject({ ways: { fed: false, beside } });
  });

  test("a Tunnel follows both mouths, ignores a crossing and follows the turned exit", () => {
    const y = create({ seed: 5, tier: 6 });
    S.world = y;
    expect(build(y, TUNNEL, ...xy(-6, -3), 0, Infinity, { span: 2 }).ok).toBe(true);
    for (const [x, z, dir] of [
      [-7, -3, 0],
      [-4, -3, 1],
      [-3, -4, 1],
      [-2, -3, 0],
      [-3, -2, 1],
    ] as const)
      expect(build(y, BELT, ...xy(x, z), dir, Infinity).ok).toBe(true);
    const entrance = tileRef(tileNear(-6, -3));
    const exit = tileRef(tileNear(-3, -3));
    const north = tileRef(tileNear(-3, -4));
    const east = tileRef(tileNear(-2, -3));
    expect(purposeLinks(entrance)).toEqual([machineRef(BELT), tileRef(tileNear(-7, -3)), exit]);
    expect(purposeLinks(exit)).toEqual([machineRef(BELT), entrance, north, east]);
    expect(setMouth(y, ...xy(-3, -3), 3, false)).toBeNull();
    expect(purposeLinks(exit)).toEqual([machineRef(BELT), entrance, east]);
    expect(turn(y, ...xy(-3, -3), 1)).toBe(true);
    expect(purposeLinks(exit)).toEqual([machineRef(BELT), entrance, tileRef(tileNear(-3, -2))]);
  });

  test("of both tunnel mouths prints intake toggles and far exit with wide mouths, changes when toggled or turned, and is read-only while visiting", () => {
    // Without wide mouths (tier 5), neither mouth prints `mouthIn` or `farOut`.
    S.world = create({ seed: 5, tier: 5 });
    expect(build(S.world, TUNNEL, ...xy(-6, -3), 0, Infinity, { span: 2 }).ok).toBe(true);
    expect([printOf(tileRef(at(S.world, ...xy(-6, -3)))), printOf(tileRef(at(S.world, ...xy(-3, -3))))]).toMatchObject([
      { mouthIn: null, farOut: null },
      { mouthIn: null, farOut: null },
    ]);

    // With wide mouths (tier 6): way-in prints `mouthIn` (ahead shut by default), far mouth prints `farOut` with `shut`.
    S.world = create({ seed: 5, tier: 6 });
    expect(build(S.world, TUNNEL, ...xy(-6, -3), 0, Infinity, { span: 2 }).ok).toBe(true);
    const wayInRef = tileRef(at(S.world, ...xy(-6, -3)));
    const farRef = tileRef(at(S.world, ...xy(-3, -3)));
    expect(printOf(wayInRef)).toMatchObject({
      mouthIn: { dir: 0, open: [false, true, true, true] },
      farOut: null,
      visiting: false,
    });
    expect(printOf(farRef)).toMatchObject({
      mouthIn: null,
      farOut: { dir: 0, out: 0, shut: [false, false, false] },
      visiting: false,
    });

    // Toggling way-in front open and shutting left updates `mouthIn` and `cardKey`.
    const inKey = cardKey(wayInRef);
    expect(setMouth(S.world, ...xy(-6, -3), 0, true)).toBeNull();
    expect(setMouth(S.world, ...xy(-6, -3), 3, false)).toBeNull();
    expect(printOf(wayInRef)).toMatchObject({ mouthIn: { dir: 0, open: [true, false, true, true] } });
    expect(cardKey(wayInRef)).not.toBe(inKey);

    // Shutting north on far mouth updates `shut` without turning; turning north un-shuts it.
    const farKey = cardKey(farRef);
    expect(setMouth(S.world, ...xy(-3, -3), 3, false)).toBeNull();
    expect(printOf(farRef)).toMatchObject({ farOut: { dir: 0, out: 0, shut: [false, true, false] } });
    expect(cardKey(farRef)).not.toBe(farKey);
    expect(turn(S.world, ...xy(-3, -3), 3)).toBe(true);
    expect(printOf(farRef)).toMatchObject({ farOut: { dir: 0, out: 3, shut: [false, false, false] }, visiting: false });

    S.visiting = { id: "guest", name: "Visitor" };
    try {
      expect(printOf(wayInRef)).toMatchObject({ mouthIn: { dir: 0, open: [true, false, true, true] }, visiting: true });
      expect(printOf(farRef)).toMatchObject({
        farOut: { dir: 0, out: 3, shut: [false, false, false] },
        visiting: true,
      });
    } finally {
      S.visiting = null;
    }
  });

  test("of the depot is whole: the page draws the depot, though nobody builds one, so its card is not a later kind's", () => {
    S.world = create({ seed: 5, tier: 1 });
    expect(draws(DEPOT)).toBe(true);
    expect(printOf(machineRef(DEPOT))).toMatchObject({ card: "machine", later: false, gives: S.world.open.depot });
    const [x, z] = S.world.land.depot;
    expect(printOf(tileRef(at(S.world, x, z)))).toMatchObject({ machine: { later: false } });
  });

  test("of a plot is kept by exactly how many Coins it still needs", () => {
    S.world = create({ seed: 5, tier: 3 });
    const ref = plotRef(plotOn(LAND, "meadow"));
    coinsAre(280);
    const key = cardKey(ref);
    expect(printOf(ref)).toMatchObject({ state: "for sale", price: 300, short: 20 });
    coinsAre(270);
    expect(printOf(ref)).toMatchObject({ short: 30 });
    expect(cardKey(ref)).not.toBe(key);
    coinsAre(0);
  });

  test("of a side order stays that order's when the one above it is swapped, and is gone once it is swapped", () => {
    const y = create({ seed: 3, tier: 4 });
    S.world = y;
    const [above, pinned] = y.board;
    if (!above || !pinned) throw new Error("no board");
    const ref = orderRef(pinned.id);
    expect(printOf(ref)).toMatchObject({ card: "order", title: pinned.title });
    const swapped = play(y, { do: "swap", order: above.id, tick: y.tick });
    if ("refused" in swapped) throw new Error(swapped.why);
    // The pinned order is now first on the board; its card still shows it.
    expect(y.board[0]?.id).toBe(pinned.id);
    expect(printOf(ref)).toMatchObject({ card: "order", title: pinned.title });
    y.tick += SWAP_EVERY;
    const gone = play(y, { do: "swap", order: pinned.id, tick: y.tick });
    if ("refused" in gone) throw new Error(gone.why);
    expect(printOf(ref)).toBeNull();
  });

  for (const [kind, product, parts] of [
    [BENCH, "tool", ["plank", "ingot"]],
    [WORKSHOP, "lantern", ["glass", "ingot", "oil"]],
  ] as const) {
    test(`the ${product} recipe keeps its links through a stop and points to its own outlet while working`, () => {
      const y = create({ seed: 3, tier: 5 });
      S.world = y;
      const i = put(y, kind === BENCH ? "bench" : "workshop", xy(-3, 0), 0);
      const ref = tileRef(i);
      const belt = tileRef(put(y, "belt", xy(-2, 0), 0));
      expect(purposeLinks(ref)).toEqual([belt]);
      setRecipe(y, ...xy(-3, 0), item(product));
      const recipe = [...parts, product].map((n) => itemRef(item(n)));
      until(y, y.tick + 20);
      expect(purposeLinks(ref)).toEqual([...recipe, belt]);
      expect(printOf(ref)).toMatchObject({ missing: parts.map(item) });
      for (const part of parts) fill(y, i, item(part), 3);
      until(y, y.tick + 20);
      expect(printOf(ref)).toMatchObject({ state: "working" });
      expect(purposeLinks(ref)).toEqual([...recipe, belt]);
      expect(turn(y, ...xy(-3, 0), 1)).toBe(true);
      expect(purposeLinks(ref)).toEqual(recipe);
    });
  }

  test("a Mill names its input and product, and links the next piece only while it connects", () => {
    const y = staged("small");
    S.world = y;
    const mill = tileRef(tileNear(-4, -3));
    const belt = tileRef(tileNear(-3, -3));
    const links = () => purposeLinks(mill);
    const recipe = [itemRef(item("deadfall")), itemRef(item("plank"))];
    expect(links()).toEqual([...recipe, belt]);
    expect(turn(y, ...xy(-4, -3), 1)).toBe(true);
    expect(links()).toEqual(recipe);
    expect(turn(y, ...xy(-4, -3), 0)).toBe(true);
    expect(links()).toEqual([...recipe, belt]);
  });

  test("each Belt around the bend links the Mill and Depot only while the line connects them", () => {
    const y = staged("small");
    S.world = y;
    const from = tileRef(tileNear(-4, -3));
    const to = tileRef(tileNear(0, 0));
    const line = [tileNear(-3, -3), tileNear(-2, -3), tileNear(-1, -3), tileNear(-1, -2)];
    for (const i of line) expect(purposeLinks(tileRef(i))).toEqual([from, to]);
    const rotate = (dx: number, dy: number, dir: 0 | 1) =>
      expect("refused" in play(y, { do: "turn", ...near(dx, dy), dir, tick: y.tick })).toBe(false);
    rotate(-4, -3, 1);
    for (const i of line) expect(purposeLinks(tileRef(i))).toEqual([to]);
    rotate(-4, -3, 0);
    rotate(-1, -2, 0);
    for (const i of line) expect(purposeLinks(tileRef(i))).toEqual([from]);
  });

  test("a side line joining the lesson's belts shares their destination, not their Mill", () => {
    const y = staged("small");
    S.world = y;
    expect(build(y, BELT, ...xy(-2, -4), 1, Infinity).ok).toBe(true);
    expect(purposeLinks(tileRef(tileNear(-2, -4)))).toEqual([tileRef(tileNear(0, 0))]);
  });

  test("pinning the belt hides the lesson at once, but never a refusal", () => {
    const belt = tileRef(tileNear(-3, -3));
    S.nudge = { id: "bench", text: "Next lesson", x: 1, y: 1, tool: null, lasting: true };
    try {
      expect(tileTip()?.text).toBe(S.nudge.text);
      deck.open = { stack: [belt], pinned: true, via: "touch", at: {}, from: {}, side: false, preview: false };
      expect(tileTip()).toBeNull();
      S.pointed = { x: 1, y: 1, text: "No room", until: S.t + 1 };
      expect(tileTip()?.text).toBe(S.pointed.text);
      S.pointed = null;
      deck.open = null;
      expect(tileTip()?.text).toBe(S.nudge.text);
    } finally {
      deck.open = S.pointed = S.nudge = null;
    }
  });

  test("of a mill where power does not reach draws its recipe at 0 a minute, short of power, as its line says", () => {
    const y = create({ seed: 5, tier: 2 });
    const lit = litOf(y);
    const dark = y.kind.findIndex(
      (_, i) => lit[i] === 0 && refusal(y, MILL, i % y.land.w, Math.floor(i / y.land.w), Infinity) === null,
    );
    const [x, z] = [dark % y.land.w, Math.floor(dark / y.land.w)];
    build(y, MILL, x, z, 0, Infinity);
    setRecipe(y, x, z, item("plank"));
    S.world = y;
    expect(printOf(tileRef(dark))).toMatchObject({
      line: "No power here. Place a pylon near it.",
      purpose: { mentions: expect.arrayContaining([expect.objectContaining({ ref: itemRef(item("plank")) })]) },
      perMinute: "0 /min",
      flow: { out: item("plank"), perMinute: 0, slow: true },
    });
  });

  test("each placed Gatherer leads from its deposit and plot to the good and machine that use it", () => {
    const y = staged("small");
    S.world = y;
    for (const [i, raw, product] of [
      [tileNear(-5, -3), item("deadfall"), item("plank")],
      [tileNear(6, -4), item("ore"), item("ingot")],
      [tileNear(-6, 3), item("stone"), item("brick")],
    ] as const) {
      const p = printOf(tileRef(i));
      const plot = y.land.plots[y.land.plot[i] ?? -1];
      if (p?.card !== "standing" || !p.purpose || !plot) throw Error("No Gatherer on the lesson line");
      const { what, next, mentions } = p.purpose;
      const links = (s: string) =>
        namedIn(s, mentions).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]));
      expect(links(what)).toEqual([itemRef(raw), plotRef(plot.plot)]);
      expect(links(next)).toEqual([itemRef(product), machineRef(MILL)]);
    }
  });

  test("of a gatherer where power does not reach says it gathers 0 a minute", () => {
    const y = create({ seed: 5, tier: 2 });
    const lit = litOf(y);
    const dark = y.kind.findIndex(
      (_, i) => lit[i] === 0 && refusal(y, GATHERER, i % y.land.w, Math.floor(i / y.land.w), Infinity) === null,
    );
    build(y, GATHERER, dark % y.land.w, Math.floor(dark / y.land.w), 0, Infinity);
    S.world = y;
    expect(printOf(tileRef(dark))).toMatchObject({
      perMinute: "0 /min",
      trouble: true,
      purpose: { item: y.land.deposit[dark] },
    });
  });

  test("prints plain values only, read back as they are: every card of a yard with a piece of each kind it can stand", () => {
    const y = create({ seed: 5, tier: 4 });
    ALL_KINDS.forEach((k, n) => build(y, k, 17 + (n % 7) * 2, 13 + Math.floor(n / 7) * 2, 0, Infinity));
    S.world = y;
    const refs = [
      // Every tile: what stands on it, the stream, a redwood, or nothing.
      ...Array.from({ length: y.kind.length }, (_, i) => tileRef(i)),
      ...ALL_ITEMS.map(itemRef),
      ...ALL_KINDS.map((k, n) => machineRef(k, n)),
      ...y.land.plots.map((p) => plotRef(p.plot)),
      ...ALL_GOALS.map(nodeRef),
      orderRef("story"),
      ...y.board.map((o) => orderRef(o.id)),
      // A kind at each grade above the first, and everything a new yard has or a goal unlocks or leaves.
      ...ALL_KINDS.filter(isGraded).flatMap((k) => [machineRef(k, 2), machineRef(k, 3)]),
      ...[...unlocked(START, LAND), ...ALL_GOALS.flatMap((g) => unlockedBy(g, LAND))].map(unlockRef),
      ...TOOLS.map(toolRef),
      ...[0, 1, 2, 3, 4].map(tierRef),
      ...ALL_GOALS.map(giftRef),
    ];
    let printed = 0;
    for (const ref of refs) {
      const p = printOf(ref);
      if (p === null) continue;
      printed++;
      expect(JSON.parse(JSON.stringify(p))).toEqual(p);
    }
    expect(printed).toBeGreaterThan(100);
  });
});

/** A yard of a tier with a belt near the depot, and a bench told to make hampers where the yard may make them, and tools before. */
function counted(tier: number): Yard {
  const y = create({ seed: 5, tier });
  build(y, BENCH, ...xy(-4, -3), 0, Infinity);
  setRecipe(y, ...xy(-4, -3), item(tier >= 2 ? "hamper" : "tool"));
  build(y, BELT, ...xy(-2, -3), 0, Infinity);
  return y;
}

describe("the cards of tiers 2 and 3", () => {
  test("draw a machine's recipe, and count it a minute only from the first recipe that takes more than 1 of a part", () => {
    S.world = counted(1);
    // Tools from a plank and an ingot, one of each: the parts and what it holds, and no numbers a minute.
    expect(printOf(tileRef(at(S.world, ...xy(-4, -3))))).toMatchObject({
      numbers: [],
      perMinute: "30 /min",
      flow: {
        out: item("tool"),
        perMinute: 30,
        slow: false,
        waiting: true,
        parts: [
          { item: item("plank"), need: 1, have: 0, perMinute: null, by: null },
          { item: item("ingot"), need: 1, have: 0, perMinute: null, by: null },
        ],
      },
    });
    expect(printOf(tileRef(at(S.world, ...xy(-2, -3))))).toMatchObject({
      numbers: [],
      flow: null,
      machine: { numbers: [] },
    });
    for (const k of ALL_KINDS) expect(printOf(machineRef(k))).toMatchObject({ numbers: [], graded: false, grade: 1 });
    S.world = counted(2);
    // What it makes, and what it needs of each part with how many mills that is: from the rules' planner.
    expect(printOf(tileRef(at(S.world, ...xy(-4, -3))))).toMatchObject({
      numbers: [],
      flow: {
        out: item("hamper"),
        perMinute: 30,
        parts: [
          { item: item("plank"), need: 2, perMinute: 60, by: { kind: MILL, count: 1.2, top: null } },
          { item: item("pot"), need: 1, perMinute: 30, by: { kind: MILL, count: 0.6, top: null } },
        ],
      },
    });
    // What a belt carries a minute is its pace, on the card (`paceOf`), not a sentence too.
    expect(printOf(machineRef(BELT))).toMatchObject({ numbers: [] });
    // Once the yard may build mills higher, each part says how many that is at the highest grade too;
    // and a piece of the second grade counts its own.
    const y = counted(4);
    build(y, BENCH, ...xy(-4, -1), 0, Infinity, { grade: 2 });
    setRecipe(y, ...xy(-4, -1), item("hamper"));
    build(y, BELT, ...xy(-2, -1), 0, Infinity, { grade: 2 });
    build(y, STUDY, ...xy(0, -3), 0, Infinity);
    S.world = y;
    expect(printOf(tileRef(at(y, ...xy(-4, -3))))).toMatchObject({
      flow: {
        perMinute: 30,
        parts: [
          { perMinute: 60, by: { kind: MILL, count: 1.2, top: { grade: 2, count: 0.8 } } },
          { perMinute: 30, by: { kind: MILL, count: 0.6, top: { grade: 2, count: 0.4 } } },
        ],
      },
    });
    expect(printOf(tileRef(at(y, ...xy(-4, -1))))).toMatchObject({
      flow: {
        perMinute: 45,
        parts: [
          { perMinute: 90, by: { count: 1.8, top: { count: 1.2 } } },
          { perMinute: 45, by: { count: 0.9, top: { count: 0.6 } } },
        ],
      },
    });
    // A belt's and a Study's numbers a minute are their paces, on the card; a sentence only while power is short.
    expect(printOf(tileRef(at(y, ...xy(-2, -1))))).toMatchObject({ numbers: [] });
    expect(printOf(tileRef(at(y, ...xy(0, -3))))).toMatchObject({ numbers: [], flow: null });
  });

  test("name a kind by its grade once the yard may build it higher, and offer to raise a piece for what the rules ask", () => {
    // Tier 1 has no second grade yet: a belt is a belt, with nothing to raise it to.
    S.world = counted(1);
    const belt = tileRef(at(S.world, ...xy(-2, -3)));
    expect(printOf(belt)).toMatchObject({ raise: null, machine: { grade: 1, graded: false } });
    // Grade II costs 2, less the 1 of a belt to hand, as setting one down charges and its button says.
    expect(printOf(machineRef(BELT, 2))).toMatchObject({
      grade: 2,
      graded: true,
      lock: expect.stringContaining("Planks for Lines II"),
      price: 1,
      spare: 0,
    });
    S.world = counted(2);
    // The same price a marked area would be raised for; and the Coins to hand say whether they cover it.
    const cost = upgradePrice(S.world, [at(S.world, ...xy(-2, -3))]);
    coinsAre(cost - 1);
    const short = cardKey(belt);
    expect(printOf(belt)).toMatchObject({ raise: { to: 2, cost, enough: false }, machine: { grade: 1, graded: true } });
    coinsAre(cost);
    expect(printOf(belt)).toMatchObject({ raise: { to: 2, cost, enough: true } });
    expect(cardKey(belt)).not.toBe(short);
    expect(printOf(machineRef(BELT, 2))).toMatchObject({ grade: 2, lock: null, numbers: [] });
    // A bench has one grade until research gives it another: plain "Bench", and nothing to raise.
    expect(printOf(tileRef(at(S.world, ...xy(-4, -3))))).toMatchObject({ raise: null, machine: { graded: false } });
    coinsAre(0);
  });

  test("a Cart stop leads to its own depot and only the lines that feed it", () => {
    const y = create({ seed: 5, tier: 4 });
    S.world = y;
    const stop = tileRef(tileNear(-2, -3));
    expect(build(y, STOP, ...xy(-2, -3), 0, Infinity).ok).toBe(true);
    expect(build(y, BELT, ...xy(-3, -3), 0, Infinity).ok).toBe(true);
    expect(build(y, BELT, ...xy(-2, -4), 3, Infinity).ok).toBe(true);
    expect(purposeLinks(stop)).toEqual([tileRef(tileNear(0, 0))]);
    expect(printOf(stop)).toMatchObject({
      inlets: [{ ref: tileRef(tileNear(-3, -3)) }],
      machine: { stops: [1, y.open.stops] },
    });
    expect("refused" in play(y, { do: "turn", ...near(-3, -3), dir: 2, tick: y.tick })).toBe(false);
    expect(printOf(stop)).toMatchObject({ inlets: [] });
    expect("refused" in play(y, { do: "remove", ...near(-2, -3), tick: y.tick })).toBe(false);
    expect(printOf(machineRef(STOP))).toMatchObject({ stops: [0, y.open.stops] });
  });

  test("of a sorter, a cart stop and a Study print what each is told and how it stands", () => {
    const y = create({ seed: 5, tier: 4 });
    build(y, SORTER, ...xy(-4, -3), 0, Infinity);
    build(y, STOP, ...xy(-2, -3), 0, Infinity);
    build(y, STUDY, ...xy(0, -3), 0, Infinity);
    S.world = y;
    const sorter = tileRef(at(y, ...xy(-4, -3)));
    const unset = cardKey(sorter);
    expect(printOf(sorter)).toMatchObject({ set: null });
    // It may be told any thing the yard can make: planks among them.
    expect(printOf(sorter)).toMatchObject({ sorts: expect.arrayContaining([item("plank"), item("tool")]) });
    setSort(y, ...xy(-4, -3), item("plank"));
    expect(printOf(sorter)).toMatchObject({ set: item("plank") });
    expect(cardKey(sorter)).not.toBe(unset);
    // One cart stop may stand, and one does.
    expect(printOf(tileRef(at(y, ...xy(-2, -3))))).toMatchObject({ machine: { stops: [1, y.open.stops] } });
    expect(printOf(machineRef(STOP))).toMatchObject({ stops: [1, y.open.stops] });
    expect(printOf(tileRef(at(y, ...xy(0, -3))))).toMatchObject({ studying: null, research: true });
  });

  test("the Study links its remaining folios, research and supplier through a change of intake", () => {
    const y = create({ seed: 5, tier: 3 });
    S.world = y;
    const [x, z] = xy(-4, -3);
    const i = at(y, x, z);
    const here = tileRef(i);
    const belt = tileRef(at(y, x - 1, z));
    build(y, STUDY, x, z, 0, Infinity);
    build(y, BELT, x - 1, z, 0, Infinity);
    expect(purposeLinks(here)).toEqual([belt]);
    const g = goal("workshop");
    play(y, { do: "study", research: g, tick: y.tick });
    expect(purposeLinks(here)).toEqual([nodeRef(g), itemRef(item("timber")), belt]);
    expect(causeLinks(i)).toEqual([]);
    play(y, { do: "studyGoods", x, y: z, on: true, tick: y.tick });
    expect(purposeLinks(here)).toEqual([nodeRef(g), belt]);
    expect(turn(y, x - 1, z, 1)).toBe(true);
    expect(purposeLinks(here)).toEqual([nodeRef(g)]);
  });

  test("only folios use the Study's clock when it switches between folios and goods", () => {
    const y = create({ seed: 5, tier: 3 });
    S.world = y;
    const [x, z] = xy(-4, -3);
    build(y, STUDY, x, z, 0, Infinity);
    const research = goal("workshop");
    study(y, research);
    const ref = tileRef(at(y, x, z));
    const intake = () => {
      const p = printOf(ref);
      if (p?.card !== "standing") throw Error("No Study");
      return studyPage.standing?.pace?.(p) ?? studyPage.pace?.(STUDY, 1);
    };
    const folios = intake();
    play(y, { do: "studyGoods", x, y: z, on: true, tick: y.tick });
    expect(intake()).not.toEqual(folios);
    const before = cardKey(ref);
    giveResearch(y, research, item("glass"), 120);
    expect(cardKey(ref)).not.toBe(before);
    play(y, { do: "studyGoods", x, y: z, on: false, tick: y.tick });
    expect(intake()).toEqual(folios);
  });

  test("of a goal print how each thing it waits on stands, and what may be done with research now", () => {
    const y = create({ seed: 5, tier: 3 });
    build(y, STUDY, ...xy(-4, -3), 0, Infinity);
    S.world = y;
    const [workshop, tooling] = [goal("workshop"), goal("tooling")];
    // Second-tier machines waits on the workshop: it may not be studied, and says how the workshop stands.
    expect(printOf(nodeRef(tooling))).toMatchObject({
      study: null,
      needs: [{ goal: workshop, stands: "not begun" }],
      studied: { have: 0, of: 0 },
    });
    expect(printOf(nodeRef(workshop))).toMatchObject({ study: "in", may: false, needs: [] });
    const before = cardKey(nodeRef(tooling));
    study(y, workshop);
    expect(printOf(nodeRef(workshop))).toMatchObject({ study: "out" });
    expect(printOf(nodeRef(tooling))).toMatchObject({
      needs: [{ goal: workshop, stands: "being studied" }],
      studied: { have: 0, of: 225 },
    });
    expect(printOf(tileRef(at(y, ...xy(-4, -3))))).toMatchObject({ studying: workshop, research: true });
    // A linked study can centre the open tree. The building still only opens a closed book.
    S.panel = "research";
    expect([printOf(nodeRef(workshop)), printOf(tileRef(at(y, ...xy(-4, -3))))]).toMatchObject([
      { research: true },
      { research: false },
    ]);
    S.panel = null;
    // A folio studied changes what the card of the one that waits is kept by.
    const got = y.got[workshop];
    if (!got) throw new Error("nothing is being studied");
    got[item("timber")] = 30;
    expect(printOf(nodeRef(tooling))).toMatchObject({ studied: { have: 30, of: 225 } });
    expect(cardKey(nodeRef(tooling))).not.toBe(before);
    const folios = cardKey(nodeRef(tooling));
    giveResearch(y, workshop, item("glass"), 120);
    for (const project of [tooling, goal("lanterns")]) {
      expect(printOf(nodeRef(project))).toMatchObject({ studied: { have: 126, of: 675, worth: true } });
    }
    expect(cardKey(nodeRef(tooling))).not.toBe(folios);
    // The commission waits on all the tier's research: each is a thing with how it stands.
    const needs = printOf(nodeRef(goal("lanterns")));
    expect(needs).toMatchObject({ may: false, study: null });
    const stands = needs !== null && "needs" in needs ? needs.needs : [];
    expect(stands.length).toBe(10);
    expect(stands.filter((n) => [goal("oilpress"), workshop, goal("brassfolio")].includes(n.goal))).toEqual([
      { goal: goal("oilpress"), stands: "not begun" },
      { goal: workshop, stands: "being studied" },
      { goal: goal("brassfolio"), stands: "not begun" },
    ]);
  });

  test("a plan chest tells how to get Select until the surveyor's chain has been earned", () => {
    const y = create({ seed: 5, tier: 3 });
    y.done = [...y.done.filter((g) => g !== goal("chain") && g !== goal("drawing")), goal("planchest")];
    reopen(y);
    S.world = y;
    const plan = "perk:blueprints.3.400";
    const before = cardKey(plan);
    expect(printOf(plan)).toMatchObject({ unlock: { says: expect.stringContaining("Gears for Select") } });
    y.done = [...y.done, goal("chain")];
    reopen(y);
    expect(cardKey(plan)).not.toBe(before);
    expect(printOf(plan)).toMatchObject({ unlock: { says: expect.stringContaining("Save") } });
  });

  test("of a number, a tool, a tier and what a goal leaves are the rules' own: a number says what it was before", () => {
    S.world = create({ seed: 5, tier: 3 });
    expect(printOf("perk:crate.128")).toMatchObject({
      unlock: { is: "number", of: "crate", to: 128, was: 32, says: "A crate holds 128 items, up from 32." },
    });
    expect(printOf("perk:blueprints.3.400")).toMatchObject({ unlock: { is: "blueprints", count: 3, pieces: 400 } });
    expect(printOf("perk:board")).toMatchObject({ unlock: { is: "board" } });
    expect([printOf("perk:nonsense.3"), printOf("perk:crate"), printOf("tool:axe")]).toEqual([null, null, null]);
    expect(printOf(toolRef("paint"))).toEqual({ card: "tool", tool: "paint" });
    // A tier is spoken of by its name only once it is open.
    expect([printOf(tierRef(3)), printOf(tierRef(4))]).toEqual([
      { card: "tier", tier: 3, open: true },
      { card: "tier", tier: 4, open: false },
    ]);
    expect(printOf(giftRef(goal("hall")))).toEqual({ card: "gift", goal: goal("hall") });
    expect(printOf(giftRef(goal("workshop")))).toBeNull();
  });

  test("the first deposit points straight to the product and machine, later uses keep their links", () => {
    S.world = staged("small");
    expect(useLinks(item("deadfall"))).toEqual([itemRef(item("plank")), machineRef(MILL)]);
    for (const n of ALL_ITEMS.filter(isRaw)) expect(useLinks(n).length).toBeGreaterThan(0);
    S.world = create({ seed: 5, tier: 10 });
    for (const n of ALL_ITEMS.filter(isRaw)) expect(useLinks(n).length).toBeGreaterThan(0);
    expect(useLinks(item("deadfall"))).toContain(itemRef(item("plank")));
  });

  test("a lesson Mill's products lead to the goods they go into as each tier opens", () => {
    S.world = staged("small");
    const plank = item("plank");
    expect(useLinks(plank)).toEqual([itemRef(item("tool")), itemRef(item("frame")), itemRef(item("fieldmallet"))]);
    expect(useLinks(item("ingot"))).toContain(itemRef(item("tool")));
    expect(useLinks(item("brick"))).toContain(itemRef(item("frame")));
    S.world = create({ seed: 5, tier: 1 });
    expect(useLinks(plank)).toContain(itemRef(item("hamper")));
  });

  test("a step's share matches what the depot pays on either side of the change in prices", () => {
    for (const tier of [3, 4]) {
      S.world = create({ seed: 5, tier });
      for (const n of ALL_ITEMS) {
        const info = ITEM_INFO[n];
        if (!info?.worth || info.unsold) continue;
        const p = printOf(stepRef(info.step));
        if (p?.card !== "step") throw Error(`Missing step for ${info.name}`);
        const card = stepCard(p.step, p.tier);
        const body = card.blocks?.[0]?.body;
        if (typeof body !== "string") throw Error("No price on the step");
        const share = Number(body.match(/([\d.]+)%/)?.[1]) / 100;
        expect(Math.round(share * info.worth * MILLI)).toBe(arrivalOf(n, tier));
        expect(
          namedIn(body, card.mentions ?? []).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref])),
        ).toEqual([tierRef(tier), machineRef(DEPOT)]);
      }
    }
  });

  test("distinguishes a refused load from a sale before the member builds the belt", () => {
    S.world = create({ seed: 5, tier: 5 });
    expect(printOf(itemRef(item("slag")))).toMatchObject({ depotPay: null });
    expect(printOf(itemRef(item("gravel")))).toMatchObject({ depotPay: 0.024 });
  });

  test("of the depot and an item match the yard's actual tier across the tier 3 -> 4 boundary, including while visiting", () => {
    S.world = create({ seed: 5, tier: 3 });
    const t3Depot = printOf(tileRef(S.world.kind.indexOf(DEPOT)));
    expect(printOf(itemRef(item("beacon")))).toMatchObject({ card: "item", depotPay: 0.24 });
    expect(t3Depot?.card === "standing" ? depot.standing?.blocks?.(t3Depot) : null).toEqual([
      { body: "Each thing that arrives pays 1% of its worth." },
    ]);

    S.world = create({ seed: 5, tier: 4 });
    const t4Depot = printOf(tileRef(S.world.kind.indexOf(DEPOT)));
    expect(printOf(itemRef(item("beacon")))).toMatchObject({ card: "item", depotPay: 6 });
    expect(t4Depot?.card === "standing" ? depot.standing?.blocks?.(t4Depot) : null).toEqual([
      { body: "Each thing that arrives pays 1% to 40% of its worth: more for deeper goods." },
    ]);

    S.visiting = { id: "guest", name: "Visitor" };
    try {
      const visited = printOf(tileRef(S.world.kind.indexOf(DEPOT)));
      expect(visited).toMatchObject({ card: "standing", tier: null, yardTier: 4 });
      expect(visited?.card === "standing" ? depot.standing?.blocks?.(visited) : null).toEqual([
        { body: "Each thing that arrives pays 1% to 40% of its worth: more for deeper goods." },
      ]);
      expect(printOf(itemRef(item("beacon")))).toMatchObject({ card: "item", depotPay: 6 });
    } finally {
      S.visiting = null;
    }
  });
});
