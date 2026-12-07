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
import { cartGroups, cartSizeAt, cartsShown, goodsCart, type Rect, stackBoxes, type Way } from "./cartmarks.ts";
import { markCrowd } from "./markers.ts";

/** Screen pixels a marker pixel (2 word pixels, 3 screen pixels a word pixel), and a person's marker. */
const P = 6;
const PERSON = { w: 7 * P, h: 9 * P };

/** What carts are drawn (their groups' leads and the bed-ends behind each), as boxes, by group: carts showing their east side, or the way said. */
function drawnBoxes(
  carts: readonly { x: number; y: number; way?: Way }[],
  people: readonly { x: number; y: number }[],
) {
  const room = (k: number) => stackBoxes(carts[k] ?? { x: 0, y: 0 }, carts[k]?.way ?? "east", P);
  const groups = cartGroups(carts, people, room, PERSON);
  const boxes = groups.map((gr) =>
    stackBoxes(carts[gr.lead] ?? { x: 0, y: 0 }, carts[gr.lead]?.way ?? "east", P, Math.min(2, gr.count - 1)),
  );
  return { groups, boxes };
}
const overlaps = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

/** No group's drawn boxes over another group's, nor over a person. */
function apart(boxes: readonly (readonly Rect[])[], people: readonly { x: number; y: number }[]): boolean {
  const them = people.map((f) => ({ ...f, ...PERSON }));
  return boxes.every(
    (mine, i) =>
      boxes.every((theirs, j) => i === j || !mine.some((a) => theirs.some((b) => overlaps(a, b)))) &&
      !mine.some((a) => them.some((f) => overlaps(a, f))),
  );
}

describe("carts where they crowd", () => {
  test("forty coming into a town's mouth, three people there: no marker over another, nobody hidden, every cart drawn or counted", () => {
    // Four roads into the mouth at (1000, 600), ten carts on each, closer together the nearer the mouth.
    const roads: readonly (readonly [number, number])[] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0.7, -0.7],
    ];
    const carts = roads.flatMap(([dx, dy]) =>
      Array.from({ length: 10 }, (_, k) => {
        const d = 8 + k * k * 4;
        // Each going into the mouth: the way it shows, as `wayOf` gives it.
        const way: Way = dx > 0.5 ? "west" : dx < -0.5 ? "east" : dy > 0 ? "north" : "south";
        return { x: 1000 + dx * d, y: 600 + dy * d, way };
      }),
    );
    const people = [
      { x: 990, y: 610 },
      { x: 1100, y: 560 },
      { x: 1300, y: 600 },
    ];
    const { groups, boxes } = drawnBoxes(carts, people);
    // No cart drawn over another, not a bed-end behind one either, nor over a person, but one under a person with no stack to join.
    expect(apart(boxes, people)).toBe(true);
    // Every cart drawn or counted in a stack: those under a person too.
    expect(groups.reduce((n, gr) => n + gr.count, 0)).toBe(40);
    // A crowd is one marker, stacked: far fewer than forty drawn.
    expect(groups.length).toBeLessThan(20);
    expect(groups.some((gr) => gr.count >= 4)).toBe(true);
  });

  test("a stack's bed-ends never lie on another cart: carts just behind a stack join it", () => {
    // Two at one spot and one just behind them (east-going, so behind is west); then one ahead, two at the spot ahead of it.
    const cases: readonly (readonly { x: number; y: number; way?: Way }[])[] = [
      [
        { x: 100, y: 100 },
        { x: 101, y: 100 },
        { x: 84, y: 100 },
      ],
      [
        { x: 100, y: 100 },
        { x: 114, y: 100 },
        { x: 115, y: 100 },
      ],
      [
        { x: 300, y: 300, way: "west" },
        { x: 301, y: 300, way: "west" },
        { x: 316, y: 300, way: "west" },
      ],
      [
        { x: 500, y: 500, way: "south" },
        { x: 500, y: 501, way: "south" },
        { x: 506, y: 488, way: "south" },
      ],
      [
        { x: 700, y: 500, way: "north" },
        { x: 700, y: 499, way: "north" },
        { x: 706, y: 512, way: "north" },
      ],
    ];
    for (const carts of cases) {
      const { groups, boxes } = drawnBoxes(carts, []);
      expect(apart(boxes, [])).toBe(true);
      expect(groups.reduce((n, gr) => n + gr.count, 0)).toBe(3);
    }
  });

  test("carts apart on an open road are each drawn alone", () => {
    const carts = Array.from({ length: 10 }, (_, k) => ({ x: k * 200, y: 300 }));
    expect(drawnBoxes(carts, []).groups.map((gr) => gr.count)).toEqual(Array.from({ length: 10 }, () => 1));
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

/** The rows of a cart's picture the pony is on, and its wheels. */
const ponyRows = (rows: readonly string[]): number[] => rows.flatMap((r, j) => (r.includes("h") ? [j] : []));
const wheelRows = (rows: readonly string[]): number[] => rows.flatMap((r, j) => (r.includes("B") ? [j] : []));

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
    // Leaning east or west, its side; straight north or south (within an eighth), its back or its front, as near.
    expect([goodsCart(true, Math.PI / 4), goodsCart(true, (3 * Math.PI) / 4)]).toEqual([east, west]);
    const [south, north] = [goodsCart(true, Math.PI / 2), goodsCart(true, -Math.PI / 2)];
    // Coming south the pony is before the cart, below it; going north, beyond it, above.
    expect(Math.min(...ponyRows(south))).toBeGreaterThanOrEqual(Math.min(...wheelRows(south)));
    expect(Math.max(...ponyRows(north))).toBeLessThan(Math.min(...wheelRows(north)));
    expect([
      south.join("").includes("c"),
      goodsCart(false, Math.PI / 2)
        .join("")
        .includes("c"),
    ]).toEqual([true, false]);
  });
});

/** A picture's width, in its pixels. */
const width = (rows: readonly string[]): number => Math.max(...rows.map((r) => r.length));
/** A town's square on the page, from (100, 100) to (150, 130). */
const onSquare = (x: number, y: number): boolean => x >= 100 && x < 150 && y >= 100 && y < 130;

describe("carts at each rung", () => {
  test("are the big marker at the Site rung, a small one half as long at the Town rung, and none at the Country rung", () => {
    // Pixels a tile: the driving rung (6, 5, 4), the Site rung's last (2), the Town rung (1, 1/2), the Country rung (1/8).
    expect([6, 5, 4, 2, 1, 0.5, 0.125].map(cartSizeAt)).toEqual(["big", "big", "big", "big", "small", "small", null]);
    const [big, small] = [goodsCart(true, 0, "big"), goodsCart(true, 0, "small")];
    expect(width(small) * 2).toBeLessThanOrEqual(width(big) + 1);
    expect(small.length * 2).toBeLessThanOrEqual(big.length + 1);
    // Still a pony ahead of a cart, loaded or not, each of the four ways.
    for (const head of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const [loaded, empty] = [goodsCart(true, head, "small"), goodsCart(false, head, "small")];
      expect([loaded.join("").includes("h"), loaded.join("").includes("b"), loaded.join("").includes("c")]).toEqual([
        true,
        true,
        true,
      ]);
      expect(empty.join("").includes("c")).toBe(false);
    }
    expect(ponyAt(goodsCart(true, 0, "small"))).toBeGreaterThan(0);
    expect(ponyAt(goodsCart(true, Math.PI, "small"))).toBeLessThan(0);
  });

  test("at the Town rung, none on a town's square, so where they crowd the square stays clear; all at the Site rung, none at the Country rung", () => {
    // A square from (100, 100) to (150, 130) on the page (`onSquare`); carts in it and round it.
    const [west, inside, corner, east] = [
      { x: 90, y: 110 },
      { x: 110, y: 110 },
      { x: 149, y: 129 },
      { x: 160, y: 120 },
    ];
    const carts = [west, inside, corner, east];
    expect(cartsShown(carts, "small", onSquare)).toEqual([west, east]);
    expect(cartsShown(carts, "big", onSquare)).toEqual(carts);
    expect(cartsShown(carts, null, onSquare)).toEqual([]);
  });
});
