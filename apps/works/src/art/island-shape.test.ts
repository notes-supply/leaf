import { expect, test } from "bun:test";

import { seedOf } from "@sequoia-leaf/country";

import { type IslandShape, islandShape } from "./island-shape.ts";

// Compare the silhouette at intervals wider than the cracks in the basalt. Colour, plants,
// buildings, the shape's name and the seed itself cannot turn repeats into different rocks.
function profile(shape: IslandShape) {
  return shape.banks.map((b) => [b.left, ...b.foot.filter((_, i) => i % 9 === 0)]).join("/");
}

test("a visitor finds the same rock, even when many members on the tour pin their first island", () => {
  const members = Array.from({ length: 60 }, (_, i) => seedOf("Islander" + i));
  const tour = members.map((owner) => islandShape(owner, 1));
  expect(new Set(tour.map(profile)).size).toBe(members.length);
  expect(members.map((owner) => islandShape(owner, 1))).toEqual(tour);
});

test("one telescope reaches distinct cliffs, with room for both buildings and all the falls", () => {
  const owner = seedOf("Fir");
  const outlines = new Set<string>();
  const widths = new Set<number>();
  const falls = new Set<number>();
  const islets = new Set<number>();
  for (let n = 1; n <= 700; n++) {
    const shape = islandShape(owner, n);
    outlines.add(profile(shape));
    widths.add(shape.banks.reduce((span, b) => span + b.right - b.left + 1, 0));
    falls.add(shape.falls.length);
    islets.add(shape.islets.length);
    for (const point of [shape.lookout, shape.garden]) {
      const bank = shape.banks.find((b) => b.left <= point.x - 20 && b.right >= point.x + 20);
      expect(bank && bank.lawn[point.x - bank.left]).toBe(point.y);
      expect(point.y).toBeGreaterThan(54);
    }
    for (const b of shape.banks) {
      expect(b.foot.every((y, i) => y < 126 && y > (b.edge[i] ?? y))).toBe(true);
    }
    for (const f of shape.falls) {
      expect(shape.banks.some((b) => f.x >= b.left && f.x + f.width <= b.right)).toBe(true);
    }
    for (const s of shape.islets) {
      expect(s.x - s.radius >= 0 && s.x + s.radius < 216 && s.y + s.radius < 128).toBe(true);
    }
  }
  expect(outlines.size).toBe(700);
  expect(widths.size).toBeGreaterThan(30);
  expect(falls.size).toBeGreaterThan(2);
  expect(islets.size).toBeGreaterThan(2);
});
