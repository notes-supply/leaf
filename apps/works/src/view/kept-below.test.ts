import { describe, expect, test } from "bun:test";

import { hatchOrigin, marksMoved, type SiteMark } from "../country/marks.ts";
import {
  anew,
  below,
  type Book,
  emptyBook,
  leaveRoom,
  letGo,
  plan,
  type Span,
  takeOutside,
  TILE_SIDE,
  tileBox,
  tileCamera,
  tileKey,
} from "./kept-below.ts";

/** The rungs below 8 pixels a tile: the whole country (a fraction), and each step in. */
const RUNGS = [0.203125, 0.5, 1, 2, 3, 4, 6];

describe("the country below 8 pixels a tile, from kept tiles", () => {
  test("each pixel of a frame reads the pixel of a kept tile made at its own world point (within half a 2^20th of a pixel), at every rung, size and fraction of the camera", () => {
    for (const scale of RUNGS)
      for (const [w, h] of [
        [1440, 900],
        [1920, 953],
        [1082, 2402],
        [3840, 2160],
      ] as const)
        for (let c = 17.3; c < 4096; c += 391.37) {
          const cam = { x: c, y: c * 0.73 + 5.11, scale };
          const v = below(cam, w, h);
          for (const [i, j] of [
            [0, 0],
            [1, h - 1],
            [w >> 1, h >> 1],
            [w - 1, 1],
            [w - 1, h - 1],
          ] as const) {
            // The world point the live country draws at this pixel, and the tile pixel the kept one reads for it.
            const [lx, ly] = [cam.x + (i + 0.5 - w / 2) / scale, cam.y + (j + 0.5 - h / 2) / scale];
            const [ax, ay] = [Math.floor(lx * scale - v.phase[0]), Math.floor(ly * scale - v.phase[1])];
            const [tx, ty] = [Math.floor(ax / TILE_SIDE), Math.floor(ay / TILE_SIDE)];
            expect(tx >= v.span.tx0 && tx <= v.span.tx1 && ty >= v.span.ty0 && ty <= v.span.ty1).toBe(true);
            // That tile pixel's own world point as its tile is made (its camera, a pixel's middle).
            const made = tileCamera(tx, ty, v);
            const x = made.x + (ax - tx * TILE_SIDE + 0.5 - TILE_SIDE / 2) / scale;
            const y = made.y + (ay - ty * TILE_SIDE + 0.5 - TILE_SIDE / 2) / scale;
            expect(Math.abs(x - lx) * scale).toBeLessThanOrEqual(2 ** -21 + 1e-9);
            expect(Math.abs(y - ly) * scale).toBeLessThanOrEqual(2 ** -21 + 1e-9);
          }
        }
  });

  test("a pixel's place in the hatching is the same whole number in a frame and in the kept tile that holds it, and the world point's own, ties included", () => {
    for (const scale of RUNGS)
      for (const [w, h] of [
        [1440, 900],
        [1082, 2402],
      ] as const)
        for (const cam of [
          { x: 2016, y: 1700, scale },
          // On whole pixels as the page reaches them, a hair either side.
          { x: ((1290 + w / 2) / scale / 7) * 7, y: ((1250 + h / 2) / scale / 7) * 7, scale },
          { x: ((1295 + w / 2) / scale / 7) * 7, y: ((1255 + h / 2) / scale / 7) * 7, scale },
          // A real 3000th of a pixel off them: no tie, floored as main floors it.
          { x: (1290 + 1 / 3000 + w / 2) / scale, y: (1250 + h / 2) / scale, scale },
          { x: 2080.37, y: 1640.21, scale },
          { x: 1234.5, y: 2345.25, scale },
        ]) {
          const v = below(cam, w, h);
          const frame = hatchOrigin(cam, w, h);
          for (const [i, j] of [
            [0, 0],
            [w >> 1, h >> 1],
            [w - 1, h - 1],
          ] as const) {
            const [ax, ay] = [v.first[0] + i, v.first[1] + j];
            const [tx, ty] = [Math.floor(ax / TILE_SIDE), Math.floor(ay / TILE_SIDE)];
            const tile = hatchOrigin(tileCamera(tx, ty, v), TILE_SIDE, TILE_SIDE);
            expect(tile + (ax - tx * TILE_SIDE) + (ay - ty * TILE_SIDE)).toBe(frame + i + j);
            const sum = (cam.x + (i + 0.5 - w / 2) / scale + cam.y + (j + 0.5 - h / 2) / scale) * scale;
            const tie = Math.abs(sum - Math.round(sum)) < 1e-6;
            expect(frame + i + j).toBe(tie ? Math.round(sum) : Math.floor(sum));
          }
        }
  });

  /** A store of `layers` layers, none kept. */
  const store = (layers = 256): Book => emptyBook(Array.from({ length: layers }, (_, n) => layers - 1 - n));
  const SPAN: Span = { tx0: 10, tx1: 16, ty0: 4, ty1: 8 };
  const inView = (SPAN.tx1 - SPAN.tx0 + 1) * (SPAN.ty1 - SPAN.ty0 + 1);
  const withRing = (SPAN.tx1 - SPAN.tx0 + 3) * (SPAN.ty1 - SPAN.ty0 + 3);
  /** Frames on one view until nothing is left to make: the tiles each made. */
  const settle = (book: Book, key: string, frames = 40): number[] =>
    Array.from({ length: frames }, () => plan(book, key, SPAN, 4).make.length);

  test("are made once, those in view first, and not again on still frames", () => {
    const book = store();
    const made = settle(book, "3 0.25 0.5 false 1");
    expect(made.reduce((a, n) => a + n, 0)).toBe(withRing);
    // In view first: the view is whole after its own tiles, before the ring's.
    const first = store();
    const frames: boolean[] = [];
    for (let n = 0; n < Math.ceil(inView / 4); n++) frames.push(plan(first, "k", SPAN, 4).complete);
    expect(frames.at(-1)).toBe(true);
    expect(frames.slice(0, -1).every((c) => !c)).toBe(true);
    // Still frames after: none made, every tile in view drawn from its layer.
    for (let n = 0; n < 10; n++) {
      const p = plan(book, "3 0.25 0.5 false 1", SPAN, 4);
      expect(p.make.length).toBe(0);
      expect(p.complete).toBe(true);
      expect(new Set(p.index).size).toBe(inView);
    }
  });

  test("ten still frames and ten dragged by whole pixels within one span plan once: the same plan, nothing made", () => {
    const book = store();
    const [w, h] = [1920, 953];
    // A camera reached as the page reaches it (a division and a product), its first pixel some way into its tile.
    const at = 4;
    const cam = (dx: number) => ({
      x: ((2000 + dx + w / 2) / at / 16) * 16,
      y: ((1100 + h / 2) / at / 16) * 16,
      scale: at,
    });
    const v = below(cam(0), w, h);
    const key = (b: typeof v) => `${b.at} ${b.phase[0]} ${b.phase[1]} false 1`;
    for (let n = 0; n < 40; n++) plan(book, key(v), v.span, 4);
    const settled = plan(book, key(v), v.span, 4);
    const frames = [
      ...Array.from({ length: 10 }, () => below(cam(0), w, h)),
      ...Array.from({ length: 10 }, (_, n) => below(cam(n + 1), w, h)),
    ];
    for (const f of frames) {
      expect(key(f)).toBe(key(v));
      expect(f.span).toEqual(v.span);
      expect(plan(book, key(f), f.span, 4)).toBe(settled);
    }
    expect(settled.make.length).toBe(0);
    expect(settled.complete).toBe(true);
    // A tile let go, or the drag into the next column of tiles, plans again.
    letGo(book, [tileBox(v.span.tx0 + 1, v.span.ty0 + 1, at)], at, 0);
    expect(plan(book, key(v), v.span, 4)).not.toBe(settled);
  });

  test("a mark changed on a site lets go of the tiles on it alone, and only those are made again", () => {
    const book = store();
    settle(book, "k");
    const at = 3;
    // A site of 60 by 40 tiles in the view's middle.
    const site = { x: 13 * (TILE_SIDE / at) + 10, y: 6 * (TILE_SIDE / at) + 10, w: 60, h: 40 };
    const meets = [...book.at.keys()].filter((k) => {
      const t = tileBox((k % 65536) - 32768, Math.floor(k / 65536) - 32768, at);
      return t.x < site.x + site.w + 2 && t.y < site.y + site.h + 2 && t.x + t.w > site.x - 2 && t.y + t.h > site.y - 2;
    }).length;
    letGo(book, [site], at, 2);
    expect(book.at.size).toBe(withRing - meets);
    expect(settle(book, "k").reduce((a, n) => a + n, 0)).toBe(meets);
  });

  test("a new rung, fraction of a pixel or size of the hatching lets every tile go", () => {
    for (const key of ["2 0.25 0.5 false 1", "3 0.75 0.5 false 1", "3 0.25 0.5 false 2", "3 0.25 0.5 true 1"]) {
      const book = store();
      settle(book, "3 0.25 0.5 false 1");
      const p = plan(book, key, SPAN, 4);
      expect(p.complete).toBe(false);
      expect(settle(book, key).reduce((a, n) => a + n, 0) + p.make.length).toBe(withRing);
    }
  });

  test("the street can borrow the whole map edge and pan back without overwriting a visible tile", () => {
    const map = store(withRing);
    settle(map, "6");
    const street = new Map<number, number>();
    for (let layer = takeOutside(map.at, SPAN); layer !== undefined; layer = takeOutside(map.at, SPAN))
      street.set(tileKey(street.size, 0), layer);
    expect(street.size).toBe(withRing - inView);
    const check = (key: string, span: Span) => {
      const { index, complete } = plan(map, key, span, withRing);
      expect(complete).toBe(true);
      expect(new Set(index).size).toBe(index.length);
      expect(new Set([...street.values(), ...map.at.values(), ...map.free]).size).toBe(withRing);
      expect(street.size + map.at.size + map.free.length).toBe(withRing);
    };
    check("6", SPAN);
    const east = { ...SPAN, tx0: SPAN.tx0 + 1, tx1: SPAN.tx1 + 1 };
    check("6", east);
    check("6", SPAN);
    check("4", SPAN);
    // A taller view needs another row. The street gives it back, leaving the rest ready for the return.
    const row = SPAN.tx1 - SPAN.tx0 + 1;
    leaveRoom(street, map.free, withRing - inView - row);
    check("4", { ...SPAN, ty1: SPAN.ty1 + 1 });
    anew(map, null);
    expect(street.size).toBe(withRing - inView - row);
    expect(map.free.length).toBe(inView + row);
    expect(new Set([...street.values(), ...map.free]).size).toBe(withRing);
  });

  test("keep no more tiles than the store has layers: with too few, the view is drawn live", () => {
    const book = store(20);
    for (let n = 0; n < 20; n++) {
      const p = plan(book, "k", SPAN, 4);
      expect(book.at.size).toBeLessThanOrEqual(20);
      expect(p.complete).toBe(false);
    }
    // A 4K screen's view and its ring at any rung below 8 fit the store's 256 layers (64 MB).
    for (const scale of RUNGS) {
      const v = below({ x: 1234.5, y: 2345.25, scale }, 3840, 2160);
      expect((v.span.tx1 - v.span.tx0 + 3) * (v.span.ty1 - v.span.ty0 + 3)).toBeLessThanOrEqual(256);
    }
  });
});

describe("the marks painted into the kept tiles", () => {
  const mark = (at: number, x: number, edge: readonly [number, number, number, number]): SiteMark => ({
    x,
    y: 10,
    w: 50,
    h: 40,
    region: 0,
    place: at,
    at,
    wash: [0, 0, 0, 0],
    edge,
    px: 1,
    hatch: "over",
  });
  const RED = [1, 0, 0, 1] as const;
  const BLUE = [0, 0, 1, 1] as const;

  test("a claim taken, given up or recoloured says its site's box, and nothing else", () => {
    const was = [mark(1, 0, RED), mark(2, 100, RED), mark(3, 200, RED)];
    const now = [mark(1, 0, RED), mark(2, 100, BLUE), mark(4, 300, RED)];
    expect(marksMoved(was, now).map((b) => b.x)).toEqual([100, 200, 300]);
    expect(marksMoved(now, now)).toEqual([]);
  });
});
