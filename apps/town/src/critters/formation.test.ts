import { describe, expect, it } from "bun:test";

import { placesOf, spotOf } from "./formation.ts";

const FREE = { x: 40, y: 10, w: 150, h: 84 };
const FEET = 70;
/** A side of so many in front and so many at the back, seated from the middle out as the fight seats them. */
const side = (which: 0 | 1, front: number, back: number, from: number) => [
  ...[3, 2, 4, 1, 5, 0].slice(0, front).map((seat, i) => ({ id: from + i, side: which, seat, summoned: false })),
  ...[24, 23, 25, 22, 26, 21]
    .slice(0, back)
    .map((seat, i) => ({ id: from + 10 + i, side: which, seat, summoned: false })),
];

describe("where critters stand in a watched match", () => {
  it("keeps each side on its own ground and on the way, the back behind the front, and nobody on top of another", () => {
    for (const [front, back] of [
      [3, 0],
      [6, 0],
      [2, 2],
      [3, 3],
      [0, 6],
      [1, 5],
      [4, 2],
    ] as const) {
      const units = [...side(0, front, back, 0), ...side(1, back, front, 100)];
      const places = placesOf(units);
      expect(places.size).toBe(units.length);
      const spots = units.map((u) => {
        const p = places.get(u.id);
        if (!p) throw new Error("no place");
        return { u, p, at: spotOf(p, FREE, FEET) };
      });
      const middle = FREE.x + FREE.w / 2;
      for (const s of spots) {
        expect(s.u.side === 0 ? s.at.x < middle - 16 : s.at.x > middle + 16).toBe(true);
        expect(s.at.x).toBeGreaterThan(FREE.x + 8);
        expect(s.at.x).toBeLessThan(FREE.x + FREE.w - 8);
        // The way through a habitat is 12 pixels deep, the feet 7 from its far edge: nobody stands far off it.
        expect(s.at.y).toBeGreaterThanOrEqual(FEET - 10);
        expect(s.at.y).toBeLessThanOrEqual(FEET + 8);
      }
      // Whoever the fight seats at the back stands farther from the middle than everyone of its side in front.
      for (const b of spots.filter((s) => s.p.row === "back"))
        for (const f of spots.filter((s) => s.p.row === "front" && s.u.side === b.u.side))
          expect(Math.abs(b.at.x - middle)).toBeGreaterThan(Math.abs(f.at.x - middle));
      // No two stand on a spot: a file apart, or a step apart in depth.
      for (const a of spots)
        for (const b of spots)
          if (a !== b) expect(Math.abs(a.at.x - b.at.x) >= 11 || Math.abs(a.at.y - b.at.y) >= 9).toBe(true);
    }
  });

  it("gives one called up in the fight no place of the opening's", () => {
    const places = placesOf([...side(0, 3, 0, 0), { id: 50, side: 0, seat: 9, summoned: true }]);
    expect(places.has(50)).toBe(false);
    expect(places.size).toBe(3);
  });
});
