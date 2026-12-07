/**
 * Neighbours' yards far out (`map/yards.ts`): a neighbour's plan on the card is put there again when
 * the card takes back what it held (the context lost and given back), and a neighbour let go takes its
 * plan in hand and its sheet with it.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { create } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { layout } from "../layout.ts";
import { ownedBox } from "./plots.ts";
import { FarYards } from "./yards.ts";

const card = new FakeCard();
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

/** A neighbour's yard on its own land, with a pylon, its land's corner at (40, 30) on the picture. */
function neighbour() {
  const yard = create({ land: bareLand(24, 12, [[2, 4, "deadfall"]], [16, 4]), tier: 4, seed: 1 });
  must(yard, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
  return { yard, layout: layout(yard), x: 40, y: 30 };
}

const P = 4;

test("a neighbour's plan shown far out is put on the card again after the card takes everything back", () => {
  const g = Painter.open(makeCanvas(400, 300).c, scope());
  if (g === null) throw new Error("no painter");
  const yards = new FarYards();
  const n = neighbour();
  const box = ownedBox(n.yard.land, n.layout.owned);
  if (box === null) throw new Error("the neighbour owns no plot");
  const size = { w: box.w * P, h: box.h * P };
  const frame = (): void => {
    g.begin(null);
    yards.draw(g, [n], P);
    g.end();
  };
  const putsOfPlan = (): number => card.copied.filter((c) => c.w === size.w && c.h === size.h).length;
  frame();
  expect(putsOfPlan()).toBe(1);
  // Drawn again, nothing changed: not put again.
  card.clear();
  frame();
  expect(putsOfPlan()).toBe(0);
  // The card takes everything back and gives it back empty: the plan is put on it again at the next frame.
  card.lose();
  card.restore();
  card.clear();
  frame();
  expect(putsOfPlan()).toBe(1);
});

test("a neighbour let go takes its sheet off the card at the next frame, and its plan holds nothing of its land", () => {
  const g = Painter.open(makeCanvas(400, 300).c, scope());
  if (g === null) throw new Error("no painter");
  const yards = new FarYards();
  const n = neighbour();
  g.begin(null);
  yards.draw(g, [n], P);
  g.end();
  const before = g.memory.sheets;
  yards.forget(n.yard);
  g.begin(null);
  yards.draw(g, [], P);
  g.end();
  expect([before > 0, g.memory.sheets]).toEqual([true, 0]);
});
