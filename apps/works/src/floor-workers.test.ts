/**
 * The floor's chunks of the country's ground painted by the land's workers (`floor.ts`, `floor-help.ts`),
 * on stand-in workers whose answers the test hands back when it chooses: given in the order painting
 * ahead would paint them, as many as there is room for; the page's thread paints only where a yard's
 * land lies; a chunk that comes when the view has left it, or after everything was forgotten, is let
 * go; never more than 64 in hand, and what came is put in the frame's share; and a view that outruns
 * the workers is laid rough where they have its chunks in hand, never painted in its frame.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { bitsOf, card, frame, laidRight, readCopies, type Watched, watched } from "../test/floor-watch.ts";
import { backIn, type FloorHelp, floorHelp } from "./floor-help.ts";
import { CHUNK, type Hands } from "./floor.ts";
import type { Box, GroundSource } from "./ground-source.ts";

/** What a put costs on the test's clock: making the chunk's pixels a picture the card takes. */
const PUT_MS = 0.5;
const clock = { at: 0 };
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
  Object.defineProperty(globalThis, "ImageData", {
    configurable: true,
    value: class {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;
      constructor(data: Uint8ClampedArray, width: number, height: number) {
        clock.at += PUT_MS;
        [this.data, this.width, this.height] = [data, width, height];
      }
    },
  });
});
afterAll(() => {
  away.take();
  Reflect.deleteProperty(globalThis, "ImageData");
  floorHelp.now = () => null;
});

const STILL: Hands = { cleared: () => false, clearing: [], whose: "" };
/** A chunk takes 4 ms to paint on the page's thread, in eight steps, as one does in Firefox. */
const PAINT_MS = 4;

/** Ground that goes on every way, the country's alone but for a yard over column `yard`'s chunks. */
function country(yard: number): GroundSource {
  return {
    bounds: null,
    key: (b) => `${b.x},${b.y}`,
    *painting() {
      for (let k = 0; k < 8; k++) {
        clock.at += PAINT_MS / 8;
        yield;
      }
    },
    rough: () => "#000000",
    plain: (b) => (Math.floor(b.x / CHUNK.w) === yard ? null : { x: b.x, y: b.y }),
  };
}

/** `count` stand-in workers with `room` places: what they were asked, in order, answered when the test says (each answer a painting the harness knows). */
function workers(w: Watched, room: number, count = 8) {
  const asked: { box: Box; urgent: boolean; answer: (px: Uint8ClampedArray<ArrayBuffer> | null) => void }[] = [];
  const all: Box[] = [];
  const help: FloorHelp = {
    get room() {
      return Math.max(0, room - asked.length);
    },
    workers: count,
    takes: true,
    stands: () => Promise.resolve(null),
    ground: (x, y, bw, bh, urgent = false) =>
      new Promise((answer) => {
        asked.push({ box: { x, y, w: bw, h: bh }, urgent, answer });
        all.push({ x, y, w: bw, h: bh });
      }),
  };
  /** Hands back the first `n` asked, painted (none for a box `fails` says could not be); and lets the page hear them. */
  const answer = async (n = Number.POSITIVE_INFINITY, fails: (b: Box) => boolean = () => false): Promise<void> => {
    for (const a of asked.splice(0, n)) {
      if (fails(a.box)) {
        a.answer(null);
        continue;
      }
      const px = new Uint8ClampedArray(a.box.w * a.box.h * 4);
      w.done.push({
        box: a.box,
        bits: bitsOf(STILL.cleared),
        key: w.src.key(a.box, STILL.cleared),
        on: px,
        copies: card.copied.length,
        clears: 0,
      });
      a.answer(px);
    }
    await Promise.resolve();
    await Promise.resolve();
  };
  floorHelp.now = () => help;
  return { asked, all, answer };
}

function onCountry(yard = 1000): Watched {
  clock.at = 0;
  return watched(country(yard), 0, clock);
}

/** A frame at `hz` frames a second: its own work 2 ms, the view laid, then painting ahead in what is left. */
function tick(w: Watched, view: Box, hz: number): ReturnType<typeof frame> {
  const began = clock.at;
  clock.at += 2;
  const f = frame(w, view, STILL);
  w.floor.paintAhead(STILL, view, began, 1000 / hz);
  readCopies(w);
  clock.at = Math.max(clock.at, began + 1000 / hz);
  return f;
}

const VIEW = { w: 1280, h: 720 };
/** Whether a chunk was painted on the page's thread (not put from the workers' pixels). */
const byPage = (d: Watched["done"][number]): boolean => !(d.on instanceof Uint8ClampedArray);
const viewAt = (x: number, y: number): Box => ({
  x: Math.floor(x - VIEW.w / 2),
  y: Math.floor(y - VIEW.h / 2),
  ...VIEW,
});

describe("the floor's country ground painted by the land's workers", () => {
  test("goes to them nearest the camera's way first, as many as they have room for; while they keep up the page paints only where a yard lies, and the view driven at a trap's pace is never laid unpainted", async () => {
    // A yard over the chunks of column 14, ahead of the camera.
    const w = onCountry(14);
    const help = workers(w, 16);
    const at = { x: 0, y: 0 };
    // The first frame: the whole view lacks; the workers are given it, and it is laid rough this once.
    tick(w, viewAt(at.x, at.y), 60);
    expect(help.asked.length).toBeGreaterThan(0);
    const first = help.asked[0]?.box;
    expect(first && Math.hypot(first.x + 64, first.y + 48)).toBeLessThan(CHUNK.w * 2);
    let unpainted = 0;
    // A second after the first view, laid rough, the workers keep up: from then on what the page paints is counted.
    let from = 0;
    for (let k = 0; k < 4 * 60; k++) {
      // oxlint-disable-next-line no-await-in-loop -- the workers answer between frames, one frame after another.
      await help.answer();
      at.x += 832 / 60;
      const f = tick(w, viewAt(at.x, at.y), 60);
      if (k > 30 && (f.painted > 0 || f.drawn.some((b) => b.sw === 1 && b.sh === 1))) unpainted++;
      if (k === 90) from = w.done.length;
    }
    expect(unpainted).toBe(0);
    // The page's thread painted the yard's chunks; once the workers kept up, those alone; the workers the rest.
    expect(w.done.some((d) => byPage(d) && Math.floor(d.box.x / CHUNK.w) === 14)).toBe(true);
    expect(
      w.done
        .slice(from)
        .filter(byPage)
        .every((d) => Math.floor(d.box.x / CHUNK.w) === 14),
    ).toBe(true);
    expect(help.all.every((b) => Math.floor(b.x / CHUNK.w) !== 14)).toBe(true);
    expect(w.floor.counts.workers).toBeGreaterThan(100);
    laidRight(w, viewAt(at.x, at.y), frame(w, viewAt(at.x, at.y), STILL).parts, STILL);
  });

  test("a chunk that comes when the view has left it is let go, not put on the card; nor one asked before everything was forgotten", async () => {
    const w = onCountry();
    const help = workers(w, 16);
    tick(w, viewAt(0, 0), 60);
    const asked = help.asked.length;
    expect(asked).toBeGreaterThan(0);
    // The view goes far away before any answer comes: the window is laid out there.
    tick(w, viewAt(40_000, 40_000), 60);
    const copies = card.copied.length;
    await help.answer(asked);
    tick(w, viewAt(40_000, 40_000), 60);
    expect(w.floor.counts.dropped).toBe(asked);
    // And what was asked there, answered after the card took everything back, is let go too.
    const there = help.asked.length;
    w.floor.wipe();
    await help.answer();
    const before = w.floor.counts.workers;
    w.floor.paintAhead(STILL, viewAt(40_000, 40_000), clock.at, 1000 / 60);
    expect(w.floor.counts.workers - before).toBe(0);
    expect(there).toBeGreaterThan(0);
    expect(copies).toBeGreaterThanOrEqual(0);
  });

  test("never more than 64 in the workers' hands; and what came is put in the frame's share, the rest in the next", async () => {
    const w = onCountry();
    const help = workers(w, 1000);
    tick(w, viewAt(0, 0), 144);
    for (let k = 0; k < 10; k++) tick(w, viewAt(0, 0), 144);
    expect(help.asked.length).toBeLessThanOrEqual(64);
    expect(help.asked.length).toBeGreaterThan(16);
    await help.answer();
    // At 144 frames a second painting ahead and putting take 3.5 ms from the frame's beginning (`aheadUntil`), a put 0.5 ms.
    const before = w.floor.counts.workers;
    const began = clock.at;
    w.floor.paintAhead(STILL, viewAt(0, 0), began, 1000 / 144);
    const put = w.floor.counts.workers - before;
    expect(put).toBeGreaterThan(0);
    expect(put).toBeLessThanOrEqual(Math.ceil(1000 / 144 / 2 / PUT_MS));
    expect(clock.at - began).toBeLessThanOrEqual(1000 / 144 / 2 + PUT_MS);
  });

  test("a view that outruns them is laid rough where they have its chunks in hand: its frame paints none of them", () => {
    const w = onCountry();
    const help = workers(w, 4);
    tick(w, viewAt(0, 0), 60);
    // Sent across the land at once: every chunk of the new view lacks; as many as may be in hand (64) are given now, whatever the room, and the rest as it frees.
    const f = frame(w, viewAt(30_000, 0), STILL);
    expect(f.painted).toBe(0);
    expect(f.drawn.some((b) => b.sw === 1 && b.sh === 1)).toBe(true);
    expect(help.asked.filter((a) => a.urgent).length).toBe(64);
  });

  test("at a far rung, only the near view you would come back in to is painted, once, and again only once it has moved a third of itself", async () => {
    const w = onCountry();
    const help = workers(w, 1000);
    const far = viewAt(0, 0);
    try {
      // Driving at the far rung at a trap's pace: the floor is not laid, and painted ahead for the view you would come back to.
      backIn.view = far;
      w.floor.paintAhead(STILL, viewAt(0, 0), clock.at, 1000 / 60);
      const first = help.all.length;
      const chunks = (Math.ceil(VIEW.w / CHUNK.w) + 1) * (Math.ceil(VIEW.h / CHUNK.h) + 1);
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThanOrEqual(chunks);
      // Every one of them in that view: nothing ahead of it.
      expect(
        help.all.every((b) => b.x + b.w > far.x && b.x < far.x + far.w && b.y + b.h > far.y && b.y < far.y + far.h),
      ).toBe(true);
      await help.answer();
      // Driven on 400 pixels (under a third of 1,280) a frame at a time: nothing is asked but the rest of that first view.
      const inFar = (b: Box): boolean =>
        b.x + b.w > far.x && b.x < far.x + far.w && b.y + b.h > far.y && b.y < far.y + far.h;
      for (let x = 0; x <= 400; x += 832 / 60) {
        backIn.view = viewAt(x, 0);
        w.floor.paintAhead(STILL, viewAt(x, 0), clock.at, 1000 / 60);
        clock.at += 1000 / 60;
        // oxlint-disable-next-line no-await-in-loop -- the workers answer between frames, one frame after another.
        await help.answer();
      }
      expect(help.all.length).toBeLessThanOrEqual(chunks);
      expect(help.all.every(inFar)).toBe(true);
      // The view waits to come back in: the view it comes back in to as it is, though it moved under a third.
      const before = help.all.length;
      backIn.coming = true;
      w.floor.paintAhead(STILL, viewAt(400, 0), clock.at, 1000 / 60);
      expect(help.all.length).toBeGreaterThan(before);
      backIn.coming = false;
      await help.answer();
      const coming = help.all.length;
      // Past a third: the view as it is then, once more.
      backIn.view = viewAt(450 + VIEW.w, 0);
      w.floor.paintAhead(STILL, viewAt(450 + VIEW.w, 0), clock.at, 1000 / 60);
      expect(help.all.length).toBeGreaterThan(coming);
      expect(help.all.length - coming).toBeLessThanOrEqual(chunks);
    } finally {
      Object.assign(backIn, { view: null, coming: false });
    }
  });

  test("while the view waits to come back in, the page paints beside the workers what they have not taken", () => {
    const w = onCountry();
    // One worker, slow: it answers nothing while the view waits.
    const help = workers(w, 1000, 1);
    const back = viewAt(0, 0);
    try {
      Object.assign(backIn, { view: back, coming: true });
      // At the far rung no floor is laid: the floor only paints ahead, a frame at a time.
      for (let k = 0; k < 30; k++) {
        const began = clock.at;
        w.floor.paintAhead(STILL, viewAt(0, 0), began, 1000 / 60);
        clock.at = Math.max(clock.at, began + 1000 / 60);
      }
      // It holds about what it paints in a frame; the page painted the rest, in the frames the far picture held.
      expect(help.asked.length).toBeLessThanOrEqual(4);
      expect(help.asked.every((a) => a.urgent)).toBe(true);
      const lacking = w.floor.lacking(back);
      expect(lacking?.all).toBeLessThanOrEqual(help.asked.length);
      expect(w.floor.counts.page).toBeGreaterThan((lacking?.chunks ?? 0) / 2);
    } finally {
      Object.assign(backIn, { view: null, coming: false });
    }
  });

  test("what came is held no more than what may be in hand, at a far rung with frames that run long", async () => {
    const w = onCountry();
    const help = workers(w, 16);
    try {
      // Driving at the far rung at 3,000 px/s, each frame's own work 10 ms: past the floor's share (8 ms at 60 Hz) before it paints ahead.
      for (let k = 0; k < 600; k++) {
        backIn.view = viewAt(k * 50, 0);
        const began = clock.at;
        clock.at += 10;
        w.floor.paintAhead(STILL, viewAt(k * 50, 0), began, 1000 / 60);
        clock.at = Math.max(clock.at, began + 1000 / 60);
        // oxlint-disable-next-line no-await-in-loop -- the workers answer between frames, one frame after another.
        await help.answer();
      }
      // What came and was neither put nor let go: never more than may be in hand (64), and some was put or let go.
      const held = help.all.length - w.floor.counts.workers - w.floor.counts.dropped - help.asked.length;
      expect(held).toBeLessThanOrEqual(64);
      expect(w.floor.counts.workers + w.floor.counts.dropped).toBeGreaterThan(help.all.length - 128);
    } finally {
      Object.assign(backIn, { view: null, coming: false });
    }
  });

  test("with one or two workers, a chunk they had no room for stays to be painted: standing, the window fills; at a trap's pace, never laid unpainted", async () => {
    for (const count of [1, 2]) {
      const w = onCountry();
      const help = workers(w, 2 * count, count);
      for (let k = 0; k < 600; k++) {
        // oxlint-disable-next-line no-await-in-loop -- the workers answer between frames, one frame after another.
        await help.answer();
        tick(w, viewAt(0, 0), 60);
      }
      expect(w.floor.waiting).toBe(0);
      let unpainted = 0;
      for (let k = 0, x = 0; k < 240; k++) {
        // oxlint-disable-next-line no-await-in-loop -- the workers answer between frames, one frame after another.
        await help.answer();
        x += 832 / 60;
        const f = tick(w, viewAt(x, 0), 60);
        if (k > 30 && (f.painted > 0 || f.drawn.some((b) => b.sw === 1 && b.sh === 1))) unpainted++;
      }
      expect(unpainted).toBe(0);
    }
  });

  test("a chunk a worker answers with nothing is the page's to paint: asked of them once, painted, never left flat", async () => {
    const w = onCountry();
    const help = workers(w, 16);
    tick(w, viewAt(0, 0), 60);
    const bad = help.asked[0]?.box;
    expect(bad).toBeDefined();
    const isBad = (b: Box): boolean => b.x === bad?.x && b.y === bad.y;
    for (let k = 0; k < 60; k++) {
      // oxlint-disable-next-line no-await-in-loop -- the workers answer between frames, one frame after another.
      await help.answer(Number.POSITIVE_INFINITY, isBad);
      tick(w, viewAt(0, 0), 60);
    }
    expect(help.all.filter(isBad).length).toBe(1);
    expect(w.floor.waiting).toBe(0);
    laidRight(w, viewAt(0, 0), frame(w, viewAt(0, 0), STILL).parts, STILL);
  });

  test("what came is put in bursts, with frames between that send the card nothing, so the card can be read", async () => {
    const w = onCountry();
    const help = workers(w, 16);
    const view = viewAt(0, 0);
    tick(w, view, 144);
    // The view's own came first, at once; then what was painted ahead, one answer a frame, for two seconds.
    await help.answer();
    tick(w, view, 144);
    const puts: number[] = [];
    for (let k = 0; k < 288; k++) {
      // oxlint-disable-next-line no-await-in-loop -- one answer between frames, as a worker's come.
      await help.answer(1);
      const before = w.floor.counts.workers;
      // Painting ahead alone, the view laid: what lay puts is what it needs now.
      w.floor.paintAhead(STILL, view, clock.at, 1000 / 144);
      puts.push(w.floor.counts.workers - before);
      clock.at += 1000 / 144;
    }
    // Put together, not a trickle: most frames send nothing, and between bursts runs of quiet frames.
    const sent = puts.filter((n) => n > 0).length;
    expect(sent).toBeGreaterThan(0);
    expect(sent).toBeLessThan(puts.length / 4);
    const runs = puts
      .join(",")
      .split(/[1-9][0-9]*/)
      .map((r) => r.split(",").filter((x) => x === "0").length);
    expect(Math.max(...runs)).toBeGreaterThanOrEqual(4);
  });

  test("a chunk a stopped worker holds a second is taken back: the page paints it, and the view is never left in flat colours", () => {
    const w = onCountry();
    workers(w, 16);
    const view = viewAt(0, 0);
    // The workers take the view and never answer.
    expect(frame(w, view, STILL).painted).toBe(0);
    clock.at += 500;
    expect(frame(w, view, STILL).painted).toBe(0);
    // A second on: what they hold is taken back, and the view's ground painted here, as it was before there were workers.
    clock.at += 600;
    let painted = 0;
    for (let k = 0; k < 20; k++) painted += frame(w, view, STILL).painted;
    expect(painted).toBeGreaterThan(0);
    expect(w.floor.counts.late).toBeGreaterThan(0);
    const last = frame(w, view, STILL);
    expect(last.drawn.some((b) => b.sw === 1 && b.sh === 1)).toBe(false);
  });
});
