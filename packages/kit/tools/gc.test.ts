import { expect, test } from "bun:test";

import { chromiumViews, firefoxViews } from "./gc.ts";

/** Chromium's events, as its JSON has them: microseconds, a finished slice as one `X`. */
const at = (ms: number, name: string, more: object = {}, tid = 7) => ({
  pid: 3,
  tid,
  ts: ms * 1000,
  ph: "I",
  cat: name.includes(":") ? "blink.user_timing" : "v8",
  name,
  ...more,
});
const heap = (ms: number, bytes: number, tid = 7) =>
  at(ms, "UpdateCounters", { args: { data: { jsHeapSizeUsed: bytes } } }, tid);
const gc = (ms: number, name: string, before: number, after: number, tid = 7) =>
  at(ms, name, { ph: "X", dur: 2000, args: { usedHeapSizeBefore: before, usedHeapSizeAfter: after } }, tid);

test("Chromium: a view's allocation is the heap's growth, without its collections' drops", () => {
  const [view, ...rest] = chromiumViews([
    heap(0, 1000),
    at(100, "works:0:start"),
    heap(100, 2000),
    heap(150, 2600),
    gc(160, "MinorGC", 2700, 500),
    heap(170, 600),
    at(180, "V8.GCIncrementalMarking", { ph: "X", dur: 500 }),
    gc(190, "MajorGC", 900, 300),
    heap(200, 400),
    at(200, "works:0:end"),
    heap(300, 5000),
    // A worker of the same process, and another process's thread.
    gc(120, "MinorGC", 50, 10, 8),
    { ...gc(120, "MinorGC", 50, 10), pid: 4 },
  ]);
  expect(rest).toEqual([]);
  expect(view).toEqual({
    view: "works:0",
    ms: 100,
    minor: 1,
    major: 1,
    pauseMs: 4.5,
    freed: 2800,
    // 2000→2600→2700, 500→600→900, 300→400.
    allocated: 1200,
    reads: 7,
    workers: { minor: 1, major: 0, pauseMs: 2, freed: 40, allocated: 0, reads: 2 },
  });
});

test("Chromium: growth across a view's edge is shared by time, and a begin and end apart are one collection", () => {
  const [view] = chromiumViews([
    heap(0, 0),
    at(50, "a:start"),
    heap(100, 1000),
    at(110, "MinorGC", { ph: "B", args: { usedHeapSizeBefore: 1200 } }),
    at(113, "MinorGC", { ph: "E", args: { usedHeapSizeAfter: 200 } }),
    at(150, "a:end"),
    heap(213, 2200),
  ]);
  expect(view).toMatchObject({
    view: "a",
    minor: 1,
    pauseMs: 3,
    freed: 1000,
    allocated: 500 + 200 + 740,
  });
});

/** A Firefox profile's thread: its markers as rows by its schema, times in ms. */
const row = (start: number, end: number | null, data: object) => [0, start, end, end === null ? 0 : 1, 0, data];
const firefox = (rows: unknown[]) => ({
  threads: [{ markers: { schema: {}, data: [] } }],
  processes: [
    {
      threads: [
        {
          name: "GeckoMain",
          markers: {
            schema: { name: 0, startTime: 1, endTime: 2, phase: 3, category: 4, data: 5 },
            data: rows,
          },
        },
      ],
      processes: [],
    },
  ],
});
const mark = (ms: number, name: string) => row(ms, null, { type: "UserTiming", name, entryType: "mark" });
const minor = (ms: number, used: number, tenured: number) =>
  row(ms, ms + 1, {
    type: "GCMinor",
    nursery: { status: "complete", bytes_used: used, bytes_tenured: tenured },
  });

test("Firefox: a view's allocation is what its nursery collections found, shared by time at its edges", () => {
  const [view, ...rest] = firefoxViews(
    firefox([
      minor(0, 100, 0),
      mark(51, "works:1:start"),
      minor(101, 4000, 1000),
      row(110, 118, { type: "GCSlice", timings: { pause: 8 } }),
      // A nursery collection inside the slice holds the thread once.
      minor(112, 600, 0),
      row(100, 130, {
        type: "GCMajor",
        timings: { status: "completed", allocated_bytes: 9000, post_heap_size: 7000 },
      }),
      mark(213, "works:1:end"),
      minor(313, 2000, 0),
      row(400, 401, { type: "GCMinor", nursery: { status: "nursery empty" } }),
    ]),
  );
  expect(rest).toEqual([]);
  expect(view).toEqual({
    view: "works:1",
    ms: 162,
    minor: 2,
    major: 1,
    pauseMs: 9,
    freed: 3000 + 600 + 2000,
    // Half of the 4000 since the collection at 1, all 600, and half of the 2000 found at 313.
    allocated: 2000 + 600 + 1000,
    reads: 4,
    workers: { minor: 0, major: 0, pauseMs: 0, freed: 0, allocated: 0, reads: 0 },
  });
});
