/**
 * The map's names far out (`map/plates.ts`, `map/ahead.ts`): placed on a sheet as it is made but drawn
 * over the markers each frame, each its own picture, its foot's middle where the plate was placed, the
 * sheet's corner moved to where the view has it. A place's name stands touching its mark, or is left off;
 * it stands in the same place however the view is framed; and a press finds a name where it is drawn
 * (the owner's calls, 12-08).
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { testCountry } from "../../test/country.ts";
import { MapDrawing, type Plate } from "./draw.ts";
import { drawPlaced, HOME_PLATE, homePlate, meet, placePlates, plateAt, platePicture, plateWork } from "./plates.ts";
import type { Bounds } from "./zoom.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

test("a placed plate is drawn as its own picture, its foot's middle where it was placed, moved with the sheet", () => {
  const drawn: { pic: unknown; x: number; y: number }[] = [];
  const recording: Pen = { rect: () => {}, pic: (pic, x, y) => void drawn.push({ pic, x, y }) };
  const placed = [
    { x: 300, y: 200, text: "Guild Town", gold: true },
    { x: 80, y: 60, text: "Fox Meadow", gold: false },
  ];
  drawPlaced(recording, placed, 2, -50, 30);
  const [town, home] = [platePicture("Guild Town", true, 2), platePicture("Fox Meadow", false, 2)];
  expect(drawn).toEqual([
    { pic: town, x: Math.round(-50 + 300 - town.width / 2), y: 30 + 200 - town.height },
    { pic: home, x: Math.round(-50 + 80 - home.width / 2), y: 30 + 60 - home.height },
  ]);
  // The same plate is the same picture, made once.
  expect(platePicture("Guild Town", true, 2)).toBe(town);
  expect(platePicture("Guild Town", false, 2)).not.toBe(town);
});

/** A town's name, its mark a box 20 pixels wide and 16 tall about (`x`, `y`). */
const town = (text: string, x: number, y: number, rank = 0.5): Plate => ({
  x,
  y,
  text,
  gold: true,
  rank,
  of: { town: x },
  mark: { x0: x - 10, y0: y - 8, x1: x + 10, y1: y + 8 },
});
/** Whether a stand-in measures words as a 2D canvas does. */
const measures = (g: object): g is CanvasRenderingContext2D => "measureText" in g;
/** A pen for measuring words as the page's font does, near enough: each letter half the font's size wide (the stand-in canvases measure none). */
function pen(): CanvasRenderingContext2D {
  const g = {
    font: "",
    measureText(text: string) {
      return { width: text.length * Number.parseFloat(this.font) * 0.5 };
    },
  };
  if (!measures(g)) throw new Error("no pen");
  return g;
}
/** The box a placed plate takes, as `plates.ts` has it: its foot the middle of its bottom edge, 12 pixels of letters tall. */
const boxOf = (p: { x: number; y: number; w?: number }, px: number): Bounds => ({
  x0: p.x - (p.w ?? 0) / 2 - px,
  y0: p.y - 13 * px,
  x1: p.x + (p.w ?? 0) / 2 + px,
  y1: p.y + px,
});
/** How far apart two boxes are, 0 where they meet. */
const apart = (a: Bounds, b: Bounds): number =>
  Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));

describe("placing the map's names", () => {
  test("a town's name stands touching its mark: under it, else over it, else beside it, never further than its own height, never over a mark", () => {
    const px = 2;
    // Three towns in a row 60 pixels apart, a fourth just under the first: names crowd round the marks.
    const towns = [
      town("Broadfield", 300, 300, 0.4),
      town("Thornridge", 360, 300),
      town("Westby", 420, 300),
      town("Elmwood", 300, 340),
    ];
    const placed = placePlates(pen(), towns, px);
    expect(placed.length).toBeGreaterThan(2);
    for (const p of placed) {
      const mine = towns.find((t) => t.text === p.text);
      if (mine?.mark === undefined) throw new Error("no mark");
      // A pixel of the letters from its own mark: touching it, never off by its own height.
      expect([p.text, apart(boxOf(p, px), mine.mark) > 0, apart(boxOf(p, px), mine.mark) <= 12 * px]).toEqual([
        p.text,
        true,
        true,
      ]);
      for (const t of towns)
        expect([p.text, t.text, meet(boxOf(p, px), t.mark ?? boxOf(p, px))]).toEqual([p.text, t.text, false]);
    }
  });

  test("a name with nowhere free beside its mark is left off, its mark still there; never moved to stand by another town's mark", () => {
    const px = 2;
    // A town whose mark is hemmed in on every side by other towns' marks, a few pixels off: no side of it is free.
    const hemmed = town("Southwood", 500, 300, 0.1);
    const round = [
      town("North", 500, 278),
      town("South", 500, 322),
      town("Eastend", 522, 300),
      town("Westend", 478, 300),
    ];
    const placed = placePlates(pen(), [hemmed, ...round], px);
    expect(placed.map((p) => p.text)).not.toContain("Southwood");
  });

  test("where your home's mark meets the capital's, both names stand touching the two, your home's first", () => {
    const px = 2;
    // Your home's mark (your marker's reach) on the capital's, as at the Country rung.
    const home = { ...town("Your home: Kestrel Croft", 500, 300, -1), mark: { x0: 480, y0: 280, x1: 520, y1: 320 } };
    const capital = { ...town("Guild Town", 504, 296, 0), mark: { x0: 490, y0: 285, x1: 518, y1: 307 } };
    const placed = placePlates(pen(), [capital, home], px);
    expect(placed.map((p) => p.text)).toEqual(["Your home: Kestrel Croft", "Guild Town"]);
    const both = { x0: 480, y0: 280, x1: 520, y1: 320 };
    for (const p of placed)
      expect([p.text, apart(boxOf(p, px), both) > 0 && apart(boxOf(p, px), both) <= 12 * px]).toEqual([p.text, true]);
    // Your home's under them, the capital's over them.
    expect(placed.map((p) => p.y > 320)).toEqual([true, false]);
  });

  test("where a name stands is the place's and the rung's alone: the same however the view is framed, on the test country's towns", () => {
    const { layout } = testCountry();
    const map = new MapDrawing({
      land: { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 },
      outline: () => {
        throw new Error("no site");
      },
      sitesIn: () => [],
      lines: () => [],
      squares: () =>
        layout.towns.map((t) => ({
          id: t.id,
          x: t.x,
          y: t.y,
          w: t.square[0],
          h: t.square[1],
          name: `Town ${t.id}`,
          capital: t.id === 0,
          kind: t.kind,
        })),
      props: () => [],
      townMap: null,
      regionMap: null,
    });
    map.lineWidth = 2;
    // The Country rung on a large screen, the view's picture 2560 by 1440 and the margin round it, panned about.
    const s = 1 / 32;
    const at = (dx: number, dy: number) => {
      const sc = {
        s,
        c: { x: Math.round(32_768 * s) - 2048 + dx, y: Math.round(32_768 * s) - 1488 + dy },
        w: 4096,
        h: 2976,
      };
      const placed = placePlates(
        pen(),
        map.plates(
          sc,
          128,
          () => undefined,
          () => null,
          null,
        ),
        2,
      );
      // Each name's foot on the country's grid at the rung: where it stands, whatever the framing.
      return new Map(placed.map((p) => [p.text, `${p.x + sc.c.x},${p.y + sc.c.y}`]));
    };
    const first = at(0, 0);
    expect(first.size).toBeGreaterThan(20);
    const moved: string[] = [];
    for (const [dx, dy] of [
      [300, 0],
      [-450, 120],
      [0, -380],
      [700, 500],
    ] as const) {
      const now = at(dx, dy);
      for (const [text, foot] of now) {
        const was = first.get(text);
        if (was !== undefined && was !== foot) moved.push(`${text}: ${was} to ${foot} panned ${dx},${dy}`);
      }
    }
    expect(moved).toEqual([]);
  });

  test('your home\'s plate says "Your home" and no more, whatever its site is called: short enough to stand by its mark on any screen', () => {
    const plate = homePlate({ x: 200, y: 400 }, { w: 3, h: 3 }, 20, 2_154_594_116);
    expect([plate.text, HOME_PLATE, plate.rank, plate.of]).toEqual([
      "Your home",
      "Your home",
      -1,
      { site: 2_154_594_116 },
    ]);
  });

  test("drawn with the view still, a name the screen's edge would cut is left off: whole or not at all", () => {
    const g = pen();
    const [edge] = placePlates(g, [town("Thornridge", 1260, 300)], 2);
    if (edge === undefined) throw new Error("not placed");
    const drawn: number[] = [];
    const recording: Pen = { rect: () => {}, pic: (_pic, x) => void drawn.push(x) };
    // A screen 1280 wide: the name, under its mark at 1260 across, runs past its right edge.
    expect(drawPlaced(recording, [edge], 2, 0, 0, [], { w: 1280, h: 720 })).toEqual([null]);
    expect(drawn).toEqual([]);
    // Panning: drawn, cut by the edge as a map's names are.
    expect(drawPlaced(recording, [edge], 2, 0, 0, [], null)).toEqual([{ x: edge.x, y: edge.y }]);
    expect(drawn.length).toBe(1);
  });

  test("drawn, a name that would cover you is left off, never moved; a press finds a name where it is drawn, and none where it is not", () => {
    const g = pen();
    const [mid] = placePlates(g, [town("Guild Town", 500, 300)], 2);
    if (mid === undefined) throw new Error("not placed");
    const drawn: { x: number; y: number }[] = [];
    const recording: Pen = { rect: () => {}, pic: (_pic, x, y) => void drawn.push({ x, y }) };
    expect(drawPlaced(recording, [mid], 2, 0, 0)).toEqual([{ x: mid.x, y: mid.y }]);
    expect(plateAt(g, [mid], 2, mid.x, mid.y - 6)?.of).toEqual({ town: 500 });
    // You stand on it: not drawn at all, nowhere else either.
    const you = [{ x0: mid.x - 20, y0: mid.y - 20, x1: mid.x + 20, y1: mid.y + 20 }];
    drawn.length = 0;
    expect(drawPlaced(recording, [mid], 2, 0, 0, you)).toEqual([null]);
    expect(drawn).toEqual([]);
  });
});

test("where each name goes is worked out when the view or what it keeps clear of changes, and drawn from that each frame", () => {
  const drawn: number[] = [];
  const g: Pen = { rect: () => {}, pic: (_pic, x) => void drawn.push(x) };
  const placed = [
    { x: 300, y: 200, text: "Guild Town", gold: true },
    { x: 80, y: 60, text: "Fox Meadow", gold: false },
  ];
  const you = [{ x0: 280, y0: 170, x1: 320, y1: 210 }];
  const was = plateWork.feet;
  for (let k = 0; k < 60; k++) drawPlaced(g, placed, 2, 0, 0, [...you]);
  // Guild Town is under you: left off. Fox Meadow drawn each frame.
  expect([plateWork.feet - was, drawn.length]).toEqual([1, 60]);
  // The view moved: once more; then still again, none.
  for (let k = 0; k < 60; k++) drawPlaced(g, placed, 2, k === 0 ? 0 : 5, 0, [...you]);
  expect(plateWork.feet - was).toBe(2);
  // What it keeps clear of moved (you walked): once more.
  drawPlaced(g, placed, 2, 5, 0, [{ x0: 0, y0: 0, x1: 10, y1: 10 }]);
  expect(plateWork.feet - was).toBe(3);
});
