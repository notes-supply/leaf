/**
 * Neighbours' yards brought on to Leaf's now by the page (`now.ts`, `bring-on.ts`): a still brought on
 * in slices, Leaf's clock moving on between them, is Leaf's own state brought on at once to the same
 * moment (the same tick, the same check), for an owner away a while and for one away past the away
 * limit; and the yards wait their turn: the one you walked into first, then the nearest the view, a
 * still let go part way dropped by its number, with a worker and without one.
 */
import { describe, expect, test } from "bun:test";

import { check, decode, encode, FACTORY, type Land, stepTo, stillAt, TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import type { PageWorker } from "@sequoia-leaf/kit/worker.ts";

import { ctx } from "../../test/fake-leaf.ts";
import { bringOn, ctxAt } from "./bring-on.ts";
import { Bringing, type NowNet } from "./now.ts";

const MINUTE = 60_000;

/** A large yard's owner last there `ago` milliseconds before Leaf's moment: its state as Leaf kept it then, with its moment. */
function keptAgo(ago: number, stage: "mid" | "large" = "large"): { text: string; at: number } {
  const y = staged(stage);
  y.seen = { ...y.seen, tick: y.tick };
  y.at = ctx().now;
  return { text: encode(y), at: y.at + ago };
}

/** The same state read back, as the page and Leaf each read it. */
const read = (text: string): Yard => {
  const y = decode(text, new Map());
  if (!y) throw new Error("the state does not read back");
  return y;
};

/** The page's bringing: in slices of `ticks` ticks, Leaf's clock moving on `step` ms after each; Leaf's moment at the end. */
function sliced(y: Yard, from: number, ticks: number, step: number): number {
  const clock = { ms: from };
  const slice = { left: ticks };
  for (let k = 0; k < 100_000; k++) {
    slice.left = ticks;
    if (
      bringOn(
        y,
        () => clock.ms,
        () => slice.left-- > 0,
      )
    )
      return clock.ms;
    clock.ms += step;
  }
  throw new Error("never brought");
}

describe("a neighbour's still brought on to now by the page", () => {
  test("in slices, Leaf's clock moving on between them, it is Leaf's state brought on at once to the same moment: the same tick and the same check", () => {
    // Its owner away twenty minutes: twelve thousand ticks, short of the away limit.
    const kept = keptAgo(20 * MINUTE);
    const page = read(kept.text);
    const end = sliced(page, kept.at, 997, 30);
    const leaf = FACTORY.advance(read(kept.text), ctxAt(end));
    expect([page.tick, check(page)]).toEqual([leaf.tick, check(leaf)]);
    // Twenty minutes of ticks, and the little Leaf's clock moved between slices, less Leaf's own lead.
    expect(page.tick - read(kept.text).tick).toBeGreaterThan(11_900);
  });

  test("its owner away past the away limit: it stands where Leaf stands it, at the same tick and check", () => {
    const y = staged("mid");
    // Nothing being studied (which would lengthen its time away as it finished); its owner last there
    // just short of the away limit's worth of ticks ago: an hour on, it stands still.
    y.line = [];
    y.seen = { ...y.seen, tick: y.tick };
    // Run on (as Leaf's own tends run a state on) to just short of where it stands still.
    stepTo(y, stillAt(y) - 3000);
    y.at = ctx().now;
    const text = encode(y);
    const page = read(text);
    const end = sliced(page, y.at + 60 * MINUTE, 500, 10);
    const leaf = FACTORY.advance(read(text), ctxAt(end));
    expect([page.tick, check(page)]).toEqual([leaf.tick, check(leaf)]);
    // Stood still at its away limit, short of Leaf's clock.
    expect(page.tick).toBe(stillAt(page));
    expect(page.tick).toBeLessThan(y.tick + (60 * MINUTE) / TICK_MS - 30);
  });
});

/** A page with no worker, Leaf's clock at `now`. */
const noWorker = (now: number): NowNet => ({
  leafNow: () => now,
  lands: () => new Map(),
  worker: () => null,
  rest: () => 0,
});

/** Lets what came be heard. */
const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

describe("the yards waiting to be brought to now", () => {
  test("without a worker, on the page: the yard you walked into first, then the nearest the view; one let go part way is dropped", async () => {
    const kept = keptAgo(2 * MINUTE, "mid");
    const b = new Bringing(noWorker(kept.at));
    const [far, near, walked, gone] = [read(kept.text), read(kept.text), read(kept.text), read(kept.text)];
    const came: string[] = [];
    const ask = (y: Yard, name: string, first: boolean, distance: number) =>
      void b
        .bring(y, first, () => distance)
        .then((to) => void came.push(`${name}:${to === null ? "dropped" : to.tick}`));
    ask(far, "far", false, 900);
    ask(near, "near", false, 100);
    ask(gone, "gone", false, 0);
    ask(walked, "walked", true, 5000);
    // The nearest, `gone`, is let go before its turn: dropped, and never begun.
    b.forget(gone);
    for (let k = 0; k < 50; k++) b.step(Number.POSITIVE_INFINITY);
    await settled();
    const at = read(kept.text).tick + Math.floor((2 * MINUTE) / TICK_MS) - 30;
    expect(came).toEqual(["gone:dropped", `walked:${at}`, `near:${at}`, `far:${at}`]);
    expect(b.counts).toMatchObject({ asked: 4, brought: 3, dropped: 1 });
  });

  test("with a worker: one job in hand at a time; one let go part way is dropped by its number, and what comes back for that number is let go", async () => {
    const kept = keptAgo(2 * MINUTE, "mid");
    const sent: unknown[] = [];
    const ear = { heard: (_said: unknown): void => {} };
    const worker: PageWorker = { send: (m) => void sent.push(m) };
    const net: NowNet = {
      leafNow: () => kept.at,
      rest: () => 0,
      lands: () => new Map<string, Land>(),
      worker: (heard) => {
        ear.heard = heard;
        return worker;
      },
    };
    const b = new Bringing(net);
    const [one, two] = [read(kept.text), read(kept.text)];
    const came: (number | null)[] = [];
    void b.bring(one, false, () => 0).then((to) => void came.push(to?.tick ?? null));
    void b.bring(two, false, () => 10).then((to) => void came.push(to?.tick ?? null));
    b.step(0);
    b.step(0);
    // One in hand: the nearest. Let go part way: dropped by its number.
    expect(sent.map((m) => (Array.isArray(m) ? m.slice(0, 2) : m))).toEqual([["bring", 1]]);
    b.forget(one);
    b.step(0);
    expect(sent.map((m) => (Array.isArray(m) ? m.slice(0, 2) : m))).toEqual([
      ["bring", 1],
      ["drop", 1],
      ["bring", 2],
    ]);
    // The worker's answer for the number dropped comes late: let go. Then the one asked for now.
    const brought = read(kept.text);
    FACTORY.advance(brought, ctxAt(kept.at));
    ear.heard(["brought", 1, encode(brought), 1200, 5]);
    ear.heard(["brought", 2, encode(brought), 1200, 5]);
    await settled();
    expect(came).toEqual([null, brought.tick]);
  });
});
