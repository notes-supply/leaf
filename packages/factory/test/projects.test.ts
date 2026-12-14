import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { fill as fillGoal, forget } from "./goals.ts";
import { bareYard, CELL, crate, fill, heavyPad, holding, ONE, put, pylons, THREE, until } from "./launch.ts";
import { give, must } from "./yards.ts";

const KEEL = { do: "fundStage", stage: "keel", price: 12_000_000 } as const;
const RELAY = { do: "fundStage", stage: "relay", price: 48_000_000 } as const;
const BERTH = { do: "fundStage", stage: "high-dock", price: 120_000_000 } as const;
const FOUNDRY = F.goal("foundry");

function projectYard(tier = 11): F.Yard {
  const y = bareYard(32, 30, [25, 20], tier);
  y.projects = F.newBook();
  F.reopen(y);
  return y;
}

function readBack(y: F.Yard): F.Yard {
  const text = F.encode(y);
  const read = F.decode(text, y.land);
  if (!read) throw Error("Unreadable project");
  expect(F.check(read)).toBe(F.check(y));
  expect(F.encode(read)).toBe(text);
  return read;
}

function pad(y: F.Yard, x = 14): number {
  const i = put(y, "launchpad", [x, 14], 0);
  pylons(y);
  return i;
}

function choose(y: F.Yard, i: number, item: F.ItemName): void {
  const [x, z] = [i % y.land.w, Math.floor(i / y.land.w)];
  if (y.set[i] !== F.item(item))
    must(y.home ?? y, { do: "recipe", x, y: z, item, was: F.ITEMS[y.set[i] ?? F.NONE], site: y.site ?? undefined });
}

function load(y: F.Yard, i: number): void {
  const r = F.padAt(y, i)?.rocket;
  if (!r) throw Error("No rocket");
  for (const p of r.parts) fill(y, i, p.item, p.need);
  fill(y, i, THREE, r.cells);
}

function fly(y: F.Yard, i: number, item: F.ItemName, times: number): void {
  choose(y, i, item);
  for (let k = 0; k < times; k++) {
    load(y, i);
    F.step(y.home ?? y);
  }
}

test("closed yards keep their saves and rockets, and cannot fund even with a forged command or set a cargo pad", () => {
  const y = bareYard(32, 30, [25, 20], 11);
  pad(y);
  const was = F.encode(y);
  expect(give(y, KEEL)).toHaveProperty("refused");
  expect(give(y, { do: "recipe", x: 14, y: 14, item: "girder", was: "testrocket" })).toHaveProperty("refused");
  expect(F.readCommand({ ...KEEL, stage: "other", tick: 0 })).toBeNull();
  expect(F.encode(readBack(y))).toBe(was);
  expect(F.padRockets(y.open)).toEqual([...F.ROCKETS_N]);
});

test("funding checks the stage, tier, research, shown price and whole purse once, paying in the till", () => {
  expect(give(projectYard(8), KEEL)).toHaveProperty("refused");
  expect(give(projectYard(9), KEEL)).toHaveProperty("refused");
  const y = projectYard(10);
  y.till = F.MILLI * 10 + 3;
  const was = F.encode(y);
  expect(F.play(y, { ...KEEL, tick: 0 }, KEEL.price - 11)).toHaveProperty("refused");
  expect(give(y, { ...KEEL, price: KEEL.price - 1 })).toHaveProperty("refused");
  expect(give(y, RELAY)).toHaveProperty("refused");
  expect(F.encode(y)).toBe(was);
  const paid = F.play(y, { ...KEEL, tick: 0 }, KEEL.price - 10);
  expect("coins" in paid && paid.coins.map(({ amount }) => amount)).toEqual([10, -KEEL.price]);
  expect(y.till).toBe(3);
  const again = readBack(y);
  expect(give(again, KEEL)).toHaveProperty("refused");
  expect(F.encode(again)).toBe(F.encode(y));
  fly(again, pad(again), "girder", 4);
  expect(give(again, RELAY)).toHaveProperty("refused");
});

test("the Keel waits for full loads after funding and releases any Foundry gate on flight four", () => {
  const y = forget(projectYard(10), new Set([FOUNDRY]));
  F.hold(y, F.nextHand(y.open));
  const slots = y.open.slots;
  const homePad = pad(y);
  expect(y.open.tier).toBe(9);
  const gated = F.STAGES.find((s) => s.key === KEEL.stage)?.gate === "foundry";
  expect(F.ready(y.open, FOUNDRY)).toBe(!gated);
  if (gated) {
    expect(F.takeNode(y, FOUNDRY)).toBe(false);
    expect(F.queue(y, FOUNDRY)).toBe(false);
  }
  y.launches.ever[0] = 100;
  must(y, KEEL);
  fly(y, homePad, "rocket", 1);
  choose(y, homePad, "girder");
  fill(y, homePad, F.item("hull"), 900);
  fill(y, homePad, F.item("fuel"), 3600);
  fill(y, homePad, F.item("girder"), 599);
  fill(y, homePad, THREE, 1000);
  F.step(y);
  expect(F.padAt(y, homePad)?.ready).toBe(false);
  expect(y.projects?.stages.keel).toEqual({ plain: 0 });
  const back = readBack(y);
  fill(back, homePad, F.item("girder"), 1);
  F.step(back);
  expect(back.projects?.stages.keel).toEqual({ plain: 1 });
  fly(back, homePad, "girder", 2);
  expect(F.hasProjectKey(back, "keel")).toBe(false);
  fly(back, homePad, "girder", 1);
  expect(F.hasProjectKey(back, "keel")).toBe(true);
  expect(back.open.slots).toBe(slots + 8);
  expect(back.hand).toBe(FOUNDRY);
  expect(F.padAt(readBack(back), homePad)?.done).toBe(true);
  fillGoal(back);
  expect(back.open.tier).toBe(10);
  expect(back.launches.ever[0]).toBe(105);
  expect(back.launches.spent[0]).toBe(0);
});

test("a commission in hand before Projects still takes its deliveries", () => {
  const y = forget(bareYard(32, 30, [24, 21], 10), new Set([FOUNDRY]));
  F.hold(y, FOUNDRY);
  F.deliver(y, F.item("girder"), 5);
  y.projects = F.newBook(JSON.parse(F.encode(y)));
  F.reopen(y);
  const back = readBack(y);
  expect(back.hand).toBe(FOUNDRY);
  expect(back.got[FOUNDRY]?.[F.item("girder")]).toBe(5);
  fillGoal(back);
  expect(back.open.tier).toBe(10);
});

test("an outpost and home finish the same stage, even when two loaded pads could send the last section", () => {
  const y = projectYard();
  const i = pad(y);
  const post = F.addOutpost(y, y.land, 17);
  must(y, { do: "build", kind: "launchpad", x: 20, y: 20, dir: 0, site: 17 });
  const j = F.at(post, 20, 20);
  must(y, { ...KEEL, site: 17 });
  fly(post, j, "girder", 3);
  expect(y.projects?.stages.keel).toEqual({ plain: 3 });
  choose(y, i, "girder");
  load(y, i);
  load(post, j);
  F.step(y);
  expect(F.hasProjectKey(post, "keel")).toBe(true);
  expect(F.padAt(post, j)?.charged).toBe(1_000);
  expect(y.launches.ever[0]).toBe(4);
});

test("Relay protects only cells in pads. The berth needs all freight and heavy rockets with turbines", () => {
  const y = projectYard();
  const i = pad(y);
  must(y, KEEL);
  fly(y, i, "girder", 4);
  must(y, RELAY);
  fly(y, i, "dish", 4);
  fly(y, i, "telegraph", 5);
  expect(F.hasProjectKey(y, "relay")).toBe(false);
  const back = readBack(y);
  fly(back, i, "telegraph", 1);
  expect(F.hasProjectKey(back, "relay")).toBe(true);
  must(back, BERTH);
  fly(back, i, "heavyrocket", 1);
  expect(back.projects?.stages["high-dock"]).toEqual({ road: 0, heavy: 0 });
  const c = crate(back, [16, 19], 0, ONE, 4, true);
  choose(back, i, "turbine");
  fill(back, i, ONE, 4);
  until(back, 2_400);
  expect(holding(back, i, [ONE])).toEqual([4]);
  expect(holding(back, c, [F.item("cell")])).toEqual([4]);
  F.take(back.holders, F.holderOf(back, i), ONE, 4);
  fly(back, i, "turbine", 12);
  expect(F.padAt(back, i)?.done).toBe(true);
  expect(F.hasProjectKey(back, "high-dock")).toBe(false);
  fly(back, i, "tarmac", 8);
  expect(F.hasProjectKey(readBack(back), "high-dock")).toBe(true);
  expect([...back.launches.ever]).toEqual([35, 6, 8, 4, 13]);
});

test("the Relay lets one charger fill a Heavy pad across a long absence", () => {
  for (const relay of [false, true]) {
    const y = projectYard();
    if (!y.projects) throw Error("No book");
    y.projects.stages.keel = null;
    if (relay) y.projects.stages.relay = null;
    F.reopen(y);
    heavyPad(y);
    put(y, "charger", [10, 14], 0, 3);
    crate(y, [9, 14], 0, CELL, 2500);
    pylons(y);
    F.stepTo(y, 30 * F.MINUTE);
    expect(y.launches.ever[F.ANY_ROCKET]).toBe(relay ? 1 : 0);
  }
});

test("the private deck stays priced into the berth, with three meteor iron deposits and freight home across a save", () => {
  const d = F.STAGES.find((s) => s.key === BERTH.stage)?.deck;
  if (!d) throw Error("No deck");
  const y = projectYard();
  const open = { do: "openDeck", deck: d.site };
  expect(give(y, open)).toHaveProperty("refused");
  expect(F.readCommand({ ...open, tick: 0, deck: 12 })).toBeNull();
  const book = y.projects;
  if (!book) throw Error("No book");
  for (const stage of F.STAGES) book.stages[stage.key] = null;
  F.reopen(y);
  expect(y.outposts).toHaveLength(0);
  const bank = y.bank;
  must(y, open);
  expect(y.bank).toBe(bank);
  expect(give(y, open)).toHaveProperty("refused");
  expect(F.giveUpOutpost(y, d.site)).not.toBeNull();
  expect(F.groundOutposts(y)).toBe(0);
  expect(F.outpostRefusal(y, F.OUTPOST_FIRST, F.OUTPOST_FIRST)).toBeNull();
  expect(F.landsNamed(F.encode(y))).toEqual([]);
  const o = F.yardAt(y, d.site);
  if (!o) throw Error("No deck yard");
  const steel = F.item("steel");
  expect(o.land.deposit.filter((n) => n === steel)).toHaveLength(3);
  expect(F.gathers(steel, 4) * 3).toBe(30);
  const site = d.site;
  const [x, z] = d.spots[1] ?? [0, 0];
  must(y, { do: "build", kind: "gatherer", site, x, y: z, dir: 0, grade: 4 });
  F.stepTo(y, F.MINUTE);
  const saved = readBack(y);
  const deck = F.yardAt(saved, site);
  if (!deck) throw Error("No deck after save");
  expect(deck.holders.out[F.holderOf(deck, F.at(deck, x, z))]).toBe(steel);
  const [dx, dz] = y.land.depot;
  must(saved, { do: "build", kind: "loading", site, x: x + 1, y: z, dir: 0 });
  must(saved, { do: "build", kind: "cartdock", x: dx - 2, y: dz, dir: 0 });
  must(saved, { do: "join", site, x: x + 1, y: z, to: null, tx: dx - 2, ty: dz });
  expect(saved.routes[0]?.length).toBe(d.distance);
  expect(F.routeCarts(saved)).toEqual([]);
  F.stepTo(saved, saved.tick + F.CARTS_WAIT + 10);
  const back = readBack(saved);
  F.stepTo(back, back.tick + F.oneWay(d.distance) + 100);
  expect(back.depot[steel]).toBe(30);
});
