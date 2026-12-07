/**
 * Which neighbours' yards are brought on to now, and when a copy takes the running one's place
 * (`catching.ts`): a yard waiting runs from its still all the while; only a yard in view three seconds
 * is asked for; a job whose yard has been out of view ten seconds is dropped; a copy ready swaps in at
 * once out of view, or after three seconds in view; a yard past its away limit, brought on, stands, and
 * the bar's words say its owner has been away.
 */
import { describe, expect, test } from "bun:test";

import { decode, encode, FACTORY, type Land, stepTo, stillAt, type Yard } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import type { PageWorker } from "@sequoia-leaf/kit/worker.ts";

import { ctx } from "../../test/fake-leaf.ts";
import { ctxAt } from "./bring-on.ts";
import { ASK_AFTER_MS, awayWords, Catching, DROP_AFTER_MS, SWAP_WAIT_MS } from "./catching.ts";
import type { StillDrawn } from "./drawn.ts";
import { Bringing } from "./now.ts";
import { runNeighbours } from "./run.ts";

/** A mid yard, its owner there just now, as a still reads back. */
function aStill(): Yard {
  const y = staged("mid");
  y.seen = { ...y.seen, tick: y.tick };
  y.at = ctx().now;
  const read = decode(encode(y), new Map());
  if (!read) throw new Error("does not read back");
  return read;
}

/** A page whose worker hears what it is sent and answers as the test says; Leaf's clock two minutes on. */
function aPage() {
  const sent: unknown[][] = [];
  const ear = { heard: (_said: unknown): void => {} };
  const worker: PageWorker = { send: (m) => void (Array.isArray(m) && sent.push(m)) };
  const bringing = new Bringing({
    leafNow: () => ctx().now + 120_000,
    lands: () => new Map<string, Land>(),
    rest: () => 0,
    worker: (heard) => {
      ear.heard = heard;
      return worker;
    },
  });
  const swaps: [Yard, Yard][] = [];
  const catching = new Catching(bringing, (from, to) => swaps.push([from, to]) > 0);
  /** The worker answers the job of number `id`: `from` brought on to Leaf's clock. */
  const answer = (id: number, from: Yard): void => {
    const to = decode(encode(from), new Map());
    if (!to) throw new Error("does not read back");
    FACTORY.advance(to, ctxAt(ctx().now + 120_000));
    ear.heard(["brought", id, encode(to), 1200, 5]);
  };
  return { sent, catching, swaps, answer };
}

/** Lets what came be heard. */
const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** What was sent the worker, by kind and number. */
const said = (sent: unknown[][]): string[] => sent.map((m) => `${String(m[0])} ${String(m[1])}`);

/** A still as the scene draws it, its land's corner `x` pixels east of the page's. */
const drawnAt = (yard: Yard, x = 0): StillDrawn => ({
  yard,
  at: { x, y: 0 },
  t: 0,
  lead: 0,
  runs: false,
  art: null,
  tag: "1",
});

describe("which yards are brought on to now, and when", () => {
  test("a yard waiting runs from its still all the while: it is never shown standing", () => {
    const { catching } = aPage();
    const d = drawnAt(aStill());
    const from = d.yard.tick;
    const view = { x: 0, y: 0, w: 800, h: 600 };
    for (let ms = 0; ms <= 10_000; ms += 100) {
      catching.frame([{ yard: d.yard, inView: true, far: 0 }], ms, 0);
      runNeighbours([d], view, ms, () => ms);
    }
    expect([d.runs, d.yard.tick - from]).toEqual([true, 100]);
  });

  test("only a yard in view three seconds is asked for; one gone again first is not", () => {
    const { sent, catching } = aPage();
    const [passed, stayed] = [aStill(), aStill()];
    for (let ms = 0; ms < ASK_AFTER_MS; ms += 100) catching.frame([{ yard: passed, inView: true, far: 0 }], ms, 0);
    for (let ms = ASK_AFTER_MS; ms <= 2 * ASK_AFTER_MS; ms += 100) {
      catching.frame(
        [
          { yard: passed, inView: false, far: 900 },
          { yard: stayed, inView: true, far: 0 },
        ],
        ms,
        0,
      );
    }
    expect(said(sent)).toEqual(["bring 1"]);
  });

  test("a job whose yard has been out of view ten seconds is dropped, and asked again once it is in view three seconds", () => {
    const { sent, catching } = aPage();
    const y = aStill();
    const frames = (from: number, to: number, inView: boolean): void => {
      for (let ms = from; ms <= to; ms += 100) catching.frame([{ yard: y, inView, far: inView ? 0 : 900 }], ms, 0);
    };
    frames(0, ASK_AFTER_MS, true);
    frames(ASK_AFTER_MS + 100, ASK_AFTER_MS + DROP_AFTER_MS - 100, false);
    expect(said(sent)).toEqual(["bring 1"]);
    frames(ASK_AFTER_MS + DROP_AFTER_MS, ASK_AFTER_MS + DROP_AFTER_MS + 100, false);
    expect(said(sent)).toEqual(["bring 1", "drop 1"]);
    frames(30_000, 30_000 + ASK_AFTER_MS, true);
    expect(said(sent)).toEqual(["bring 1", "drop 1", "bring 2"]);
  });

  test("a copy ready swaps in at once for a yard out of view, and after three seconds for one in view", async () => {
    const { catching, swaps, answer } = aPage();
    const [seen, gone] = [aStill(), aStill()];
    const both = (ms: number, seenIn: boolean, goneIn: boolean): void =>
      catching.frame(
        [
          { yard: seen, inView: seenIn, far: 0 },
          { yard: gone, inView: goneIn, far: 10 },
        ],
        ms,
        0,
      );
    for (let ms = 0; ms <= ASK_AFTER_MS; ms += 100) both(ms, true, true);
    // The nearer first: `seen`'s job, then `gone`'s.
    answer(1, seen);
    await settled();
    both(ASK_AFTER_MS + 100, true, true);
    answer(2, gone);
    await settled();
    // `gone` leaves the view: its copy swaps in at once; `seen` stays in view, and waits its three seconds.
    both(ASK_AFTER_MS + 200, true, false);
    expect(swaps.map(([from]) => (from === seen ? "seen" : "gone"))).toEqual(["gone"]);
    for (let ms = ASK_AFTER_MS + 300; ms < ASK_AFTER_MS + 100 + SWAP_WAIT_MS; ms += 100) both(ms, true, false);
    expect(swaps).toHaveLength(1);
    both(ASK_AFTER_MS + 100 + SWAP_WAIT_MS, true, false);
    expect(swaps.map(([from]) => (from === seen ? "seen" : "gone"))).toEqual(["gone", "seen"]);
    // Brought on to Leaf's clock: two minutes of ticks past the still, less Leaf's lead.
    expect((swaps[1]?.[1].tick ?? 0) - seen.tick).toBeGreaterThan(1100);
  });

  test("a yard past its away limit, brought on, stands where Leaf stands it, drawn standing, and the bar says its owner has been away", () => {
    const y = staged("mid");
    y.line = [];
    y.seen = { ...y.seen, tick: y.tick };
    stepTo(y, stillAt(y) - 300);
    y.at = ctx().now;
    const still = decode(encode(y), new Map());
    if (!still) throw new Error("does not read back");
    FACTORY.advance(still, ctxAt(ctx().now + 60 * 60_000));
    expect(still.tick).toBe(stillAt(still));
    const d = drawnAt(still);
    for (let ms = 0; ms <= 2000; ms += 100) runNeighbours([d], { x: 0, y: 0, w: 800, h: 600 }, ms, () => ms);
    expect([d.runs, d.lead, still.tick]).toEqual([false, 0, stillAt(still)]);
    expect(awayWords(still.open.away)).toBe(`Away more than ${still.open.away / 36_000} h`);
    expect(awayWords(24 * 36_000)).toBe("Away more than 24 h");
  });
});
