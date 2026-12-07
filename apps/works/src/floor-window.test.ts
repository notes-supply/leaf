/**
 * The floor as a window (`floor.ts`) over a stand-in source of ground that goes on every way, as the
 * country's will: a camera going at a trap's speed, what the card holds, a place given to a chunk
 * ahead, ground come back to, a key that changes. A chunk takes 2.5 ms to paint (200 ns a pixel, the
 * most any of the country's ground may cost), and a frame's own work 3 ms of the 6 that painting
 * ahead may run to.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { card, frame, laidRight, readCopies, settle, type Watched, watched } from "../test/floor-watch.ts";
import { DRIVE } from "./figure/feel.ts";
import { CHUNK, type Hands, windowSize } from "./floor.ts";
import type { Box, GroundSource } from "./ground-source.ts";
import { natural } from "./zoom.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

/** How long a chunk takes to paint, and a frame's own work before painting ahead, in milliseconds; frames a second; a trap's speed in art pixels a second. */
const PAINT_MS = 2.5;
const WORK_MS = 3;
const HZ = 60;
const SPEED = DRIVE.road;

/** Ground that goes on every way: a chunk's key is "" unless `keys` says otherwise for its corner, and painting it takes `PAINT_MS` in eight steps. */
function endless(clock: { at: number }): GroundSource & { readonly keys: Map<string, string> } {
  const keys = new Map<string, string>();
  return {
    keys,
    bounds: null,
    key: (b) => keys.get(`${b.x},${b.y}`) ?? "",
    *painting() {
      for (let k = 0; k < 8; k++) {
        clock.at += PAINT_MS / 8;
        yield;
      }
    },
    rough: () => "#000000",
  };
}
function onEndless(): Watched & { readonly keys: Map<string, string> } {
  const clock = { at: 0 };
  const src = endless(clock);
  return { ...watched(src, 0, clock), keys: src.keys };
}
const STILL: Hands = { cleared: () => false, clearing: [], whose: "" };

/** The view at the size that suits a screen of so many device pixels, as the page zooms it. */
function naturalView(cw: number, ch: number): { w: number; h: number } {
  const z = natural(cw, ch);
  return { w: Math.ceil(cw / z), h: Math.ceil(ch / z) };
}
const DESKTOP = naturalView(1920, 1080);
const PHONE = naturalView(1170, 2532);

/** A way for the camera: a direction (any length), for so many seconds. */
interface Leg {
  readonly dx: number;
  readonly dy: number;
  readonly s: number;
}

/** A frame of a camera driven along legs: the frame's floor, its view, and how many copies onto the sheet were made by the end of it. */
type Driven = { readonly f: ReturnType<typeof frame>; readonly view: Box; readonly copies: number };

/**
 * The frames of a camera going along `legs` at a trap's speed from where `from` is, `HZ` a second:
 * each frame's own work, its floor laid, then painting ahead in what is left of it. It sets off from a
 * window painted round it at rest, as the page's is by the time anything moves.
 */
function* drive(
  w: Watched,
  size: { w: number; h: number },
  legs: readonly Leg[],
  from = { x: 0, y: 0 },
): Generator<Driven> {
  const at = { ...from };
  settle(w, STILL, { x: Math.floor(at.x - size.w / 2), y: Math.floor(at.y - size.h / 2), ...size });
  for (const leg of legs) {
    const long = Math.hypot(leg.dx, leg.dy);
    for (let k = 0; k < leg.s * HZ; k++) {
      at.x += (leg.dx / long) * (SPEED / HZ);
      at.y += (leg.dy / long) * (SPEED / HZ);
      const began = w.clock.at;
      w.clock.at += WORK_MS;
      const view = { x: Math.floor(at.x - size.w / 2), y: Math.floor(at.y - size.h / 2), ...size };
      const f = frame(w, view, STILL);
      w.floor.paintAhead(STILL, view, began);
      readCopies(w);
      yield { f, view, copies: w.history.length };
      w.clock.at = Math.max(w.clock.at, began + 1000 / HZ);
    }
  }
}

/** Whether a painting was of the three chunks round the corner of the ground, in its first row. */
const near = (d: { box: Box }): boolean => d.box.x <= CHUNK.w && d.box.x >= -CHUNK.w && d.box.y === 0;

/** Whether a frame laid any ground not painted: painted it before it was laid, or laid flat colours. */
const unpainted = (d: Driven): boolean => d.f.painted > 0 || d.f.drawn.some((b) => b.sw === 1 && b.sh === 1);

describe("the floor as a window over ground that goes on every way", () => {
  test("a camera going at a trap's speed for 60 seconds at the natural zoom never lays a chunk that is not painted", () => {
    for (const size of [DESKTOP, PHONE]) {
      const w = onEndless();
      const frames = [
        ...drive(w, size, [
          { dx: 1, dy: 0, s: 20 },
          { dx: 0, dy: 1, s: 20 },
          { dx: -1, dy: -1, s: 20 },
        ]),
      ];
      expect(frames.length).toBe(60 * HZ);
      // No frame lays ground that is not painted, and none lays more than four parts.
      expect(frames.filter(unpainted).length).toBe(0);
      expect(Math.max(...frames.map((d) => d.f.parts.length))).toBeLessThanOrEqual(4);
      // Each view is laid whole, from chunks painted for exactly its places.
      const last = must(frames.at(-1), "the last frame");
      expect(frames.every((d) => d.f.parts.reduce((sum, b) => sum + b.w * b.h, 0) === size.w * size.h)).toBe(true);
      laidRight(w, last.view, last.f.parts, STILL);
    }
  });

  test("the card never holds more than the window: one sheet of 2,048 pixels by 2,016, whatever ground the camera crosses", () => {
    const w = onEndless();
    const win = windowSize(card.most);
    expect(win).toEqual({ w: 2048, h: 2016 });
    for (const _ of drive(w, DESKTOP, [{ dx: 1, dy: 1, s: 30 }])) {
      // Nothing is made after the sheet, and the sheet stays the window's size.
      expect([...card.textures.keys()].filter((id) => id > w.sheet)).toEqual([]);
      expect(card.textures.get(w.sheet)).toMatchObject(win);
    }
    // The camera crossed far more ground than the window holds.
    expect(w.done.length).toBeGreaterThan((win.w / CHUNK.w) * (win.h / CHUNK.h) * 2);
  });

  test("a chunk behind gives its place to one ahead", () => {
    const w = onEndless();
    const frames = [...drive(w, DESKTOP, [{ dx: 1, dy: 0, s: 4 }])];
    const placeOf = (c: number, r: number): number =>
      w.history.findIndex((h) => h.box.x === c * CHUNK.w && h.box.y === r * CHUNK.h);
    // The window is 16 chunks across: the chunk 16 columns on, in the camera's row, takes the place the first one had, after it.
    const first = placeOf(0, 0);
    const ahead = placeOf(16, 0);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(ahead).toBeGreaterThan(first);
    expect(w.history[ahead]?.at).toBe(w.history[first]?.at);
    // By then the first was behind the view.
    const taken = must(
      frames.find((d) => d.copies > ahead),
      "the frame it was taken in",
    );
    expect(taken.view.x).toBeGreaterThanOrEqual(CHUNK.w);
  });

  test("a view that comes back to ground it left paints it again and gets the same pixels", () => {
    const w = onEndless();
    w.keys.set("0,0", "a stream");
    w.keys.set(`${CHUNK.w},0`, "a bank");
    const out = [...drive(w, DESKTOP, [{ dx: 1, dy: 0, s: 4 }])];
    const firstTime = w.done.filter(near);
    const left = w.done.length;
    const at = must(out.at(-1), "the far frame").view;
    const back = [
      ...drive(w, DESKTOP, [{ dx: -1, dy: 0, s: 4 }], { x: at.x + DESKTOP.w / 2, y: at.y + DESKTOP.h / 2 }),
    ];
    expect(back.filter(unpainted).length).toBe(0);
    // What was left was painted again: the same boxes, for the same keys, so the same pixels from a source that is a function of them.
    const again = w.done.slice(left).filter(near);
    const of = (ds: typeof again): string[] => ds.map((d) => `${d.box.x},${d.box.y},${d.key}`).toSorted();
    expect(of(again)).toEqual(of(firstTime));
    const last = must(back.at(-1), "the frame back");
    laidRight(w, last.view, last.f.parts, STILL);
  });

  test("a key that changes repaints exactly that chunk: in view before the frame is laid, out of view ahead of need", () => {
    const w = onEndless();
    const view: Box = { x: -DESKTOP.w / 2, y: -DESKTOP.h / 2, ...DESKTOP };
    frame(w, view, STILL);
    settle(w, STILL, view);
    expect(w.floor.waiting).toBe(0);
    // A chunk in view changes.
    w.keys.set("0,0", "a plot bought");
    const changed: Hands = { ...STILL, whose: "1" };
    const f = frame(w, view, changed);
    expect(w.painted).toEqual([{ x: 0, y: 0, w: CHUNK.w, h: CHUNK.h }]);
    expect(f.painted).toBe(1);
    w.painted.length = 0;
    settle(w, changed, view);
    expect(w.painted).toEqual([]);
    // A chunk of the window out of view changes: nothing is painted for the frame, and it alone ahead of need.
    w.keys.set(`${5 * CHUNK.w},${5 * CHUNK.h}`, "a neighbour's plot bought");
    const again: Hands = { ...STILL, whose: "2" };
    expect(frame(w, view, again).painted).toBe(0);
    settle(w, again, view);
    expect(w.painted).toEqual([{ x: 5 * CHUNK.w, y: 5 * CHUNK.h, w: CHUNK.w, h: CHUNK.h }]);
  });

  test("painting ahead takes the page's one budget for what is made ahead: half the screen's frame from its beginning, at most 8 ms (3.5 at 144 frames a second, 8 at 60)", () => {
    for (const [hz, most] of [
      [144, 1000 / 144 / 2],
      [60, 8],
    ] as const) {
      const w = onEndless();
      const view: Box = { x: -DESKTOP.w / 2, y: -DESKTOP.h / 2, ...DESKTOP };
      frame(w, view, STILL);
      // A frame whose own work took 1 ms: painting ahead takes the rest of the budget, a step at a time, and stops there.
      const began = w.clock.at;
      w.clock.at += 1;
      w.floor.paintAhead(STILL, view, began, 1000 / hz);
      const took = w.clock.at - began;
      expect(took).toBeLessThanOrEqual(most + PAINT_MS / 8);
      expect(took).toBeGreaterThan(most - PAINT_MS / 8);
    }
  });

  test("painting ahead aims where the camera is going: going east, nothing behind the view is painted, and the furthest east is some way ahead", () => {
    const w = onEndless();
    const frames = [...drive(w, DESKTOP, [{ dx: 1, dy: 0, s: 3 }])];
    const from = must(frames[HZ], "a frame a second on");
    const last = must(frames.at(-1), "the last frame");
    const painted = w.history.slice(from.copies).map((h) => h.box);
    expect(painted.length).toBeGreaterThan(0);
    expect(painted.filter((b) => b.x + b.w <= from.view.x)).toEqual([]);
    expect(Math.max(...painted.map((b) => b.x)) - (last.view.x + last.view.w)).toBeGreaterThan(4 * CHUNK.w);
  });
});
