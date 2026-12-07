/**
 * The floor's chunks of the country's ground painted by the land's workers (`floor.ts`, `floor-help.ts`),
 * on stand-in workers whose answers the test hands back when it chooses: given in the order painting
 * ahead would paint them, as many as there is room for; the page's thread paints only where a yard's
 * land lies; a chunk that comes when the view has left it, or after everything was forgotten, is let
 * go; never more than 64 in hand, and what came is put in the frame's share; and a view that outruns
 * the workers is laid rough where they have its chunks in hand, never painted in its frame.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { screenFrameMs } from "@sequoia-leaf/kit/pace.ts";
import { standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { bitsOf, card, frame, laidRight, readCopies, type Watched, watched } from "../test/floor-watch.ts";
import { DRIVE } from "./figure/feel.ts";
import { backIn, Errands, farAheadUntil, type FloorHelp, floorHelp, LATE_MS, RESTS_MS } from "./floor-help.ts";
import { CHUNK, type Hands, openWindow } from "./floor.ts";
import type { Box, GroundSource } from "./ground-source.ts";
import { floorRoom, floorWorkerOf } from "./map/pool.ts";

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

/** The pixels of each chunk the workers painted that the card was given for the floor's sheet since it was last cleared (a frame). */
const putPixels = (w: Watched): unknown[] =>
  card.copied
    .filter((c) => c.onto === w.sheet)
    .map((c): unknown => {
      const pic: unknown = c.pic;
      return typeof pic === "object" && pic !== null && "data" in pic ? pic.data : null;
    })
    .filter((px) => px !== null);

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
      at.x += DRIVE.road / 60;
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
    const stale = new Set<unknown>();
    const answered = w.done.length;
    await help.answer(asked);
    for (const d of w.done.slice(answered)) stale.add(d.on);
    const put: unknown[] = [];
    tick(w, viewAt(40_000, 40_000), 60);
    put.push(...putPixels(w));
    expect(w.floor.counts.dropped).toBe(asked);
    // And what was asked there, answered after the card took everything back, is let go too.
    const there = help.asked.length;
    w.floor.wipe();
    const before = w.done.length;
    await help.answer();
    for (const d of w.done.slice(before)) stale.add(d.on);
    const puts = w.floor.counts.workers;
    w.floor.paintAhead(STILL, viewAt(40_000, 40_000), clock.at, 1000 / 60);
    put.push(...putPixels(w));
    expect(w.floor.counts.workers - puts).toBe(0);
    expect(there).toBeGreaterThan(0);
    // None of the stale answers' pixels ever reached the card.
    expect(stale.size).toBe(asked + there);
    expect(put.filter((px) => stale.has(px)).length).toBe(0);
    // What is asked for the view as it is now still is, once it comes.
    tick(w, viewAt(40_000, 40_000), 60);
    const fresh = w.done.length;
    await help.answer();
    const now = new Set(w.done.slice(fresh).map((d) => d.on));
    expect(now.size).toBeGreaterThan(0);
    tick(w, viewAt(40_000, 40_000), 60);
    expect(putPixels(w).filter((px) => now.has(px)).length).toBeGreaterThan(0);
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

  test("a view that outruns them is laid rough where they have its chunks in hand: its frame paints none of those, and those past what may be in hand as the page always did", () => {
    const w = onCountry();
    const help = workers(w, 4);
    tick(w, viewAt(0, 0), 60);
    // Sent across the land at once: every chunk of the new view lacks (some 100); as many as may be in hand (64) are given now, whatever the room.
    const f = frame(w, viewAt(30_000, 0), STILL);
    expect(f.drawn.some((b) => b.sw === 1 && b.sh === 1)).toBe(true);
    expect(help.asked.filter((a) => a.urgent).length).toBe(64);
    // The rest none took is the page's: painted in the frame's time for it (`SHOWN_MS`, 50 ms of 4 ms chunks), never one in their hands.
    expect(f.painted).toBeGreaterThan(0);
    expect(f.painted).toBeLessThanOrEqual(Math.ceil(50 / PAINT_MS));
    const given = new Set(help.all.map((b) => `${b.x},${b.y}`));
    expect(w.painted.filter((b) => given.has(`${b.x},${b.y}`))).toEqual([]);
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
      for (let x = 0; x <= 400; x += DRIVE.road / 60) {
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
        x += DRIVE.road / 60;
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

  test("chunks a stopped worker never answers count against the 64 once taken back, and once everything is forgotten, until they are answered", async () => {
    const w = onCountry();
    const help = workers(w, 1000);
    for (let k = 0; k < 4; k++) tick(w, viewAt(0, 0), 60);
    expect(help.all.length).toBe(64);
    // A second on, taken back as late and painted here; the rest over, the workers trusted again, and everything forgotten.
    clock.at += LATE_MS + 1;
    tick(w, viewAt(0, 0), 60);
    expect(w.floor.counts.late).toBe(64);
    clock.at += RESTS_MS + 1;
    w.floor.wipe();
    // None of the 64 answered: none more is given, though the view lacks its ground.
    for (let k = 0; k < 20; k++) tick(w, viewAt(5_000, 0), 60);
    expect(help.all.length).toBe(64);
    // Answered at last (and let go: forgotten), the workers are given chunks again.
    await help.answer();
    tick(w, viewAt(5_000, 0), 60);
    expect(help.all.length).toBeGreaterThan(64);
  });

  test("a chunk a stopped worker holds a second is taken back: the page paints it, and the view is never left in flat colours", () => {
    const w = onCountry();
    workers(w, 16);
    const view = viewAt(0, 0);
    // The workers take as much of the view as may be in hand (64), and never answer; the page paints what they did not take.
    const first = frame(w, view, STILL).painted;
    clock.at += 500;
    expect(frame(w, view, STILL).painted).toBeLessThanOrEqual(first);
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

/**
 * `count` stand-in workers as the land's pool keeps them (`floorRoom`, `floorWorkerOf`, its own rules): each
 * takes a chunk while it has room and answers; one in `silent` takes what it is given and never answers, and
 * so, once it has answered nothing for a second, is given nothing more. The others answer when the test says.
 */
function pool(w: Watched, count: number, silent: ReadonlySet<number>) {
  const held = Array.from({ length: count }, () => ({
    failed: false,
    feet: 0,
    floors: 0,
    jobs: new Set<number>(),
    silentSince: null as number | null,
  }));
  const open: { box: Box; by: number; id: number; answer: (px: Uint8ClampedArray<ArrayBuffer> | null) => void }[] = [];
  let next = 0;
  const help: FloorHelp = {
    get room() {
      return floorRoom(held, false, clock.at);
    },
    workers: count,
    get takes() {
      return floorWorkerOf(held, undefined, true, false, clock.at) !== undefined;
    },
    stands: () => null,
    ground: (x, y, bw, bh, urgent = false) => {
      const h = floorWorkerOf(held, held[0], urgent, false, clock.at);
      if (h === undefined) return Promise.resolve(null);
      const id = next++;
      if (h.jobs.size === 0) h.silentSince = clock.at;
      h.jobs.add(id);
      h.floors++;
      return new Promise((answer) => open.push({ box: { x, y, w: bw, h: bh }, by: held.indexOf(h), id, answer }));
    },
  };
  /** The answering workers answer all they hold, painted. */
  const answer = async (): Promise<void> => {
    const answered = open.filter((o) => !silent.has(o.by));
    open.splice(0, open.length, ...open.filter((o) => silent.has(o.by)));
    for (const a of answered) {
      const h = held[a.by];
      if (h === undefined) continue;
      h.jobs.delete(a.id);
      h.floors--;
      h.silentSince = h.jobs.size > 0 ? clock.at : null;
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
  return { answer };
}

describe("what is left to paint ahead", () => {
  test("is cut into the workers' and the page's once, as its list is made: frames after ask of a chunk out of view only as the page paints it", () => {
    const base = country(1000);
    const asked: Box[] = [];
    clock.at = 0;
    const w = watched({ ...base, plain: (b) => (asked.push(b), base.plain?.(b) ?? null) }, 0, clock);
    const view = viewAt(0, 0);
    // The view painted (by the page, no workers yet), so the workers never fall behind it.
    floorHelp.now = () => null;
    for (let k = 0; k < 30; k++) frame(w, view, STILL);
    // Workers that take four and answer none: the rest of the window stays theirs while those are in hand.
    workers(w, 4);
    tick(w, view, 60);
    tick(w, view, 60);
    asked.length = 0;
    w.painted.length = 0;
    const outOf = (b: Box): boolean =>
      b.x + b.w <= view.x || b.x >= view.x + view.w || b.y + b.h <= view.y || b.y >= view.y + view.h;
    let painted = 0;
    for (let k = 0; k < 30; k++) {
      tick(w, view, 60);
      painted += w.painted.filter(outOf).length;
    }
    // Once for each chunk the page painted ahead (whose it was, counted), never the whole list again each frame.
    expect(asked.filter(outOf).length).toBeLessThanOrEqual(painted);
  });

  test("what came is put with a chunk the view needs first, wherever it is in the burst: the frame's share spent, it is the one put", async () => {
    const answers: ((px: Uint8ClampedArray<ArrayBuffer> | null) => void)[] = [];
    const help: FloorHelp = {
      room: 64,
      workers: 8,
      takes: true,
      stands: () => null,
      ground: () => new Promise((answer) => answers.push(answer)),
    };
    const errands = new Errands(
      () => undefined,
      () => clock.at,
    );
    for (let c = 0; c < 20; c++) errands.give(c, 0, `${c}`, { x: c * CHUNK.w, y: 0, ...CHUNK }, help, false);
    for (const answer of answers) answer(new Uint8ClampedArray(CHUNK.w * CHUNK.h * 4));
    await Promise.resolve();
    const put: number[] = [];
    errands.putUntil(
      clock.at - 1,
      (c) => c === 19,
      (got) => put.push(got.c),
    );
    expect(put).toEqual([19]);
  });
});

describe("what the page paints and the workers are given", () => {
  test("a chunk taken back as late tells the floor to look for it again, as one none could paint does: never left off both lists", () => {
    const told = { n: 0 };
    const errands = new Errands(
      () => void told.n++,
      () => clock.at,
    );
    const help: FloorHelp = {
      room: 64,
      workers: 8,
      takes: true,
      stands: () => null,
      ground: () => new Promise(() => undefined),
    };
    expect(errands.give(3, 4, "k", { x: 0, y: 0, ...CHUNK }, help, true)).toBe(true);
    clock.at += LATE_MS;
    expect(errands.late(3, 4)).toBe(true);
    expect(told.n).toBe(1);
  });

  test("a chunk the page is painting ahead, a step at a time, is never given to a worker as the view comes to it: the page paints it", async () => {
    const w = onCountry();
    const help = workers(w, 4);
    // The workers take what they may of the view and answer none, so the page paints ahead the rest, a step at a time.
    const halfDone = (): Box | null => {
      const last = w.painted.at(-1);
      return last === undefined || w.done.some((d) => d.box === last) ? null : last;
    };
    for (let k = 0; k < 30 && halfDone() === null; k++) tick(w, viewAt(0, 0), 60);
    const busy = halfDone();
    if (busy === null) throw new Error("no chunk left half painted ahead");
    // What the workers held comes, so they have room again.
    await help.answer();
    // The view comes to it: it is laid as the page paints it, never handed to a worker meanwhile.
    frame(w, viewAt(busy.x + CHUNK.w / 2, busy.y + CHUNK.h / 2), STILL);
    expect(help.all.filter((b) => b.x === busy.x && b.y === busy.y)).toEqual([]);
  });
});

describe("the far map's share of a frame", () => {
  test("none while the way back in waits; else what is left of the frame's share, and never less than its own least", () => {
    backIn.coming = true;
    expect(farAheadUntil(0, 100)).toBeNull();
    backIn.coming = false;
    expect(farAheadUntil(0, 100) ?? 0).toBeGreaterThanOrEqual(100 + Math.min(4, screenFrameMs() / 4));
  });
});

describe("the floor's window", () => {
  test("is one answer for a painter: the window the steps read stays the floor's when the screen grows past the line", () => {
    const p = { webgl: true, most: 8192 };
    Object.defineProperty(globalThis, "window", { value: { innerWidth: 1700 }, configurable: true });
    const was = openWindow(p);
    Object.defineProperty(globalThis, "window", { value: { innerWidth: 2560 }, configurable: true });
    expect(openWindow(p)).toEqual(was);
    // Another painter (a page opened on the larger screen) has the larger window.
    expect(openWindow({ webgl: true, most: 8192 })).not.toEqual(was);
    Reflect.deleteProperty(globalThis, "window");
  });
});

describe("workers that go silent", () => {
  for (const [count, silent] of [
    [1, [0]],
    [4, [0, 1, 2, 3]],
    [4, [0]],
  ] as const)
    test(`${count} worker${count > 1 ? "s" : ""}, ${silent.length} silent: the window round the view is painted all the same, by the others or the page, after the rest as before it`, async () => {
      const w = onCountry();
      const them = pool(w, count, new Set(silent));
      const view = viewAt(0, 0);
      /** Up to `n` frames, each with what the answering workers hold answered, until `done`. */
      const frames = async (n: number, done: () => boolean = () => false): Promise<void> => {
        if (n === 0 || done()) return;
        tick(w, view, 60);
        await them.answer();
        return frames(n - 1, done);
      };
      // Standing still: the silent ones take chunks and never answer; a second on they are late, and the workers rest five.
      await frames(90);
      clock.at += LATE_MS + RESTS_MS;
      // After the rest: the window round the view fills, whoever paints it.
      await frames(600, () => w.floor.waiting === 0);
      expect(w.floor.waiting).toBe(0);
    });
});

/** Country ground whose land changes as parts come (`revision`): each chunk shows another land at each revision. */
function changing(rev: { n: number }): GroundSource {
  const of = country(1000);
  return {
    ...of,
    get revision() {
      return rev.n;
    },
    key: (b) => `${b.x},${b.y}@${rev.n}`,
  };
}

describe("what the way back in waits on, as the land is now", () => {
  test("a part come since the floor was last laid makes the chunks it changed lacking: none taken as painted on the last look", () => {
    floorHelp.now = () => null;
    clock.at = 0;
    const rev = { n: 1 };
    const w = watched(changing(rev), 0, clock);
    const view = viewAt(0, 0);
    for (let k = 0; k < 20; k++) frame(w, view, STILL);
    expect(w.floor.lacking(view)?.all).toBe(0);
    rev.n = 2;
    expect(w.floor.lacking(view)?.all).toBeGreaterThan(0);
  });

  test("a chunk in the workers' hands for what it showed before is lacking, not in hand", () => {
    clock.at = 0;
    const rev = { n: 1 };
    const w = watched(changing(rev), 0, clock);
    workers(w, 1000);
    const view = viewAt(0, 0);
    frame(w, view, STILL);
    const was = w.floor.lacking(view);
    expect(was?.inHand).toBeGreaterThan(0);
    rev.n = 2;
    const now = w.floor.lacking(view);
    expect(now?.all).toBeGreaterThan(0);
    expect(now?.inHand).toBe(0);
  });
});

describe("one budget, one start", () => {
  test("what came is put in the frame's share counted from the frame's beginning, however late in it the floor is laid", async () => {
    const w = onCountry();
    const help = workers(w, 1000);
    for (let k = 0; k < 10; k++) tick(w, viewAt(0, 0), 60);
    expect(help.asked.length).toBeGreaterThan(16);
    await help.answer();
    // The frame began 10 ms ago, past its share of 8 (at 60 a second): one chunk is put, the frame's least, and no more.
    const began = clock.at;
    clock.at += 10;
    const before = w.floor.counts.workers;
    w.p.begin(null);
    w.floor.lay(viewAt(0, 0), STILL, began);
    w.p.end();
    expect(w.floor.counts.workers - before).toBe(1);
  });
});
