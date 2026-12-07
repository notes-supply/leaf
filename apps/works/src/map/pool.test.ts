/**
 * How many of the floor's chunks the land's workers may be given (`pool.ts`, `floorRoom`): two a worker,
 * none for a worker with a block of the walking solid's feet in hand, none at all while the trap sets
 * off. A block in one worker's hands never stops the others: a drive asks for blocks all the time, and
 * the view you come back in to from the driving rung is painted while you drive.
 */
import { describe, expect, test } from "bun:test";

import { floorRoom, floorWorkerOf, QUIET_MS } from "./pool.ts";

const idle = { failed: false, feet: 0, floors: 0, silentSince: null };
/** The page's clock in these tests. */
const NOW = 10_000;

describe("the floor's room in the land's workers' hands", () => {
  test("is two a worker, less what each holds", () => {
    expect(floorRoom([idle, idle, { ...idle, floors: 1 }, { ...idle, floors: 2 }], false, NOW)).toBe(5);
  });

  test("a worker with a block of feet in hand has none; the others keep theirs", () => {
    expect(floorRoom([{ ...idle, feet: 1 }, idle, idle], false, NOW)).toBe(4);
    // One worker, its block in hand: none until it is answered.
    expect(floorRoom([{ ...idle, feet: 1 }], false, NOW)).toBe(0);
  });

  test("while the trap sets off there is none, and a stopped worker has none", () => {
    expect(floorRoom([idle, idle], true, NOW)).toBe(0);
    expect(floorRoom([{ ...idle, failed: true }, idle], false, NOW)).toBe(2);
  });
});

/** A worker with `feet` blocks of feet and `floors` chunks of the floor in hand. */
const worker = (feet: number, floors: number, silentSince: number | null = null) => ({
  failed: false,
  feet,
  floors,
  jobs: new Set<number>(),
  silentSince,
});

describe("the worker a chunk of the floor goes to", () => {
  test("never one with a block of feet in hand, even for a chunk a view lacks now; none at all while the trap sets off", () => {
    const [footed, full, fuller, free] = [worker(1, 0), worker(0, 2), worker(0, 3), worker(0, 0)];
    // Its patch's worker holds a block of feet: never that one, a chunk a view lacks now or not.
    expect(floorWorkerOf([footed], footed, true, false, NOW)).toBeUndefined();
    expect(floorWorkerOf([footed, free], footed, false, false, NOW)).toBe(free);
    // One a view lacks now goes to the free worker with the fewest chunks, up to four; one painted ahead only where there is room.
    expect(floorWorkerOf([footed, fuller, full], footed, true, false, NOW)).toBe(full);
    expect(floorWorkerOf([footed, full], footed, false, false, NOW)).toBeUndefined();
    // While the trap sets off, none.
    expect(floorWorkerOf([free], free, true, true, NOW)).toBeUndefined();
  });
});

describe("a worker that answers nothing", () => {
  test("is given no more of the floor, a chunk a view lacks now or not, until it answers; and has no room", () => {
    // Jobs in hand, and nothing answered for a second: a stopped worker.
    const [quiet, answering] = [worker(0, 1, NOW - QUIET_MS), worker(0, 1, NOW - QUIET_MS + 1)];
    expect(floorWorkerOf([quiet], quiet, true, false, NOW)).toBeUndefined();
    expect(floorWorkerOf([quiet], quiet, false, false, NOW)).toBeUndefined();
    expect(floorWorkerOf([quiet, answering], quiet, true, false, NOW)).toBe(answering);
    expect(floorRoom([quiet, answering], false, NOW)).toBe(1);
  });

  test("its unanswered chunks count against its room for a chunk a view lacks now too: four at most", () => {
    const [three, four] = [worker(0, 3), worker(0, 4)];
    expect(floorWorkerOf([three], three, true, false, NOW)).toBe(three);
    expect(floorWorkerOf([four], four, true, false, NOW)).toBeUndefined();
  });
});
