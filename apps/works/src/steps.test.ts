import { describe, expect, test } from "bun:test";

import { scope, watchTasks } from "@sequoia-leaf/kit/scope.ts";

import { aTurn, inSteps } from "./steps.ts";

/** Twenty steps of a millisecond each, noting in which task each ran: a task's end runs what it queued after it, which moves `task` on. */
function* counted(task: { n: number; open: boolean }, ran: number[]): Generator<void, number> {
  for (let k = 0; k < 20; k++) {
    if (!task.open) {
      task.open = true;
      queueMicrotask(() => {
        task.open = false;
        task.n++;
      });
    }
    const until = performance.now() + 1;
    while (performance.now() < until);
    ran.push(task.n);
    yield;
  }
  return ran.length;
}

describe("work done in steps", () => {
  test("giving the browser a turn is distinct from a slow page timer", async () => {
    const sc = scope();
    const ran: string[] = [];
    watchTasks(sc, (task) => ran.push(task));
    try {
      await aTurn(sc);
      expect(ran).toEqual(["next turn"]);
    } finally {
      sc.close();
    }
  });

  test("on the page, makes what it makes at once, a few milliseconds at a time with turns between", async () => {
    const ran: number[] = [];
    const sc = scope();
    const made = await inSteps(counted({ n: 0, open: false }, ran), sc);
    sc.close();
    expect(made).toBe(20);
    // No run of steps went on much past four milliseconds before the browser had a turn.
    const runs = Map.groupBy(ran, (n) => n);
    expect(runs.size).toBeGreaterThanOrEqual(4);
    for (const run of runs.values()) expect(run.length).toBeLessThanOrEqual(6);
  });

  test("runs nothing more once its scope has closed", async () => {
    const ran: number[] = [];
    const sc = scope();
    void inSteps(counted({ n: 0, open: false }, ran), sc);
    sc.close();
    await Bun.sleep(20);
    expect(ran.length).toBeLessThanOrEqual(5);
  });
});
