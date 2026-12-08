/**
 * The floor on the screen (`floor.ts`), on the guild's land of nine plots by nine: a yard alone.
 * There is no canvas and no graphics card here: stand-ins (`@sequoia-leaf/kit/standin-gl.ts`) keep
 * each canvas's size and write down what the card is asked, and the ground's painting is watched for
 * the boxes it paints (`test/floor-watch.ts`). `floor-window.test.ts` has the window over ground
 * that goes on every way.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { area, bitsOf, card, frame, laidRight, settle, watched } from "../test/floor-watch.ts";
import { TILE } from "./art/belts.ts";
import { makeGround } from "./art/ground.ts";
import { floorOf } from "./figure/dust.ts";
import { DRIVE } from "./figure/feel.ts";
import { CHUNK, type Hands, handsNow, handsOf } from "./floor.ts";
import type { Box, Cleared, GroundSource } from "./ground-source.ts";
import { runAt, toCountry } from "./origin.ts";
import { labelLeft } from "./ui/mapprice.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

/** Whose the guild's land is: `cleared` the plots cleared, none being cleared unless `clearing`. */
const hands = (cleared: Cleared, clearing: readonly number[] = []): Hands =>
  handsOf(LAND.plots.length, cleared, clearing);
const ALL = (): boolean => true;

/** The Long Meadow, a plot of four chunks exactly, as a view; and its place in the land's list. */
const meadow = LAND.plots.findIndex((q) => q.name === "Long Meadow");
const MEADOW_PLOT = must(LAND.plots[meadow], "meadow");
const MEADOW = { x: MEADOW_PLOT.x * TILE, y: MEADOW_PLOT.y * TILE, w: 2 * CHUNK.w, h: 2 * CHUNK.h };
/** The chunks of the guild land's ground, the land and the forest round it: the first and last column and row. */
const GROUND = (() => {
  const b = makeGround(LAND).bounds;
  const first = { c: Math.floor(b.x / CHUNK.w), r: Math.floor(b.y / CHUNK.h) };
  const last = { c: Math.floor((b.x + b.w - 1) / CHUNK.w), r: Math.floor((b.y + b.h - 1) / CHUNK.h) };
  return { c0: first.c, r0: first.r, c1: last.c, r1: last.r, across: last.c - first.c + 1, down: last.r - first.r + 1 };
})();
/** A phone's view at the size that suits it, its middle on a tile. */
const viewAt = (tx: number, ty: number): Box => ({ x: tx * TILE - 90, y: ty * TILE - 200, w: 181, h: 401 });

/** Ground that goes on every way, keyed and painted by where a box lies in the country, as the country's is (`art/sited.ts`). */
const COUNTRY: GroundSource = {
  bounds: null,
  key: (b) => {
    const at = toCountry(b.x, b.y);
    return `${at.x},${at.y}`;
  },
  rough: () => "#3b4a3a",
  *painting(g, b) {
    g.fillStyle = "#4a5a48";
    g.fillRect(0, 0, b.w, b.h);
    yield;
  },
};

describe("the floor on the screen", () => {
  test("the first frame paints all of its view before it is laid, and lays exactly the view", () => {
    const w = watched(makeGround(LAND));
    const view = viewAt(56, 42);
    const first = frame(w, view, hands(ALL));
    // Two chunks across and six down cover a view of 181 by 401 here.
    expect(first.painted).toBe(12);
    expect(first.copied).toBe(12);
    expect(area(first.drawn)).toBe(view.w * view.h);
    // The same view again paints nothing.
    expect(frame(w, view, hands(ALL)).painted).toBe(0);
  });

  test("painted ready before the first frame, a step at a time, the view's ground is all there and that frame paints none of it", () => {
    const w = watched(makeGround(LAND));
    const view = viewAt(56, 42);
    let steps = 0;
    for (const _ of w.floor.ready(view, hands(ALL))) steps++;
    // Each of the twelve chunks is painted over several steps, the browser given a turn between them.
    expect(steps).toBeGreaterThan(12);
    expect(w.painted).toHaveLength(12);
    const first = frame(w, view, hands(ALL));
    expect([first.painted, area(first.drawn)]).toEqual([0, view.w * view.h]);
  });

  test("a view that has outrun the painting is painted before it is laid: no frame lays ground that is not painted", () => {
    const w = watched(makeGround(LAND));
    frame(w, viewAt(56, 42), hands(ALL));
    const far = viewAt(8, 70);
    const moved = frame(w, far, hands(ALL));
    // Two chunks across and five down, there: each painted, and copied to its own place on the card, before the view is laid.
    expect(moved.painted).toBe(10);
    expect(new Set(card.copied.map((c) => `${c.x},${c.y}`)).size).toBe(10);
    expect(area(moved.drawn)).toBe(far.w * far.h);
  });

  test("no frame waits more than 50 ms for its ground: what it could not paint is laid in flat colours, and the frames after paint it", () => {
    // Each chunk takes 20 ms: three fit before 50 ms have gone.
    const w = watched(makeGround(LAND), 20);
    const view: Box = { x: 512, y: 384, w: 512, h: 384 };
    const first = frame(w, view, hands(ALL));
    expect(first.painted).toBe(3);
    // What you see is not whole yet: the floor says so (the far maps wait for it, `main.ts`).
    expect(w.floor.shown).toBe(false);
    // The view is 4 chunks by 4: the sheet laid whole, and over the 13 not painted a box a tile, 48 each.
    const flat = first.drawn.filter((b) => b.sw === 1 && b.sh === 1);
    expect(flat.length).toBe(13 * 48);
    expect(area(flat.filter((b) => b.w === 16))).toBe(13 * CHUNK.w * CHUNK.h);
    // The nearest the middle of the view were painted first.
    const mid = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    for (const b of w.painted) expect(Math.hypot(b.x + b.w / 2 - mid.x, b.y + b.h / 2 - mid.y)).toBeLessThan(CHUNK.w);
    // Five more frames and it is whole: nothing flat is laid, and nothing more painted.
    for (let k = 0; k < 5; k++) frame(w, view, hands(ALL));
    const whole = frame(w, view, hands(ALL));
    expect([whole.painted, whole.drawn.length]).toEqual([0, 1]);
    // The view whole, though the window round it is still to be painted ahead: shown.
    expect([w.floor.shown, w.floor.waiting > 0]).toEqual([true, true]);
  });

  test("a yard alone's whole ground is its window: it is painted ahead and kept, and once it is, a view anywhere paints nothing", () => {
    const w = watched(makeGround(LAND));
    frame(w, viewAt(56, 42), hands(ALL));
    // The land and the forest round it are 20 chunks by 20: the window is exactly those, the sheet the whole ground was always kept on.
    expect([GROUND.across, GROUND.down]).toEqual([20, 20]);
    expect(card.textures.get(w.sheet)).toMatchObject({ w: GROUND.across * CHUNK.w, h: GROUND.down * CHUNK.h });
    expect(w.floor.waiting).toBeGreaterThan(300);
    settle(w, hands(ALL));
    expect(w.floor.waiting).toBe(0);
    for (const [tx, ty] of [
      [3, 3],
      [140, 3],
      [3, 104],
      [140, 104],
      [72, 54],
    ] as const)
      expect(frame(w, viewAt(tx, ty), hands(ALL)).painted).toBe(0);
    // And painting ahead looks for nothing more.
    w.painted.length = 0;
    w.floor.paintAhead(hands(ALL), viewAt(56, 42), 50);
    expect(w.painted.length).toBe(0);
  });

  test("painting ahead follows the camera, though a yard alone's window never moves: panned at a trap's speed straight after opening, its frames paint next to nothing", () => {
    // Each chunk takes 2.7 ms, a frame's own work 3 ms; the page opened over the depot, and the camera sets off east from the land's top.
    const w = watched(makeGround(LAND), 2.7);
    for (const _ of w.floor.ready(viewAt(56, 42), hands(ALL)));
    let painted = 0;
    for (let k = 0; k < 120; k++) {
      const began = w.clock.at;
      w.clock.at += 3;
      const view: Box = { x: Math.floor(36 + (k * DRIVE.road) / 60), y: 190, w: 427, h: 219 };
      const f = frame(w, view, hands(ALL));
      // The first frame is a jump across the land, and paints its whole view.
      if (k > 0) painted += f.painted;
      w.floor.paintAhead(hands(ALL), view, began);
      w.clock.at = Math.max(w.clock.at, began + 1000 / 60);
    }
    // The floor that kept the whole ground painted three here (nearest the view's middle, each step).
    expect(painted).toBeLessThanOrEqual(3);
  });

  test("painting ahead goes nearest the view first", () => {
    const w = watched(makeGround(LAND));
    const mid = { x: 20 * TILE, y: 60 * TILE };
    w.floor.paintAhead(hands(ALL), { x: mid.x - 1, y: mid.y - 1, w: 2, h: 2 }, 50);
    const first = must(w.painted[0], "a chunk painted");
    expect(Math.hypot(first.x + first.w / 2 - mid.x, first.y + first.h / 2 - mid.y)).toBeLessThan(CHUNK.w);
  });

  test("a plot that changes hands is painted for its new owner before the frame is laid, and only that plot", () => {
    const w = watched(makeGround(LAND));
    const owned = new Set(LAND.plots.map((_, n) => n));
    settle(
      w,
      hands((n) => owned.has(n)),
    );
    owned.delete(meadow);
    const after = frame(
      w,
      MEADOW,
      hands((n) => owned.has(n)),
    );
    expect(after.painted).toBe(4);
    const plot = MEADOW_PLOT;
    const inside = (b: Box): boolean =>
      b.x >= plot.x * TILE &&
      b.y >= plot.y * TILE &&
      b.x + b.w <= (plot.x + plot.w) * TILE &&
      b.y + b.h <= (plot.y + plot.h) * TILE;
    expect(w.painted.filter((b) => !inside(b))).toEqual([]);
  });

  test("a plot being cleared has its chunks as they will be painted once, laid within the plot, and made the ground when it is done without painting again", () => {
    const w = watched(makeGround(LAND));
    const before: Cleared = (n) => n !== meadow;
    settle(w, hands(before));
    // Bought: the ground stays as it was, and the plot's four chunks are painted beside it.
    const clearing = frame(w, MEADOW, hands(before, [meadow]));
    expect(clearing.painted).toBe(4);
    card.clear();
    w.p.begin(null);
    w.floor.layClearing(MEADOW, LAND, meadow);
    w.p.end();
    const laid = card.batches.flatMap((b) => b.boxes);
    expect(area(laid)).toBe(MEADOW.w * MEADOW.h);
    // The next frame of the clearing paints nothing more.
    expect(frame(w, MEADOW, hands(before, [meadow])).painted).toBe(0);
    // Done: the same four pictures are copied to the ground.
    const done = frame(w, MEADOW, hands(ALL));
    expect([done.painted, done.copied]).toEqual([0, 4]);
    expect(w.floor.waiting).toBe(0);
  });

  test("after the card took everything back and returned, the next frame paints its view before laying it", () => {
    const w = watched(makeGround(LAND));
    const view = viewAt(56, 42);
    settle(w, hands(ALL));
    expect(frame(w, view, hands(ALL)).painted).toBe(0);
    // The painter tells the floor itself that the card is back, empty.
    card.lose();
    card.restore();
    const back = frame(w, view, hands(ALL));
    expect([back.painted, back.copied]).toEqual([12, 12]);
    expect(area(back.drawn)).toBe(view.w * view.h);
  });

  test("on a card whose largest texture is under 2,048 pixels, the window is that small, and a view across where it wraps is laid whole in four parts", () => {
    card.most = 1024;
    const w = watched(makeGround(LAND));
    card.most = 4096;
    const view: Box = { x: 800, y: 700, w: 400, h: 300 };
    const across = frame(w, view, hands(ALL));
    expect(area(across.drawn)).toBe(view.w * view.h);
    expect(across.parts.length).toBe(4);
    expect(new Set(card.batches.map((b) => b.from))).toEqual(new Set([w.sheet]));
    const sheet = must(card.textures.get(w.sheet), "the sheet");
    expect(Math.max(sheet.w, sheet.h)).toBeLessThanOrEqual(1024);
    laidRight(w, view, across.parts, hands(ALL));
  });

  test("when another yard runs, the page's places move and the chunks with them: a view of the same place in the country paints nothing again, and shows what it showed; a view of another place paints its own", () => {
    const w = watched(COUNTRY);
    const view = viewAt(56, 42);
    frame(w, view, hands(ALL));
    settle(w, hands(ALL), view);
    // Another yard runs, its corner 4,096 pixels east and 96 south of this one's (a whole number of tiles, as a site's is).
    const d = { x: 4096, y: 96 };
    runAt(d);
    try {
      const same = { ...view, x: view.x - d.x, y: view.y - d.y };
      const f = frame(w, same, hands(ALL));
      expect(f.painted).toBe(0);
      // Each part laid shows the chunk painted for that place of the country, its key what the source says of it now.
      for (const part of f.parts) {
        const shown = must(
          w.places.get(`${part.sx - (part.sx % CHUNK.w)},${part.sy - (part.sy % CHUNK.h)}`),
          "a picture",
        );
        const now = { ...shown.box, x: shown.box.x - d.x, y: shown.box.y - d.y };
        expect(shown.key).toBe(w.src.key(now, ALL));
      }
      expect(frame(w, view, hands(ALL)).painted).toBeGreaterThan(0);
    } finally {
      runAt({ x: 0, y: 0 });
    }
  });
});

describe("a yard alone, as the floor that kept its whole ground painted and laid it", () => {
  test("each chunk of the ground is painted once, at the same boxes, for the plots cleared; and every pixel of a view comes from its own chunk", () => {
    const w = watched(makeGround(LAND));
    const owned = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 16, 31]);
    const cleared: Cleared = (n) => owned.has(n) && n !== 16;
    const now = hands(cleared, [16]);
    frame(w, viewAt(56, 42), now);
    settle(w, now);
    // The ground's chunks run from the forest's corner (-56, -88), each painted for the plots cleared; and the four
    // chunks under the plot being cleared, a plot two chunks by two, as they will be.
    const expected: string[] = [];
    for (let r = GROUND.r0; r <= GROUND.r1; r++)
      for (let c = GROUND.c0; c <= GROUND.c1; c++) expected.push(`${c * CHUNK.w},${r * CHUNK.h},${bitsOf(cleared)}`);
    const plot = must(LAND.plots[16], "the plot being cleared");
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const)
      expected.push(`${plot.x * TILE + dx * CHUNK.w},${plot.y * TILE + dy * CHUNK.h},${bitsOf((n) => owned.has(n))}`);
    const asked = w.done.map((d) => `${d.box.x},${d.box.y},${d.bits}`);
    expect(asked.toSorted()).toEqual(expected.toSorted());
    expect(w.done.every((d) => d.box.w === CHUNK.w && d.box.h === CHUNK.h)).toBe(true);
    for (const view of [
      viewAt(72, 54),
      { x: -76, y: -108, w: 2460, h: 1910 },
      { x: -80, y: -100, w: 400, h: 300 },
      { x: 2200, y: 1700, w: 400, h: 300 },
      { x: 333, y: 777, w: 517, h: 389 },
    ]) {
      const f = frame(w, view, now);
      expect(f.painted).toBe(0);
      laidRight(w, view, f.parts, now);
      // Within the ground's chunks, the view is laid whole.
      const x0 = Math.max(view.x, GROUND.c0 * CHUNK.w);
      const y0 = Math.max(view.y, GROUND.r0 * CHUNK.h);
      expect(area(f.parts)).toBe(
        (Math.min(view.x + view.w, (GROUND.c1 + 1) * CHUNK.w) - x0) *
          (Math.min(view.y + view.h, (GROUND.r1 + 1) * CHUNK.h) - y0),
      );
    }
  });
});

describe("whose the land is", () => {
  test("a plot being cleared that is not the yard's (Leaf put the purchase back) stops clearing at once", () => {
    const owned = LAND.plots.map((_, n) => n !== meadow);
    const plot = LAND.plots[meadow]?.plot;
    const clearing = new Map(plot === undefined ? [] : [[plot, { at: 0, x: 0, y: 0 }]]);
    const h = handsNow({ owned, signs: [], yard: { land: LAND } }, clearing);
    expect([h.clearing, clearing.size, h.cleared(meadow)]).toEqual([[], 0, false]);
  });
});

describe("the dust a foot raises", () => {
  test("finds the floor's colour under the foot without making a picture", () => {
    const under = floorOf(makeGround(LAND));
    const quarry = LAND.plots.find((q) => q.name === "The Old Quarry");
    const before = card.canvases;
    for (let k = 0; k < 64; k++)
      expect(under(((quarry?.x ?? 0) + 5) * TILE + k, ((quarry?.y ?? 0) + 3) * TILE + k)).not.toBeNull();
    expect(card.canvases - before).toBe(0);
  });
});

describe("a price on the map", () => {
  test("stays inside the map, its coin's edge and its writing's too, wherever its plot is", () => {
    for (const [cx, wide, mapW] of [
      [24, 52, 336],
      [312, 52, 336],
      [168, 52, 336],
      [24, 26, 144],
    ] as const) {
      const left = labelLeft(cx, wide, mapW);
      expect([left - 1 >= 0, left + 7 + wide + 1 <= mapW]).toEqual([true, true]);
    }
    // Where it fits, it is centred as it always was.
    expect(labelLeft(168, 52, 336)).toBe(Math.round(168 - 59 / 2));
  });
});
