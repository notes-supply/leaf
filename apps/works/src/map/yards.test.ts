/**
 * Neighbours' yards far out (`map/yards.ts`): a neighbour's plan on the card is put there again when
 * the card takes back what it held (the context lost and given back), and a neighbour let go takes its
 * plan in hand and its sheet with it.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { create, NONE } from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { layout } from "../layout.ts";
import { builtTiles, ownedBox } from "./plots.ts";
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

test("a neighbour let go takes its sheet off the card at once, with no far frame drawn after, and its plan holds nothing of its land", () => {
  const g = Painter.open(makeCanvas(400, 300).c, scope());
  if (g === null) throw new Error("no painter");
  const yards = new FarYards();
  const n = neighbour();
  g.begin(null);
  yards.draw(g, [n], P);
  g.end();
  const before = g.memory.sheets;
  yards.forget(n.yard);
  expect([before > 0, g.memory.sheets]).toEqual([true, 0]);
});

test("a neighbour owning part of its land is drawn from the box of its owned plots, where that box lies, showing only what it built there", () => {
  const g = Painter.open(makeCanvas(1200, 900).c, scope());
  if (g === null) throw new Error("no painter");
  // A land of many plots, the yard owning the homestead's few, away from the land's corner.
  const { land } = sitedLand({ w: 120, h: 100, ring: 1, at: [30, 30], seed: 1 });
  const yard = create({ land, tier: 4, seed: 1 });
  const L = layout(yard);
  const win = ownedBox(land, L.owned);
  if (win === null) throw new Error("the yard owns no plot");
  expect([win.x0 > 0, win.y0 > 0, win.w < land.w, win.h < land.h]).toEqual([true, true, true, true]);
  // Shown: the owned tiles that have something on them, and nothing on a plot it does not own nor on its bare ground.
  const shown = builtTiles(yard, L.owned, win);
  for (let j = 0; j < win.h; j++)
    for (let i = 0; i < win.w; i++) {
      const at = (win.y0 + j) * land.w + win.x0 + i;
      const mine = L.owned[land.plot[at] ?? NONE] === true;
      expect([shown[j * win.w + i], mine]).toEqual([mine && (yard.kind[at] ?? NONE) !== NONE ? 1 : 0, mine]);
    }
  expect(shown.some((s) => s === 1)).toBe(true);
  // Drawn at its land's corner on the picture moved by the box's corner, the box's size.
  const n = { yard, layout: L, x: 40, y: 30 };
  card.clear();
  g.begin(null);
  new FarYards().draw(g, [n], P);
  g.end();
  const drawn = card.batches.flatMap((b) => b.boxes).find((b) => b.sw === win.w * P && b.sh === win.h * P);
  expect(drawn && [drawn.x, drawn.y, drawn.w, drawn.h]).toEqual([
    40 + win.x0 * P,
    30 + win.y0 * P,
    win.w * P,
    win.h * P,
  ]);
});

test("a tunnel under bare ground keeps the tiles it passes under on the far plan, between its two mouths", () => {
  const yard = create({ land: bareLand(18, 9, [[2, 4, "deadfall"]], [12, 4]), tier: 4, seed: 1 });
  must(yard, { do: "stand", pieces: [{ kind: "tunnel", x: 2, y: 6, dir: 0, span: 2, grade: 1 }] });
  const L = layout(yard);
  const shown = builtTiles(yard, L.owned);
  const at = (x: number, y: number): number => shown[y * yard.land.w + x] ?? 0;
  // Its two mouths, and the two tiles of bare ground it passes under: the plan's dots there.
  expect([at(2, 6), at(3, 6), at(4, 6), at(5, 6)]).toEqual([1, 1, 1, 1]);
  expect([yard.kind[6 * yard.land.w + 3], yard.kind[6 * yard.land.w + 4]]).toEqual([NONE, NONE]);
  // Bare ground beside it is not shown.
  expect([at(3, 5), at(3, 7), at(6, 6)]).toEqual([0, 0, 0]);
});
