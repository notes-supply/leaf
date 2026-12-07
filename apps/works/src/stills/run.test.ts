/**
 * A neighbour's yard in view runs (`run.ts`): from where its still stands, one tick a tick by the
 * rules' own, never catching up; only those in or within a screen of the view, the nearest
 * `RUN_MOST`; standing still where its owner has been away long enough, as on Leaf; its news never the
 * page's; and let go with its still. Leaf's next still leaves a running copy with the same pieces
 * alone, and replaces one whose pieces differ.
 */
import { describe, expect, test } from "bun:test";

import { build, decode, encode, kind, stillAt, TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { must, staged } from "@sequoia-leaf/factory/test/yards.ts";

import type { StillDrawn } from "./drawn.ts";
import { stillsNet } from "./neighbours.ts";
import { isRunning, keepsRunning, RUN_MOST, runNeighbours } from "./run.ts";

/** A staged yard whose owner was there just now: it runs. */
function aYard(): Yard {
  const y = staged("mid");
  y.seen = { ...y.seen, tick: y.tick };
  return y;
}

/** A yard drawn with its land's corner `x` pixels east of the page's corner. */
const drawnAt = (yard: Yard, x = 0): StillDrawn => ({
  yard,
  at: { x, y: 0 },
  t: 10,
  lead: 0,
  runs: false,
  art: null,
  tag: "1.000000000001",
});

/** A view of 800 by 600 pixels with its corner at `x`. */
const view = (x = 0) => ({ x, y: 0, w: 800, h: 600 });

/** The page's clock standing at `ms` all through a frame: no frame runs out of its time, on any machine however busy. */
const standing = (ms: number) => (): number => ms;

/** A frame at `now` in the view `v`, by the clock standing at `now`. */
const frameAt = (shown: readonly StillDrawn[], now: number, v = view()): void =>
  runNeighbours(shown, v, now, standing(now));

describe("a neighbour's yard in view", () => {
  test("runs one tick a tick from where its still stands, part-way into the next between; and never catches up", () => {
    const d = drawnAt(aYard());
    const from = d.yard.tick;
    frameAt([d], 0);
    expect([d.runs, d.yard.tick - from]).toEqual([true, 0]);
    frameAt([d], 100);
    frameAt([d], 200);
    frameAt([d], 1000);
    frameAt([d], 1000 + TICK_MS / 2);
    expect([d.yard.tick - from, d.lead]).toEqual([10, 0.5]);
    // Its own moment moves with the page's clock while it runs.
    expect(d.t).toBeCloseTo(10 + 1.05, 6);
    // Out of range for ten seconds it stands; back in view it goes on from where it stood.
    frameAt([d], 1100, view(100_000));
    expect([d.runs, d.lead]).toEqual([false, 0]);
    frameAt([d], 11_100);
    expect(d.yard.tick - from).toBe(10);
    frameAt([d], 11_200);
    expect(d.yard.tick - from).toBe(11);
  });

  test("a frame's time spent (`RUN_MS` by the clock it is given), it stops where it got to and goes on from there: behind, never racing", () => {
    const d = drawnAt(aYard());
    const from = d.yard.tick;
    // A clock that moves on a quarter of a millisecond at each look: a frame's time is four looks, its start the first.
    const looks = { ms: 0 };
    const clock = (): number => (looks.ms += 0.25);
    runNeighbours([d], view(), 0, clock);
    // Ten ticks wanted a second on: three fit in the frame, and the other seven are never run.
    runNeighbours([d], view(), 1000, clock);
    expect(d.yard.tick - from).toBe(3);
    runNeighbours([d], view(), 1000 + TICK_MS, clock);
    expect([d.yard.tick - from, d.runs]).toEqual([4, true]);
  });

  test("only those in or within a screen of the view run, the nearest first, at most RUN_MOST", () => {
    // Six yards, each further east: those within a screen of the view are the first five.
    const ds = [0, 1, 2, 3, 4, 9].map((k) => drawnAt(aYard(), k * 400));
    frameAt(ds.toReversed(), 0);
    expect(ds.map((d) => d.runs)).toEqual([...Array.from({ length: RUN_MOST }, () => true), false, false]);
  });

  test("the yard you walked into always runs, by its own source, though more than RUN_MOST meet the view", () => {
    // Five yards all meeting the view, as near as each other: the one watched is the last of them.
    const ds = [0, 0, 0, 0, 0].map((x) => drawnAt(aYard(), x));
    const watched = ds.at(-1);
    const heard: Yard[] = [];
    const sourceOf = (d: StillDrawn) =>
      d === watched
        ? (y: Yard) => {
            heard.push(y);
            return undefined;
          }
        : () => undefined;
    runNeighbours(ds, view(), 0, standing(0), sourceOf, (d) => d === watched);
    expect([watched?.runs, heard.length, ds.filter((d) => d.runs).length]).toEqual([true, 1, RUN_MOST]);
  });

  test("standing still where its owner was long away, it takes Leaf's next still once its owner is back, though they built nothing", () => {
    const d = drawnAt(aYard());
    d.yard.seen = { ...d.yard.seen, tick: d.yard.tick - d.yard.open.away };
    frameAt([d], 0);
    frameAt([d], 5000);
    // Back, its owner collects as the page does: the yard runs again from there, on Leaf and so here.
    const back = decode(encode(d.yard), d.yard.land);
    if (!back) throw new Error("the yard does not read back");
    must(back, { do: "collect" });
    expect([stillAt(back) > back.tick, keepsRunning(d.yard, back)]).toEqual([true, false]);
  });

  test("stopping at its owner's away limit, it is drawn standing from then on: its clock stops with its ticks", () => {
    const d = drawnAt(aYard());
    // Twenty ticks before the yard stands still.
    d.yard.seen = { ...d.yard.seen, tick: d.yard.tick - d.yard.open.away + 20 };
    const from = d.yard.tick;
    for (let now = 0; now <= 5000; now += 100) frameAt([d], now);
    expect([d.yard.tick - from, d.runs, d.lead]).toEqual([20, false, 0]);
    // Its clock stopped within a frame of its ticks (two seconds on), and stays stopped: nothing flickers or puffs.
    expect(d.t).toBeCloseTo(10 + 1.9, 6);
    const stopped = d.t;
    frameAt([d], 5100);
    frameAt([d], 5200);
    expect([d.t, d.runs]).toEqual([stopped, false]);
  });

  test("stands still where its owner has been away long enough, as Leaf stands it; and tells the page nothing", () => {
    const d = drawnAt(aYard());
    d.yard.seen = { ...d.yard.seen, tick: d.yard.tick - d.yard.open.away };
    const at = d.yard.tick;
    expect(stillAt(d.yard)).toBe(at);
    frameAt([d], 0);
    frameAt([d], 5000);
    expect([d.yard.tick, d.lead]).toEqual([at, 0]);
    const runs = drawnAt(aYard());
    frameAt([runs], 0);
    frameAt([runs], 60_000);
    expect(runs.yard.news).toEqual([]);
  });

  test("Leaf's next still with the same pieces leaves it running; one with other pieces does not; it is let go with its still", () => {
    const d = drawnAt(aYard());
    const next = (): Yard => {
      const y = decode(encode(d.yard), d.yard.land);
      if (!y) throw new Error("the yard does not read back");
      return y;
    };
    // Standing, any new still is taken.
    expect(keepsRunning(d.yard, next())).toBe(false);
    frameAt([d], 0);
    frameAt([d], 3000);
    expect(keepsRunning(d.yard, next())).toBe(true);
    // A piece built: the new still is taken.
    const built = next();
    const [dx, dy] = built.land.depot;
    const free = Array.from(
      { length: 400 },
      (_, k) => [dx - 10 + (k % 20), dy - 10 + Math.floor(k / 20)] as const,
    ).find(([x, y]) => build(built, kind("crate"), x, y, 0, Number.POSITIVE_INFINITY).ok);
    expect(free).toBeDefined();
    expect(keepsRunning(d.yard, built)).toBe(false);
    // A setting changed (a crate shut): the new still is taken, not thrown away.
    const shut = next();
    const crate = shut.kind.findIndex((k) => k === kind("crate"));
    expect(crate).toBeGreaterThanOrEqual(0);
    must(shut, { do: "crate", open: false, x: crate % shut.land.w, y: Math.floor(crate / shut.land.w) });
    expect(keepsRunning(d.yard, shut)).toBe(false);
    // Let go as its still is, however.
    stillsNet.drop({ yard: d.yard, lands: [] });
    expect(isRunning(d.yard)).toBe(false);
  });
});
