/**
 * Tier 9's commission made by the real rules (`foundryyard.ts`): a staged yard past its first launch,
 * coal gathered, oxygen made from power, steel with its slag and annealed copper made in blast
 * furnaces, girders, cable, turbines and Steel folios made of them, finishes the foundry and opens tier
 * 10; the same yard with no room for its slag stops its steel furnace and never does. The same yard,
 * tended by Leaf across a day away, has the check the page's copy run on to each mark has; and a
 * visitor's copy that does what Leaf tells it each batch did, the air works and furnaces built, told
 * and taken away among it, has Leaf's check after each batch.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { ANNEALER, foundryYard, LEFT, STEELWORKS } from "./foundryyard.ts";

const FOUNDRY = F.goal("foundry");
/** What the foundry has been given of each thing it wants. */
const given = (y: F.Yard): number[] =>
  (["girder", "turbine", "steelfolio"] as const).map((n) => y.got[FOUNDRY]?.[F.item(n)] ?? 0);
/** What the holder on a tile holds of a thing. */
const holds = (y: F.Yard, at: readonly [number, number], n: F.ItemName): number =>
  F.held(y.holders, F.holderOf(y, F.at(y, at[0], at[1])), F.item(n));

describe("the commission of tier 9, by the real rules", () => {
  test("a staged yard past its first launch makes the foundry's last girders, turbines and Steel folios through every tier 9 machine, and finishes it: tier 10 opens", () => {
    const y = foundryYard(true);
    expect([F.GOALS[y.hand]?.id, y.open.tier]).toEqual(["foundry", 9]);
    const want = (["girder", "turbine", "steelfolio"] as const).map((n) => F.GOALS[FOUNDRY]?.want[F.item(n)] ?? 0);
    expect(given(y)).toEqual(want.map((w, k) => w - (Object.values(LEFT)[k] ?? 0)));
    const paid = y.paid;
    let ticks = 0;
    let slag = 0;
    while (!y.done.includes(FOUNDRY) && ticks < 30_000) {
      F.step(y);
      ticks++;
      slag = Math.max(slag, holds(y, [8, 6], "slag"));
    }
    console.log(`the foundry finished at tick ${ticks}, its steel furnace's slag crate holding ${slag}`);
    expect([y.done.includes(FOUNDRY), y.open.tier, F.power(y).speed]).toEqual([true, 10, 100]);
    expect(ticks).toBeLessThan(15_000);
    expect(y.news.some((n) => n.kind === "done" && n.goal === "foundry")).toBe(true);
    expect((y.paid - paid) / F.MILLI).toBeGreaterThanOrEqual(500_000);
    // Each girder's two steel left a slag in the crate by the steel furnace's right way; the annealing
    // furnace, which makes nothing beside its copper, holds none.
    expect(slag).toBeGreaterThanOrEqual(2 * LEFT.girder);
    expect(F.held(y.holders, F.holderOf(y, F.at(y, ANNEALER[0], ANNEALER[1])), F.item("slag"))).toBe(0);
    expect(y.holders.also[F.holderOf(y, F.at(y, ANNEALER[0], ANNEALER[1]))]).toBe(F.NONE);
  }, 120_000);

  test("the same yard with no room for its slag: its steel furnace makes one steel and stops, no girder is made, and the foundry is not finished", () => {
    const y = foundryYard(false);
    const before = given(y);
    for (let k = 0; k < 20_000; k++) F.step(y);
    expect(y.done.includes(FOUNDRY)).toBe(false);
    expect(given(y)[0]).toBe(before[0]);
    const s = F.status(y, F.at(y, STEELWORKS[0], STEELWORKS[1]));
    expect([s?.state, s?.trouble, s?.line]).toEqual([
      "blocked",
      true,
      "Stopped: its slag cannot leave at the south end of the east side. It makes nothing more until it does.",
    ]);
  }, 120_000);
});

const AT0 = 1_800_000_000_000;
const MINUTE_MS = 60_000;
const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 9,
  room: 0,
  awards: [],
  postcards: {},
});

describe("Leaf's copy and the page's", () => {
  test("the foundry yard, tended by Leaf across 24 hours away and run on by the page, gives one check all the way", () => {
    const start = foundryYard(true);
    const text = F.encode(start);
    const leaf = F.decode(text, start.land);
    const page = F.decode(text, start.land);
    if (!leaf || !page) throw new Error("does not read back");
    leaf.at = AT0;
    leaf.seen = F.here(leaf);
    page.seen = F.here(page);
    const marks = [
      ...Array.from({ length: 30 }, (_, m) => (m + 1) * MINUTE_MS),
      ...Array.from({ length: 24 }, (_, h) => (h + 1) * 60 * MINUTE_MS),
    ];
    for (const after of marks) {
      for (let further = true; further;) {
        let left = 7777;
        further = F.FACTORY.tend?.(leaf, ctx(AT0 + after), () => left-- > 0) ?? false;
      }
      F.stepTo(page, leaf.tick);
      expect([after, F.check(page)]).toEqual([after, F.check(leaf)]);
    }
    // It finished the foundry on the way, on both copies alike.
    expect([leaf.done.includes(FOUNDRY), page.done.includes(FOUNDRY)]).toEqual([true, true]);
  }, 120_000);
});

describe("what a visitor is told", () => {
  test("a visitor's copy of the foundry yard that does each batch's commands at the ticks Leaf did them has Leaf's check: air works and furnaces built, told, turned and taken away", () => {
    const y = foundryYard(true);
    y.at = AT0;
    y.seen = F.here(y);
    const shown = F.readView(F.FACTORY.visit?.(y, ctx(AT0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw new Error("the visit does not read");
    const batches: Record<string, unknown>[][] = [
      [{ do: "build", kind: "airworks", x: 31, y: 10, dir: 0, grade: 2 }],
      [{ do: "build", kind: "furnace", x: 27, y: 11, dir: 3 }],
      [{ do: "recipe", x: ANNEALER[0], y: ANNEALER[1], item: null }],
      [{ do: "recipe", x: STEELWORKS[0], y: STEELWORKS[1], item: "annealed" }],
      [{ do: "remove", x: 31, y: 10 }],
      [{ do: "recipe", x: STEELWORKS[0], y: STEELWORKS[1], item: "steel" }],
      [{ do: "build", kind: "airworks", x: 31, y: 10, dir: 2, grade: 3 }],
    ];
    let now = AT0;
    let n = 0;
    for (const batch of batches) {
      now += 20_000;
      const at = ctx(now);
      F.FACTORY.tend?.(y, at, () => true);
      F.FACTORY.advance(y, at);
      const did: unknown[] = [];
      for (const raw of batch) {
        const c = F.FACTORY.command({ ...raw, tick: y.tick });
        if (!c) throw new Error(`${JSON.stringify(raw)} does not read`);
        F.FACTORY.tend?.(y, at, () => true, c);
        const done = F.FACTORY.apply(y, c, at);
        if ("refused" in done) throw new Error(`${JSON.stringify(raw)} was refused: ${JSON.stringify(done)}`);
        did.push(F.FACTORY.echo?.(y, c));
      }
      const after = F.readAnswer(JSON.parse(JSON.stringify(F.FACTORY.answer?.(y, at))));
      if (!after) throw new Error("Leaf's answer does not read");
      for (const echo of did) {
        const c = F.readCommand(JSON.parse(JSON.stringify(echo)));
        if (!c) throw new Error(`${JSON.stringify(echo)} does not read`);
        const done = F.play(copy, c);
        if ("refused" in done) throw new Error(`${c.do} was refused on the copy: ${done.why}`);
        n++;
      }
      F.stepTo(copy, after.tick);
      expect([batch[0]?.do, F.check(copy)]).toEqual([batch[0]?.do, after.check]);
      expect(F.hear(copy, after.hung)).toBe(true);
    }
    expect(n).toBe(batches.length);
    expect([F.KINDS[copy.kind[F.at(copy, 31, 10)] ?? F.NONE], copy.dir[F.at(copy, 31, 10)]]).toEqual(["airworks", 2]);
  }, 120_000);
});
