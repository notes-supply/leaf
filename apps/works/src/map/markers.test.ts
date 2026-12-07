/**
 * Carts and people at the far rungs (`map/markers.ts`): forty carts coming into a town's mouth and a
 * few people there are drawn with no marker over another, the people never hidden, and every cart
 * drawn or counted in a stack, those under a person too (`cartGroups`); and the people marked are
 * those the country's room says you hear (`crowd.ts`), on foot or driving (`markCrowd`).
 */
import { describe, expect, test } from "bun:test";

import { PIXEL_UNITS } from "@sequoia-leaf/core";
import type { CountryLive } from "@sequoia-leaf/kit/country.ts";
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";

import { Crowd } from "../figure/crowd.ts";
import { cartGroups, goodsCart, markCrowd } from "./markers.ts";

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

/** Somebody in the country's room, by their number there. */
const member = (id: number, name: string) => ({ id, player: `p-${id}`, name, rank: "Recruit", guest: false });

describe("people at the far rungs", () => {
  test("are those the country's room says you hear, each a figure in gold, nosed the way they face", () => {
    // Two heard besides you: one on foot facing right at (100, 200), one driving up at (400, 300).
    const going = {
      2: { x: 100, y: 200, facing: 2, mode: "foot" },
      3: { x: 400, y: 300, facing: 3, mode: "trap" },
    } as const;
    const room: CountryLive = {
      people: () => new Map(),
      marks: () => new Map(),
      you: () => 1,
      move: () => {},
      act: () => {},
      watch: () => {},
      sample: (id) => {
        const m = id === 2 || id === 3 ? going[id] : undefined;
        if (m === undefined) return null;
        return { ...m, x: m.x * PIXEL_UNITS, y: m.y * PIXEL_UNITS, vx: 0, vy: 0, pose: 0, flags: 0, jump: 0 };
      },
      state: () => ({ at: "in" }),
      close: () => {},
    };
    const crowd = new Crowd();
    crowd.room = room;
    crowd.ears.welcome?.(1, [member(1, "You"), member(2, "Birchwood"), member(3, "Mossling")]);
    crowd.step(1, { x: 0, y: 0 });
    expect(crowd.seen().map((f) => f.name)).toEqual(["Birchwood", "Mossling"]);
    const rects: { x: number; y: number; w: number; colour: string }[] = [];
    const pen: Pen = { rect: (x, y, w, _h, colour) => void rects.push({ x, y, w, colour }), pic: () => {} };
    // The page's pixels as the screen's, one to one; one screen pixel a word pixel, so two a marker pixel.
    markCrowd(pen, (x, y) => ({ x, y }), 1, crowd.seen());
    const gold = (cx: number, cy: number) =>
      rects.filter((r) => r.colour === GOLD[2] && Math.abs(r.x - cx) < 10 && Math.abs(r.y - cy) < 12);
    expect(gold(100, 200).length).toBeGreaterThan(0);
    expect(gold(400, 300).length).toBeGreaterThan(0);
    // Each nose is a square of ink (two marker pixels, 4 screen pixels) just past the figure (7 by 9 marker pixels), the way they face: right of the first, above the second.
    const nose = (x: number, y: number) => rects.some((r) => r.colour === INK && r.w === 4 && r.x === x && r.y === y);
    expect([nose(108, 198), nose(398, 286)]).toEqual([true, true]);
  });
});

/** Where the pony stands in a cart's picture: the middle of its letters across, from the picture's middle. */
const ponyAt = (rows: readonly string[]): number => {
  const across = rows.flatMap((r) => r.split("").flatMap((l, i) => (l === "h" ? [i] : [])));
  return across.reduce((a, b) => a + b, 0) / across.length - ((rows[0]?.length ?? 0) - 1) / 2;
};

describe("a goods cart far out", () => {
  test("is a pony ahead of a cart on its wheel, facing the way it goes, a crate on it going out and none coming back", () => {
    const [east, west] = [goodsCart(true, 0), goodsCart(true, Math.PI)];
    // The pony ahead: east of the middle going east, west of it going west; the wheel (`B`) under the bed behind.
    expect(ponyAt(east)).toBeGreaterThan(2);
    expect(ponyAt(west)).toBeLessThan(-2);
    expect(west).toEqual(east.map((r) => r.split("").toReversed().join("")));
    // Loaded, a crate (`c`) on the bed; empty, none.
    expect(east.join("").includes("c")).toBe(true);
    expect(goodsCart(false, 0).join("").includes("c")).toBe(false);
    // North and south a cart shows a side as near: east, unless it leans west.
    expect([goodsCart(true, -Math.PI / 2), goodsCart(true, (3 * Math.PI) / 4)]).toEqual([east, west]);
  });
});
