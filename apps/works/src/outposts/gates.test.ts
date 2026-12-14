import { describe, expect, test } from "bun:test";

import { gateSeams } from "@sequoia-leaf/country/world";
import { create, oneWay, outpostPrice } from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";

import { gateCard } from "./gate-card.ts";
import { firstLoadSeconds, freeGates, gateOf, roadBetween, seamRate } from "./gates.ts";

const world = readWorld(await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text());
const capital = world.towns.find((t) => t.kind === "capital");
const home = world.sites.find((s) => s.kind === "home" && s.town === capital?.id);
const gates = world.sites.filter((s) => s.kind === "outpost");

describe("an outpost gate on the map", () => {
  test("a gate holds what the rules lay on its land: its town's seams at its road's richness; the capital's stone and coal, a hill's 30 ore and 2 star crystal", () => {
    expect(gates.length).toBe(28);
    for (const gate of gates) {
      const laid = gateSeams(world, gate);
      const g = gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 1e9);
      expect(g.seams.map((x) => [x.thing, x.tiles])).toEqual(laid.tiles.map(([d, n]) => [d, n]));
      expect(g.load).toBe(laid.rich);
    }
    const ofCapital = gates.filter((g) => g.town === capital?.id);
    expect(ofCapital.length).toBe(4);
    for (const g of ofCapital)
      expect(gateOf(world, g, home, create({ seed: 6, tier: 7 }), 1e9).things).toEqual(["stone", "coal"]);
    const hills = world.towns.find((t) => t.kind === "hills");
    const gate = gates.find((g) => g.town === hills?.id);
    if (gate === undefined) throw new Error("no gate in the hills");
    expect(gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 1e9).seams.map((x) => [x.thing, x.tiles])).toEqual([
      ["ore", 30],
      ["crystal", 2],
    ]);
  });

  test("its card says each thing's seam tiles on the house's plot and with every plot cleared, and its full rate is with every plot cleared", () => {
    const gate = gates.find((g) => g.town === capital?.id);
    if (gate === undefined) throw new Error("no gate of the capital");
    const facts = gateCard(gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 1e9), null).facts ?? [];
    expect(facts).toContainEqual(["Stone", "4 now, 16 with its plots cleared"]);
    // What each thing is for at the member's tier, before it is carted home (13-12, the lead).
    const card = gateCard(gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 1e9), null);
    expect(card.lines).toContain(
      "Coal burns in a boiler: a piece lasts 24 seconds. From tier 9 it goes into steel and annealed copper too.",
    );
    expect(facts.find(([label]) => label === "Stone worked full")?.[1]).toEndWith(", every plot cleared");
  });

  test("the first load comes home a route's wait and one way after it is joined; each thing's full rate is its seam tiles at the best gatherer", () => {
    expect(firstLoadSeconds(0)).toBe((1_800 + oneWay(0)) / 10);
    expect(firstLoadSeconds(1_000)).toBe((1_800 + oneWay(1_000)) / 10);
    const yard = create({ seed: 6, tier: 7 });
    const gate = gates[0];
    if (gate === undefined || home === undefined) throw new Error("no gate or home");
    const g = gateOf(world, gate, home, yard, 1e9);
    for (const x of g.seams) expect(x.rate).toBe(x.tiles * seamRate(yard, x.thing, g.load));
    expect(g.seams[0]?.rate ?? 0).toBeGreaterThan(0);
    expect(g.road).toBe(roadBetween(world, home.node, gate.node));
    expect(g.price).toBe(outpostPrice(0));
  });

  test("what stops a take is the rules' own: a tier not reached, Coins short", () => {
    const gate = gates[0];
    if (gate === undefined || home === undefined) throw new Error("no gate or home");
    expect(gateOf(world, gate, home, create({ seed: 6, tier: 4 }), 1e9).stops?.code).toBe("not_yet");
    expect(gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 10).stops?.code).toBe("not_enough_coins");
    expect(gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 1e9).stops).toBeNull();
  });

  test("the free gates are those nobody holds, nearest your home by road first", () => {
    if (home === undefined) throw new Error("no home");
    const held = new Set(gates.slice(0, 3).map((g) => g.id));
    const free = freeGates(world, held, home);
    expect(free.length).toBe(25);
    expect(free.some((g) => held.has(g.id))).toBe(false);
    const roads = free.map((g) => roadBetween(world, home.node, g.node) ?? Number.POSITIVE_INFINITY);
    expect(roads).toEqual(roads.toSorted((a, b) => a - b));
  });

  test("a gate's card is data, a row each; only its take commits, and only where nothing stops it", () => {
    const gate = gates[0];
    if (gate === undefined || home === undefined) throw new Error("no gate or home");
    const free = gateCard(gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 1e9), null);
    const labels = free.facts?.map(([label]) => label) ?? [];
    expect(labels.slice(2)).toEqual([
      "A load holds",
      "Road from home",
      "First load home",
      "Stone worked full",
      "Coal worked full",
      "Price",
    ]);
    expect(free.buttons).toEqual([{ label: "Take for 15,000 Coins", does: { take: gate.id }, tone: "yes" }]);
    const refused = gateCard(gateOf(world, gate, home, create({ seed: 6, tier: 7 }), 10), null);
    expect(refused.buttons).toEqual([]);
    expect(refused.facts?.at(-1)?.[0]).toBe("Stops it");
  });
});
