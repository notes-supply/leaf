/**
 * A search a press starts, made off the frame (`asking.ts`): the press's handler reads nothing of the
 * country's solid and searches nothing; the search is made a slice of each frame, each slice within its
 * share of the frame; and over land whose solid has not come, a walk waits for it, standing, its ring
 * where it is going, and goes once the land's workers have made it.
 *
 * Home pressed far from home planned the trap's whole way in the button's handler: 156 to 223 ms of one
 * frame in real Firefox, most of it land made for the solid.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { create, type Place, type Solid, type Yard } from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";
import { runAt } from "../origin.ts";
import { Abroad } from "./abroad.ts";
import { PENDING, runSlice, type Search, SEARCH_MS, sliceBegins, sliceResumes, spent, Wanted } from "./asking.ts";
import { blockOf, packFeet } from "./feet.ts";
import { Out } from "./out.ts";
import { CountrySolid } from "./solid.ts";

const realNow = performance.now.bind(performance);

/** A search of `steps` steps, yielding its slice wherever the share is spent; it gives back how many it took. */
function* stepped(steps: number): Search<number> {
  for (let k = 1; k < steps; k++) if (spent()) yield "slice";
  return steps;
}
afterEach(() => {
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  runAt({ x: 0, y: 0 });
});

const doorOf = (y: Yard): Place => ({ x: y.land.depot[0] * 16 + 8, y: (y.land.depot[1] + 2) * 16 + 3 });

describe("a search a press starts", () => {
  test("is made off the frame: the press reads nothing and searches nothing, and each frame's slice keeps to its share", () => {
    // The page's clock goes by the solid's reads (a thousandth of a millisecond each): a slice's share is so many reads.
    const clock = { reads: 0 };
    Object.defineProperty(globalThis.performance, "now", { value: () => clock.reads / 1000, configurable: true });
    // East of the yard's land, a wall a hundred tiles long east of you, longer than a search may look round: the search is long.
    const y = create({ seed: 4, tier: 4 });
    const X = y.land.w * 16 + 1000;
    const WALL: Solid = {
      version: () => 0,
      at: (x, py) => {
        clock.reads++;
        return x >= X + 200 && x < X + 220 && py > -400 && py < 1500 ? "in-the-way" : null;
      },
    };
    const me = new Out(testCountry(), WALL, () => y, doorOf(y));
    me.put({ x: X, y: 600 });
    me.step(1 / 60);
    const before = clock.reads;
    expect(me.tap({ x: X + 500, y: 600 })).toBe(true);
    // The press itself reads nothing of the country.
    expect(clock.reads - before).toBe(0);
    const perFrame: number[] = [];
    for (let k = 0; k < 600 && me.abroad.figure.going; k++) {
      const was = clock.reads;
      me.step(1 / 60);
      perFrame.push(clock.reads - was);
    }
    // A wall longer than a search may look round: walked as near as the search came, up to the wall, as ever.
    expect(me.place.x).toBeGreaterThan(X + 150);
    // The search took several frames, none more than its share (`SEARCH_MS`) and the last stretch of
    // squares between looks at the clock, with the walk's own few reads.
    const share = SEARCH_MS * 1000;
    expect(perFrame.filter((n) => n > share / 2).length).toBeGreaterThan(2);
    expect(Math.max(...perFrame)).toBeLessThan(share + 4000);
  });

  test("over land whose solid has not come, a walk waits for it, standing, its ring where it goes, and walks once it comes", async () => {
    const region = testCountry();
    const solid = new CountrySolid(region);
    // The land's workers, held: each block asked for is made only when the test lets it.
    const asked: { bx: number; by: number; done: (p: ReturnType<typeof packFeet> | null) => void }[] = [];
    solid.makeWith({ feet: (bx, by) => new Promise((done) => asked.push({ bx, by, done })) });
    const at = { x: 32_640 * 16, y: 32_900 * 16 };
    const abroad = new Abroad(region, solid, at, null, solid, solid);
    const start = { x: abroad.figure.x, y: abroad.figure.y };
    const to = { x: start.x + 600, y: start.y + 200 };
    expect(abroad.tap(to)).toBe(true);
    for (let k = 0; k < 30; k++) abroad.step(1 / 60);
    // Nothing has come: it stands where it was, going, its ring where it goes.
    expect([abroad.figure.x, abroad.figure.y]).toEqual([start.x, start.y]);
    expect(abroad.figure.going).toBe(true);
    expect(abroad.figure.bound).toEqual(to);
    expect(asked.length).toBeGreaterThan(0);
    // The workers make every block asked for, as they are asked, and the walk goes.
    for (let k = 0; k < 60 * 20 && Math.hypot(abroad.figure.x - to.x, abroad.figure.y - to.y) > 4; k++) {
      for (const a of asked.splice(0)) a.done(packFeet(blockOf(region, a.bx, a.by)));
      // oxlint-disable-next-line no-await-in-loop -- the land comes between frames, a frame at a time
      await Promise.resolve();
      abroad.step(1 / 60);
    }
    expect(Math.hypot(abroad.figure.x - to.x, abroad.figure.y - to.y)).toBeLessThan(4);
    solid.forget();
  });

  test("goes on as its land comes between frames: a mover waits for its land, not a frame for each block of it as well", async () => {
    // The page's clock stands still: the frame's share is never spent, so what is measured is the frames waited.
    Object.defineProperty(globalThis.performance, "now", { value: () => 0, configurable: true });
    const region = testCountry();
    const solid = new CountrySolid(region);
    const asked: { bx: number; by: number; done: (p: ReturnType<typeof packFeet> | null) => void }[] = [];
    solid.makeWith({ feet: (bx, by) => new Promise((done) => asked.push({ bx, by, done })) });
    const made = async (): Promise<number> => {
      const now = asked.splice(0);
      for (const a of now) a.done(packFeet(blockOf(region, a.bx, a.by)));
      // What came is kept, and the search it was waited for goes on, as the page hears it.
      await Promise.resolve();
      await Promise.resolve();
      return now.length;
    };
    const at = { x: 32_640 * 16, y: 32_900 * 16 };
    const abroad = new Abroad(region, solid, at, null, solid, solid);
    // The land round you has come, as it has long before a press.
    abroad.step(1 / 60);
    await made();
    const start = { x: abroad.figure.x, y: abroad.figure.y };
    expect(abroad.tap({ x: start.x + 2400, y: start.y + 300 })).toBe(true);
    // One frame begins the search; each block it asks for comes before the next frame, and the next it asks then too.
    abroad.step(1 / 60);
    let blocks = 0;
    // oxlint-disable-next-line no-await-in-loop -- the land comes between two frames, a block at a time
    for (let n = await made(); n > 0; n = await made()) blocks += n;
    // Several blocks, one after another, all between two frames: the way is found, and the next frame walks it.
    expect(blocks).toBeGreaterThan(2);
    abroad.step(1 / 60);
    expect(Math.hypot(abroad.figure.x - start.x, abroad.figure.y - start.y)).toBeGreaterThan(0);
    solid.forget();
  });

  test("between frames, the searches take only what is left of the frame's share", () => {
    const clock = { now: 0 };
    Object.defineProperty(globalThis.performance, "now", { value: () => clock.now, configurable: true });
    // A search a millisecond a step, waiting for land after two.
    function* search(waits: number): Search<number> {
      for (let k = 1; ; k++) {
        clock.now += 1;
        if (k === waits) yield "land";
        if (spent()) yield "slice";
      }
    }
    sliceBegins(SEARCH_MS);
    const s = search(2);
    expect(runSlice(s)).toBe(PENDING);
    // Two of its three milliseconds taken in the frame; the land comes later, between frames: one is left.
    clock.now += 10;
    expect(sliceResumes()).toBe(true);
    expect(runSlice(s)).toBe(PENDING);
    expect(clock.now).toBeLessThanOrEqual(12 + 2);
    // The share is taken: land that comes now waits for the next frame.
    expect(sliceResumes()).toBe(false);
    sliceBegins(SEARCH_MS);
    expect(sliceResumes()).toBe(true);
  });

  test("starved of its share, a search waited on takes a step in each frame and comes to its answer", () => {
    // A clock that jumps 10 ms at every read: each frame's 3 ms share is spent before any search's turn.
    const clock = { now: 0 };
    Object.defineProperty(globalThis.performance, "now", { value: () => (clock.now += 10), configurable: true });
    const wanted = new Wanted<number>();
    const got: number[] = [];
    wanted.ask(stepped(4), (n) => void got.push(n));
    let frames = 0;
    for (; frames < 10 && got.length === 0; frames++) {
      sliceBegins(SEARCH_MS);
      // A second turn in the same frame (land that came) takes nothing more: the share is spent.
      wanted.step();
      wanted.step();
    }
    expect([got, frames]).toEqual([[4], 4]);
  });

  test("with no worker to make the land, the page makes it, a block a frame, and a long walk goes all the way", async () => {
    const region = testCountry();
    const solid = new CountrySolid(region);
    // Every worker gone: each block asked for is answered with nothing.
    solid.makeWith({ feet: () => Promise.resolve(null) });
    const at = { x: 32_640 * 16, y: 32_900 * 16 };
    const abroad = new Abroad(region, solid, at, null, solid, solid);
    const start = { x: abroad.figure.x, y: abroad.figure.y };
    // Far enough that the land it ends on lies outside what is asked for round where it starts.
    const to = { x: start.x + 2400, y: start.y + 300 };
    expect(abroad.tap(to)).toBe(true);
    for (let k = 0; k < 60 * 60 && Math.hypot(abroad.figure.x - to.x, abroad.figure.y - to.y) > 4; k++) {
      // oxlint-disable-next-line no-await-in-loop -- the land comes between frames, a frame at a time
      await Promise.resolve();
      abroad.step(1 / 60);
    }
    expect(Math.hypot(abroad.figure.x - to.x, abroad.figure.y - to.y)).toBeLessThan(4);
    solid.forget();
  });
});
