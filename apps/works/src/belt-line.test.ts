/**
 * Clear this line on the page, against a stand-in Leaf: a belt's card counts what rides on its line
 * with the page's own rules; its button asks again with the count while the line is lit on the yard
 * as Select's marked area is, then clears the line, sends Leaf only the tile, and says what went in
 * the feed, Leaf's copy and the page's alike after it. With nothing on the line it is drawn off and
 * says so; a piece that carries nothing has none; and in a visit nothing is offered.
 */
import { afterEach, beforeEach, expect, test } from "bun:test";

import {
  at,
  BELT,
  beltLine,
  build,
  check,
  create,
  holderOf,
  item,
  type Kind,
  LEAPFROG,
  MILL,
  NONE,
  setWay,
  SPLITTER,
  type Yard,
} from "@sequoia-leaf/factory";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { deck } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { aPage, press } from "@sequoia-leaf/kit/standin.ts";

import { isRecord, opened, until, useFakeLeaf } from "../test/fake-leaf.ts";
import { clearLineAt, lineAt, linesKept } from "./belt-line.ts";
import { IDLE } from "./hand.ts";
import { marking } from "./pinned.ts";
import { S } from "./state.ts";
import { clearLineAction } from "./ui/clear-line.ts";
import { printOf } from "./ui/prints.ts";
import { tileRef } from "./ui/refs.ts";
import { doNow } from "./yard.ts";

useFakeLeaf();
// Nothing in hand, whatever a test of another file left: Select's marked area is lit before any line.
beforeEach(() => {
  S.hand = IDLE;
});
afterEach(() => {
  deck.open = null;
  S.visiting = null;
});

const POT = item("pot");

/**
 * Tier 4 done: a belt into a splitter going east, a belt on from it, and the new belt off its north
 * side, where the splitter put a stray pot; one more pot on the belt on. A belt beside the line hands
 * it nothing, and carries a pot of its own. A mill stands apart.
 */
function strays(): Yard {
  const y = create({ seed: 5, tier: 5 });
  const place = (kind: Kind, dx: number, dy: number, dir: 0 | 1 | 2 | 3): void => {
    if (!build(y, kind, ...xy(dx, dy), dir, Infinity).ok) throw new Error(`nothing built at ${dx}, ${dy}`);
  };
  place(BELT, -6, 4, 0);
  place(SPLITTER, -5, 4, 0);
  place(BELT, -4, 4, 0);
  place(BELT, -5, 3, 3);
  place(BELT, -6, 5, 0);
  for (const [dx, dy] of [
    [-5, 3],
    [-4, 4],
    [-6, 5],
  ] as const) {
    const i = at(y, ...xy(dx, dy));
    y.item[i] = POT;
    y.prog[i] = 8;
  }
  return y;
}

/** What the card prints of the line through a place now. */
const clearsAt = (dx: number, dy: number): unknown => {
  const p = printOf(tileRef(at(S.world, ...xy(dx, dy))));
  return p?.card === "standing" ? p.clears : "no card";
};

test("a belt's card counts what rides on its line; the button asks again with the count while the line is lit, then clears it and tells Leaf the tile alone", async () => {
  const fake = await opened(strays(), 0);
  expect([clearsAt(-5, 3), clearsAt(-6, 4), clearsAt(-6, 5)]).toEqual([
    { items: 2, carriers: 4 },
    { items: 2, carriers: 4 },
    { items: 1, carriers: 1 },
  ]);
  const said: string[] = [];
  const cleared: [number, number][] = [];
  const hands = {
    clearLine: (x: number, y: number) => void (cleared.push([x, y]), clearLineAt(x, y)),
    refuse: (why: string) => void said.push(why),
  };
  const stray = at(S.world, ...xy(-5, 3));
  const [action] = clearLineAction({ items: 2, carriers: 4 }, ...xy(-5, 3), hands);
  if (!action) throw new Error("no Clear this line");
  expect([action.label, action.look, action.ask]).toEqual([
    "Clear this line",
    "wood sm",
    { again: "Clear 2 items?", price: 0 },
  ]);
  expect(action.about).toContain("Machines and crates keep what they hold");
  // Pinned, nothing is lit until it is pressed; pressed once, the line is lit and nothing is cleared.
  deck.open = { stack: [tileRef(stray)], pinned: true, via: "mouse", at: {}, from: {}, side: false, preview: false };
  expect(marking.mark).toBeNull();
  press();
  expect(deck.confirms(action, () => undefined)).toBe(false);
  const line = beltLine(S.world, stray).toSorted((a, b) => a - b);
  expect(marking.mark?.tiles.toSorted((a, b) => a - b)).toEqual(line);
  expect(marking.mark?.pieces).toEqual([]);
  // Its box, which the dashes go round, is the belt pressed on.
  const m = marking.mark;
  expect(m && [m.x0, m.y0, m.x1, m.y1]).toEqual([...xy(-5, 3), ...xy(-5, 3)]);
  expect(S.world.item[stray]).toBe(POT);
  press();
  expect(deck.confirms(action, () => undefined)).toBe(true);
  // A page with a feed, for the line it says.
  const page = aPage();
  const fed: string[] = [];
  const feed = { append: (row: { textContent: string }) => fed.push(row.textContent), children: [] };
  Object.assign(document, { getElementById: (id: string) => (id === "feed" ? feed : null) });
  action.on(el("button"));
  expect(cleared).toEqual([xy(-5, 3)]);
  expect(fed).toEqual(["Cleared 2 items from 4 pieces."]);
  expect(line.map((i) => S.world.item[i])).toEqual(line.map(() => NONE));
  // The belt beside the line is not part of it.
  expect(S.world.item[at(S.world, ...xy(-6, 5))]).toBe(POT);
  await until(() => fake.leaf.commands.some((c) => isRecord(c) && c.do === "clearLine"));
  expect(fake.leaf.commands.filter((c) => isRecord(c) && c.do === "clearLine")).toEqual([
    { do: "clearLine", ...near(-5, 3), tick: expect.any(Number), id: expect.any(String) },
  ]);
  expect(check(fake.leaf.yard)).toBe(check(S.world));
  // Nothing is on it now: the card says so, and its button is drawn off and says why when pressed.
  expect(clearsAt(-5, 3)).toEqual({ items: 0, carriers: 4 });
  const [off] = clearLineAction({ items: 0, carriers: 4 }, ...xy(-5, 3), hands);
  expect([off?.look, off?.ask]).toEqual(["wood sm off", undefined]);
  off?.on(el("button"));
  expect(said).toEqual(["There is nothing on this line"]);
  page.done();
});

test("moving an Arm's landing changes which card clears its cargo, even in flight", async () => {
  const y = create({ seed: 5, tier: 5 });
  expect(build(y, LEAPFROG, ...xy(-4, -4), 0, Infinity).ok).toBe(true);
  for (const x of [-2, 0]) expect(build(y, BELT, ...xy(x, -4), 0, Infinity).ok).toBe(true);
  const r = holderOf(y, at(y, ...xy(-4, -4)));
  y.holders.also[r] = POT;
  y.holders.work[r] = 4;
  await opened(y, 0);
  const loaded = { items: 1, carriers: 2 };
  const empty = { items: 0, carriers: 1 };
  expect([clearsAt(-2, -4), clearsAt(0, -4)]).toEqual([loaded, empty]);
  doNow({ do: "hop", ...near(-4, -4), reach: 3 });
  expect([clearsAt(-2, -4), clearsAt(0, -4)]).toEqual([empty, loaded]);
  doNow({ do: "clearLine", ...near(0, -4) });
  expect(clearsAt(-4, -4)).toEqual({ items: 0, carriers: 2 });
});

test("a splitter's shut way is not part of its line; a mill has no Clear this line; in a visit nothing is offered", async () => {
  const y = strays();
  setWay(y, ...xy(-5, 4), 1, false);
  if (!build(y, MILL, ...xy(4, 3), 0, Infinity).ok) throw new Error("no mill");
  await opened(y, 0);
  expect([clearsAt(-6, 4), clearsAt(-5, 3)]).toEqual([
    { items: 1, carriers: 3 },
    { items: 1, carriers: 1 },
  ]);
  expect(clearsAt(4, 3)).toBeNull();
  expect(clearLineAction(null, 0, 0, { clearLine: () => undefined, refuse: () => undefined })).toEqual([]);
  S.visiting = { id: "q", name: "Somebody" };
  expect(clearsAt(-6, 4)).toBeNull();
});

test("pointing at every belt of a long line walks it once and keeps one copy, which goes once the yard changes", async () => {
  // A belt winding over five rows of the yard's plot: one line of 80, a pot on every fourth.
  const y = create({ seed: 5, tier: 5 });
  const tiles: number[] = [];
  for (let dy = -6; dy <= -2; dy++)
    for (let dx = -8; dx <= 7; dx++) {
      const east = (dy + 6) % 2 === 0;
      const dir = (east ? dx === 7 : dx === -8) ? 1 : east ? 0 : 2;
      if (!build(y, BELT, ...xy(dx, dy), dir, Infinity).ok) throw new Error(`nothing built at ${dx}, ${dy}`);
      const i = at(y, ...xy(dx, dy));
      if (tiles.length % 4 === 0) y.item[i] = POT;
      tiles.push(i);
    }
  if (!build(y, MILL, ...xy(4, 3), 0, Infinity).ok) throw new Error("no mill");
  await opened(y, 0);
  expect(linesKept()).toBe(0);
  // Each belt's card, as pointing at it prints it, and a mill's, which walks nothing.
  for (const t of tiles) expect(printOf(tileRef(t))).toMatchObject({ clears: { items: 20, carriers: 80 } });
  expect(printOf(tileRef(at(S.world, ...xy(4, 3))))).toMatchObject({ clears: null });
  expect(linesKept()).toBe(1);
  const line = lineAt(tiles[0] ?? -1);
  expect([line.length, tiles.every((t) => lineAt(t) === line), linesKept()]).toEqual([80, true, 1]);
  // Changed (its first belt turned), the yard's lines are let go and worked out again when next asked about.
  expect("refused" in doNow({ do: "turn", ...near(-8, -6), dir: 3 })).toBe(false);
  expect(linesKept()).toBe(0);
  expect(lineAt(tiles[1] ?? -1)).not.toBe(line);
  expect(linesKept()).toBe(1);
});
