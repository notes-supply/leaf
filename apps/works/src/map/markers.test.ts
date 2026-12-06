/**
 * Carts at the far rungs where they crowd (`map/markers.ts`, `cartGroups`): forty carts coming into a
 * town's mouth and a few people there are drawn with no marker over another, the people never hidden,
 * and every cart drawn or counted in a stack, those under a person too.
 */
import { describe, expect, test } from "bun:test";

import { cartGroups } from "./markers.ts";

/** A cart's marker and a person's, in screen pixels (2 of a marker's pixels each, 3 screen pixels a word pixel). */
const CART = { w: 7 * 6, h: 6 * 6 };
const PERSON = { w: 7 * 6, h: 9 * 6 };

describe("carts where they crowd", () => {
  test("forty coming into a town's mouth, three people there: no marker over another, nobody hidden, every cart drawn or counted", () => {
    // Four roads into the mouth at (1000, 600), ten carts on each, closer together the nearer the mouth.
    const roads: readonly (readonly [number, number])[] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0.7, -0.7],
    ];
    const carts = roads.flatMap(([dx, dy]) => {
      return Array.from({ length: 10 }, (_, k) => {
        const d = 8 + k * k * 4;
        return { x: 1000 + dx * d, y: 600 + dy * d };
      });
    });
    const people = [
      { x: 990, y: 610 },
      { x: 1100, y: 560 },
      { x: 1300, y: 600 },
    ];
    const groups = cartGroups(carts, people, CART, PERSON);
    const leads = groups.map((gr) => carts[gr.lead] ?? { x: 0, y: 0 });
    // No cart drawn over another, nor over a person.
    for (const [i, a] of leads.entries())
      for (const b of leads.slice(i + 1))
        expect(Math.abs(a.x - b.x) >= CART.w || Math.abs(a.y - b.y) >= CART.h).toBe(true);
    for (const a of leads)
      for (const f of people)
        expect(Math.abs(a.x - f.x) >= (CART.w + PERSON.w) / 2 || Math.abs(a.y - f.y) >= (CART.h + PERSON.h) / 2).toBe(
          true,
        );
    // Every cart drawn or counted in a stack: those under a person too.
    expect(groups.reduce((n, gr) => n + gr.count, 0)).toBe(40);
    // A crowd is one marker, stacked: far fewer than forty drawn.
    expect(groups.length).toBeLessThan(20);
    expect(groups.some((gr) => gr.count >= 4)).toBe(true);
  });

  test("carts apart on an open road are each drawn alone", () => {
    const carts = Array.from({ length: 10 }, (_, k) => ({ x: k * 100, y: 300 }));
    expect(cartGroups(carts, [], CART, PERSON).map((gr) => gr.count)).toEqual(Array.from({ length: 10 }, () => 1));
  });
});
