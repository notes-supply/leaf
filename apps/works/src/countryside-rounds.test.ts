/**
 * What stands round the view in the country (`countryside.ts`, `Rounds`): found for the view and 256
 * pixels past it; asked of the land's workers (512 past it) as the view nears that box's edge, or as a far rung's
 * view is about to come back in (`ahead`), and taken from them once the view leaves the box; found on
 * the page at once only where nothing came.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { JOINS, testCountry } from "../test/country.ts";
import { type Stand, type Standing, standingIn } from "./art/country/standing.ts";
import { Rounds } from "./countryside.ts";
import type { Box } from "./ground-source.ts";
import { runAt } from "./origin.ts";

const region = testCountry();
afterEach(() => runAt({ x: 0, y: 0 }));

/** A board of the stand-in workers' own, in the middle of a box: what came from them shows by it. */
const theirs = (b: Box): Stand => ({ list: "board", n: 7, x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Stand-in workers: what they were asked, answered with what stands there and a board of their own. */
function workers() {
  const asked: Box[] = [];
  return {
    asked,
    isTheirs: (s: Stand): boolean => s.list === "board" && s.n === 7,
    pool: {
      stands: (x: number, y: number, w: number, h: number): Promise<Standing | null> => {
        asked.push({ x, y, w, h });
        const found = standingIn(region, { x, y, w, h });
        return Promise.resolve({ things: [...found.things, theirs({ x, y, w, h })], lights: found.lights });
      },
    },
  };
}

describe("what stands round the view", () => {
  test("is asked of the land's workers as the view nears its box's edge, and taken from them once it leaves it", async () => {
    const help = workers();
    const rounds = new Rounds(
      region,
      () => help.pool,
      () => false,
    );
    const view = { x: JOINS.square.x - 640, y: JOINS.square.y - 360, w: 1280, h: 720 };
    // The first view: found at once, nothing having been asked.
    expect(rounds.round(view).things.some(help.isTheirs)).toBe(false);
    expect(help.asked).toEqual([]);
    // 140 pixels east, within half the margin of its box's edge: asked of the workers.
    rounds.round({ ...view, x: view.x + 140 });
    expect(help.asked.length).toBe(1);
    await Promise.resolve();
    // 280 pixels east, out of the first box: what the workers found is taken, not found again here.
    expect(rounds.round({ ...view, x: view.x + 280 }).things.some(help.isTheirs)).toBe(true);
    expect(help.asked.length).toBe(1);
    // And on: the box taken reaches twice as far (512); half of that from its middle, asked again; out of it, taken again. Never found here.
    rounds.round({ ...view, x: view.x + 380 });
    expect(help.asked.length).toBe(1);
    rounds.round({ ...view, x: view.x + 400 });
    expect(help.asked.length).toBe(2);
    await Promise.resolve();
    expect(rounds.round({ ...view, x: view.x + 660 }).things.some(help.isTheirs)).toBe(true);
  });

  test("refused by the workers (a trap setting off), it is asked again at the next frame, not found on the page", async () => {
    const help = workers();
    let refuse = true;
    const pool = {
      stands: (x: number, y: number, w: number, h: number): Promise<Standing | null> | null =>
        refuse ? null : help.pool.stands(x, y, w, h),
    };
    const rounds = new Rounds(
      region,
      () => pool,
      () => false,
    );
    const view = { x: JOINS.square.x - 640, y: JOINS.square.y - 360, w: 1280, h: 720 };
    rounds.round(view);
    // Near the box's edge: asked, and refused.
    rounds.round({ ...view, x: view.x + 140 });
    await Promise.resolve();
    refuse = false;
    // The next frame asks again; the workers take it this time.
    rounds.round({ ...view, x: view.x + 150 });
    expect(help.asked.length).toBe(1);
    await Promise.resolve();
    expect(rounds.round({ ...view, x: view.x + 280 }).things.some(help.isTheirs)).toBe(true);
  });

  test("refused while the view waits to come back in, it is not waited for (the page finds it as it is shown); taken again, it is", async () => {
    let refuse = true;
    const answers: (() => void)[] = [];
    const help = workers();
    const pool = {
      stands: (x: number, y: number, w: number, h: number): Promise<Standing | null> | null => {
        if (refuse) return null;
        // Taken: answered when the test says.
        const found = help.pool.stands(x, y, w, h);
        return new Promise((done) => answers.push(() => done(found)));
      },
    };
    const rounds = new Rounds(
      region,
      () => pool,
      () => false,
    );
    rounds.round({ x: 0, y: 0, w: 1280, h: 720 });
    const back = { x: JOINS.square.x - 640, y: JOINS.square.y - 360, w: 1280, h: 720 };
    // Refused: to hand at once, as the page will find it; and still while it is asked again (the next frame) and refused again.
    rounds.ahead(back);
    expect(rounds.has(back)).toBe(true);
    rounds.ahead(back);
    expect(rounds.has(back)).toBe(true);
    // The trap has set off: asked again and taken, it is the workers' again, and waited for until they answer.
    refuse = false;
    rounds.ahead(back);
    expect(answers.length).toBe(1);
    expect(rounds.has(back)).toBe(false);
    answers[0]?.();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(rounds.has(back)).toBe(true);
    expect(rounds.round(back).things.some(help.isTheirs)).toBe(true);
  });

  test("an answer to a box asked before the places moved never stands for the box asked after", async () => {
    const answers: (() => void)[] = [];
    const asked: Box[] = [];
    const pool = {
      stands: (x: number, y: number, w: number, h: number): Promise<Standing | null> => {
        const box = { x, y, w, h };
        asked.push(box);
        // Answered when the test says, each with a board of its own box.
        return new Promise((done) => answers.push(() => done({ things: [theirs(box)], lights: [] })));
      },
    };
    const rounds = new Rounds(
      region,
      () => pool,
      () => false,
    );
    rounds.round({ x: 0, y: 0, w: 1280, h: 720 });
    const a = { x: JOINS.square.x - 640, y: JOINS.square.y - 360, w: 1280, h: 720 };
    rounds.ahead(a);
    rounds.forget();
    // Asked again for a box overlapping the first, so the first's answer would hold the view if taken for it.
    const b = { ...a, x: a.x + 100 };
    rounds.ahead(b);
    expect(asked.length).toBe(2);
    // A's answer comes first: not to hand for B, and never shown for it.
    answers[0]?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(rounds.has(b)).toBe(false);
    answers[1]?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(rounds.has(b)).toBe(true);
    // The one board shown is B's, in the middle of the box asked for B (the page's pixels, here the country's).
    const boards = rounds.round(b).things.filter((s) => s.list === "board" && s.n === 7);
    const mid = (k: number): number => (asked[k]?.x ?? 0) + (asked[k]?.w ?? 0) / 2;
    expect(boards.map((s) => s.x)).toEqual([mid(1)]);
    expect(mid(0)).not.toBe(mid(1));
  });

  test("about to be shown, it is asked ahead (a far rung's view coming back in), and taken once shown", async () => {
    const help = workers();
    const rounds = new Rounds(
      region,
      () => help.pool,
      () => false,
    );
    rounds.round({ x: 0, y: 0, w: 1280, h: 720 });
    const back = { x: JOINS.square.x - 640, y: JOINS.square.y - 360, w: 1280, h: 720 };
    rounds.ahead(back);
    rounds.ahead(back);
    expect(help.asked.length).toBe(1);
    // Not to hand until the workers' answer comes: the way back in waits for it.
    expect(rounds.has(back)).toBe(false);
    await Promise.resolve();
    expect(rounds.has(back)).toBe(true);
    expect(rounds.round(back).things.some(help.isTheirs)).toBe(true);
  });

  test("an answer that does not come in a second is given up: the way back in does not wait for it, and the workers are asked nothing for five seconds", () => {
    const clock = { now: 0 };
    let asks = 0;
    const pool = {
      stands: (): Promise<Standing | null> => {
        asks++;
        return new Promise(() => undefined);
      },
    };
    const rounds = new Rounds(
      region,
      () => pool,
      () => false,
      () => clock.now,
    );
    rounds.round({ x: 0, y: 0, w: 1280, h: 720 });
    const back = { x: JOINS.square.x - 640, y: JOINS.square.y - 360, w: 1280, h: 720 };
    rounds.ahead(back);
    expect(asks).toBe(1);
    clock.now = 999;
    expect(rounds.has(back)).toBe(false);
    // A stopped worker: given up, the page finds it as it is shown.
    clock.now = 1000;
    expect(rounds.has(back)).toBe(true);
    rounds.ahead(back);
    expect(asks).toBe(1);
    clock.now = 6000;
    rounds.ahead(back);
    expect(asks).toBe(2);
  });

  test("with no workers, or before they answer, it is found on the page at once, as before", () => {
    const rounds = new Rounds(
      region,
      () => null,
      () => false,
    );
    const view = { x: JOINS.square.x - 640, y: JOINS.square.y - 360, w: 1280, h: 720 };
    const found = rounds.round(view);
    const box = { x: view.x - 256, y: view.y - 256, w: view.w + 512, h: view.h + 512 };
    expect(found.things.length).toBe(standingIn(region, box).things.length);
  });
});
