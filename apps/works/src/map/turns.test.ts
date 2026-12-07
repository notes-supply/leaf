/**
 * The order a land worker does what it is asked (`turns.ts`), on a stand-in of its event loop: the page's
 * messages and the worker's own turns in one queue, first come first done. A block of feet asked while
 * far pictures and floor chunks queue is made before all of them; asked while one is being made, it
 * waits for that one only.
 */
import { describe, expect, test } from "bun:test";

import { type Kind, Turns } from "./turns.ts";

type Send = (kind: Kind, job: string, holds?: boolean) => void;

/**
 * A worker's event loop: what it was sent and its own turns, in the order they came, and its timers,
 * on a clock that moves only to the next timer once nothing else waits; and what it made, in order.
 */
function worker(during: (job: string, send: Send) => void = () => undefined) {
  const events: (() => void)[] = [];
  const timers: { at: number; fn: () => void }[] = [];
  const clock = { now: 0 };
  const made: string[] = [];
  const send: Send = (kind, job, holds = false) => void events.push(() => turns.asked(kind, job, holds));
  const turns: Turns<string> = new Turns(
    (job) => {
      made.push(job);
      // What the page sends while a job is made comes in after it, before the turn the job asks for.
      during(job, send);
    },
    () => void events.push(() => turns.turn()),
    () => clock.now,
    (ms, fn) => void timers.push({ at: clock.now + ms, fn }),
  );
  const run = (): void => {
    for (;;) {
      const e = events.shift();
      if (e !== undefined) e();
      else {
        const next = timers.toSorted((a, b) => a.at - b.at)[0];
        if (next === undefined) return;
        timers.splice(timers.indexOf(next), 1);
        clock.now = Math.max(clock.now, next.at);
        next.fn();
      }
    }
  };
  return { send, run, made };
}

/** Four far pictures in order, from `from`. */
const pictures = (from: number): string[] => Array.from({ length: 4 }, (_, k) => `picture ${from + k}`);

describe("what a land worker is asked, in a player's order", () => {
  test("a block of feet asked while far pictures and floor chunks queue is made before all of them", () => {
    const w = worker();
    for (let k = 1; k <= 8; k++) w.send("picture", `picture ${k}`);
    w.send("later", "floor 1");
    w.send("feet", "feet");
    w.run();
    expect(w.made[0]).toBe("feet");
    // Then the pictures in order, the floor chunk taking its turn after four of them.
    expect(w.made.slice(1)).toEqual([...pictures(1), "floor 1", ...pictures(5)]);
  });

  test("asked while a far picture is being made, it waits for that one only", () => {
    const w = worker((job, send) => {
      if (job === "picture 1") send("feet", "feet");
    });
    for (let k = 1; k <= 4; k++) w.send("picture", `picture ${k}`);
    w.run();
    expect(w.made.slice(0, 2)).toEqual(["picture 1", "feet"]);
  });

  test("far pictures asked without end never starve the rest: a floor chunk or what stands gets a turn after four pictures in a row", () => {
    let more = 20;
    // A drive at the far rung: each far picture made, the page asks for another.
    const w = worker((job, send) => {
      if (job.startsWith("picture") && more-- > 0) send("picture", `picture ${20 - more}`);
    });
    w.send("picture", "picture 0");
    w.send("later", "stands");
    w.run();
    // Made, and after four pictures in a row: one picture queued at a time, as at a drive.
    expect(w.made.indexOf("stands")).toBe(4);
    expect(w.made.filter((j) => j === "stands").length).toBe(1);
  });

  test("while a mover waits on its blocks of feet (setting off), the worker makes nothing else; once it has set off the rest goes on", () => {
    // The trap's search asks its next block as each comes.
    const w = worker((job, send) => {
      if (job === "feet 1") send("feet", "feet 2", true);
      if (job === "feet 2") send("feet", "feet 3", true);
    });
    w.send("picture", "picture");
    w.send("later", "stands");
    w.send("feet", "feet 1", true);
    w.run();
    expect(w.made).toEqual(["feet 1", "feet 2", "feet 3", "picture", "stands"]);
  });

  test("the chunks a view waits on to come back in go before the far pictures, and those before the rest", () => {
    const w = worker();
    w.send("later", "stands");
    w.send("picture", "picture");
    w.send("first", "first chunk");
    w.send("later", "floor");
    w.run();
    expect(w.made).toEqual(["first chunk", "picture", "stands", "floor"]);
  });
});
