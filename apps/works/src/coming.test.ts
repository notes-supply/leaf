/**
 * A yard on its site drawn before its country (`coming.ts`): the gate says the country is coming when
 * you come to it (once each time), and you come out into the country only once its land outside is
 * in, once. Leaf's country and the page's way out are stand-ins here (`Ways`).
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { create, LAND, type Place } from "@sequoia-leaf/factory";

import { sitedGround } from "./art/sited.ts";
import {
  awaitCountry,
  COMING,
  type CountryIn,
  drawsYardFirst,
  RETRY_MS,
  stepComing,
  WAIT_MOST,
  waiting,
  type Ways,
  ZOOM_IN,
} from "./coming.ts";
import { gateOf } from "./figure/gate.ts";
import { leave, placeYou } from "./figure/you.ts";
import { S, toolHooks } from "./state.ts";

const said: string[] = [];
const was = toolHooks.said;

/** The country as Leaf opens it, held back till `give`; whether its land outside is in; and how often its region was told to ask again. */
function country(): {
  give: () => Promise<void>;
  set: (inside: boolean) => void;
  opened: Promise<CountryIn | null>;
  again: () => number;
} {
  const c = { nearIn: false, again: 0 };
  const hand: { give: (c: CountryIn | null) => void } = { give: () => undefined };
  const opened = new Promise<CountryIn | null>((go) => {
    hand.give = go;
  });
  const shown: CountryIn = {
    get nearIn() {
      return c.nearIn;
    },
    step: () => undefined,
    ground: sitedGround(null, LAND),
    arrive: () => undefined,
    region: { askAgain: () => void c.again++ },
  };
  return {
    give: async () => {
      hand.give(shown);
      await opened;
    },
    set: (inside) => {
      c.nearIn = inside;
    },
    opened,
    again: () => c.again,
  };
}

/** The site the yard stands on, as Leaf says it. */
const SITE = {
  kind: "home",
  town: 0,
  box: { x: 2_000, y: 2_000, w: LAND.w, h: LAND.h },
  gate: { x: 2_010, y: 2_060 },
  owner: "Me",
} as const;

/** The ways a test stands in: Leaf's answers in turn (a country, none, or a throw), what came out, what fell, the waits asked for, how often it was opened, whether the view stands where the country's ladder does, and how often the feed said only the step holds you back. */
function ways(answers: (() => Promise<CountryIn | null>)[]): {
  ways: Ways;
  out: CountryIn[];
  fell: number[];
  waits: { ms: number; fn: () => void }[];
  opened: () => number;
  keeps: { now: boolean };
  held: () => number;
} {
  const seen = { out: [] as CountryIn[], fell: [] as number[], waits: [] as { ms: number; fn: () => void }[] };
  const count = { opened: 0, held: 0 };
  const keeps = { now: true };
  return {
    ...seen,
    opened: () => count.opened,
    held: () => count.held,
    keeps,
    ways: {
      open: () => {
        count.opened++;
        return answers.shift()?.() ?? Promise.resolve(null);
      },
      out: (c) => void seen.out.push(c),
      fell: () => void seen.fell.push(seen.waits.length),
      after: (ms, fn) => void seen.waits.push({ ms, fn }),
      keeps: () => keeps.now,
      held: () => void count.held++,
    },
  };
}

beforeEach(() => {
  S.world = create({ seed: 6, tier: 5, land: LAND });
  S.view = { ...S.view, z: 2 };
  said.length = 0;
  toolHooks.said = (text) => void said.push(text);
});

afterEach(() => {
  toolHooks.said = was;
  leave();
});

/** The yard's gate, and a place a little inside it, and one far from it. */
function places(): { gate: Place; inside: Place; far: Place } {
  const y = S.world;
  const gate = gateOf(
    y.land,
    y.land.plots.map((p) => y.plots.includes(p.plot)),
  );
  return { gate, inside: { x: gate.x, y: gate.y - 8 }, far: { x: gate.x, y: gate.y - 200 } };
}

describe("a yard on its site drawn before its country", () => {
  test("the gate says the country is coming as you come to it, once each time; you come out only once the land outside is in, once", async () => {
    const leaf = country();
    const out: CountryIn[] = [];
    awaitCountry(
      { site: SITE, ground: sitedGround(null, LAND) },
      {
        open: () => leaf.opened,
        out: (c) => void out.push(c),
        fell: () => undefined,
        after: () => undefined,
        keeps: () => true,
        held: () => undefined,
      },
    );
    const { inside, far } = places();
    // Waiting, far from the gate: nothing said; at it: the gate's word, once; away and back: again.
    placeYou(far);
    stepComing();
    expect([waiting(), said]).toEqual([true, []]);
    placeYou(inside);
    stepComing();
    stepComing();
    expect(said).toEqual([COMING]);
    placeYou(far);
    stepComing();
    placeYou(inside);
    stepComing();
    expect(said).toEqual([COMING, COMING]);
    // The country opened, its land outside not in: still waiting, still the yard's.
    await leaf.give();
    stepComing();
    expect([waiting(), out.length]).toEqual([true, 0]);
    // The land outside in: out, once.
    leaf.set(true);
    stepComing();
    stepComing();
    expect([waiting(), out.length]).toEqual([false, 1]);
    // Out: the gate says nothing more.
    stepComing();
    expect(said).toEqual([COMING, COMING]);
  });

  test("a country that cannot be had (none, or its asking threw): the yard alone, said once; asked again further apart; out as ever once it comes", async () => {
    const leaf = country();
    const w = ways([() => Promise.resolve(null), () => Promise.reject(new Error("unreadable")), () => leaf.opened]);
    awaitCountry({ site: SITE, ground: sitedGround(null, LAND) }, w.ways);
    await Bun.sleep(1);
    // None: no longer waiting (the gate as with the country shut), said once, asked again in 10 seconds.
    expect([waiting(), w.fell, w.waits.map((t) => t.ms)]).toEqual([false, [1], [WAIT_MOST, RETRY_MS.first]]);
    placeYou(places().inside);
    stepComing();
    expect(said).toEqual([]);
    // Asked again: it threw. Not said again; asked again in 20.
    w.waits[1]?.fn();
    await Bun.sleep(1);
    expect([w.fell, w.waits.map((t) => t.ms)]).toEqual([[1], [WAIT_MOST, RETRY_MS.first, 2 * RETRY_MS.first]]);
    // The minute's wait, the country fallen already: nothing more said.
    w.waits[0]?.fn();
    expect(w.fell).toEqual([1]);
    // Asked again: it opens, its land comes in, and you come out, once.
    w.waits[2]?.fn();
    await leaf.give();
    stepComing();
    expect(w.out).toEqual([]);
    leaf.set(true);
    stepComing();
    stepComing();
    expect(w.out.length).toBe(1);
  });

  test("a country that has not come in a minute (Leaf not reached): the yard alone meanwhile, said once; out as ever once it comes", async () => {
    const leaf = country();
    const w = ways([() => leaf.opened]);
    awaitCountry({ site: SITE, ground: sitedGround(null, LAND) }, w.ways);
    // The minute's wait asked for at once; nothing fell before it.
    expect([w.waits.map((t) => t.ms), w.fell]).toEqual([[WAIT_MOST], []]);
    w.waits[0]?.fn();
    expect([waiting(), w.fell.length]).toEqual([false, 1]);
    // It comes after all: out as ever.
    await leaf.give();
    leaf.set(true);
    stepComing();
    expect(w.out.length).toBe(1);
  });

  test("you come out only with the view at a step the country's ladder stands at, so the view keeps its scale", async () => {
    const leaf = country();
    const w = ways([() => leaf.opened]);
    awaitCountry({ site: SITE, ground: sitedGround(null, LAND) }, w.ways);
    await leaf.give();
    leaf.set(true);
    w.keeps.now = false;
    stepComing();
    expect(w.out.length).toBe(0);
    w.keeps.now = true;
    stepComing();
    expect(w.out.length).toBe(1);
  });

  test("a country opened whose land outside does not come in (Leaf has no part for it, or went away): in a minute the yard alone, said once; the land Leaf had none of asked again, further apart; out as ever once it comes", async () => {
    const leaf = country();
    const w = ways([() => leaf.opened]);
    awaitCountry({ site: SITE, ground: sitedGround(null, LAND) }, w.ways);
    await leaf.give();
    stepComing();
    expect([waiting(), w.fell]).toEqual([true, []]);
    // A minute, and the land outside still not in: the yard alone, said once; asked again in 10 seconds.
    w.waits[0]?.fn();
    expect([waiting(), w.fell, w.waits.map((t) => t.ms)]).toEqual([false, [1], [WAIT_MOST, RETRY_MS.first]]);
    placeYou(places().inside);
    stepComing();
    expect(said).toEqual([]);
    // Asked again: the country is open, so not opened again; what Leaf had none of asked for again, and again in 20.
    w.waits[1]?.fn();
    expect([w.opened(), leaf.again(), w.waits.map((t) => t.ms)]).toEqual([
      1,
      1,
      [WAIT_MOST, RETRY_MS.first, 2 * RETRY_MS.first],
    ]);
    // It comes in: out, once; nothing more is asked for.
    leaf.set(true);
    stepComing();
    w.waits[2]?.fn();
    expect([w.out.length, leaf.again(), w.fell]).toEqual([1, 1, [1]]);
  });

  test("one asking at a time: an opening still under way at the minute is never asked again beside it, and its end goes on as one", async () => {
    const leaf = country();
    const w = ways([() => leaf.opened, () => Promise.resolve(null)]);
    awaitCountry({ site: SITE, ground: sitedGround(null, LAND) }, w.ways);
    // The minute, the first opening still under way: the yard alone, and a wait before asking again.
    w.waits[0]?.fn();
    expect([w.fell, w.waits.map((t) => t.ms)]).toEqual([[1], [WAIT_MOST, RETRY_MS.first]]);
    // The wait ends, the opening still under way: not opened again.
    w.waits[1]?.fn();
    expect(w.opened()).toBe(1);
    // It opens: one country, its land asked on one ladder of waits.
    await leaf.give();
    expect(w.waits.map((t) => t.ms)).toEqual([WAIT_MOST, RETRY_MS.first, 2 * RETRY_MS.first]);
    leaf.set(true);
    stepComing();
    expect([w.out.length, w.opened()]).toEqual([1, 1]);
  });

  test("one wait at a time: an opening under way at the minute that ends before the first retry is due goes on as the one chain", async () => {
    const leaf = country();
    const w = ways([() => leaf.opened]);
    awaitCountry({ site: SITE, ground: sitedGround(null, LAND) }, w.ways);
    const ms = () => w.waits.map((t) => t.ms);
    // The minute, the opening still under way: the yard alone, a wait of 10 seconds set.
    w.waits[0]?.fn();
    expect(ms()).toEqual([WAIT_MOST, RETRY_MS.first]);
    // It opens before the 10 seconds are up: no second wait beside the one set.
    await leaf.give();
    expect(ms()).toEqual([WAIT_MOST, RETRY_MS.first]);
    // Each wait ends in one asking again and one wait after it.
    w.waits[1]?.fn();
    expect([leaf.again(), ms()]).toEqual([1, [WAIT_MOST, RETRY_MS.first, 2 * RETRY_MS.first]]);
    w.waits[2]?.fn();
    expect([leaf.again(), ms()]).toEqual([2, [WAIT_MOST, RETRY_MS.first, 2 * RETRY_MS.first, 4 * RETRY_MS.first]]);
  });

  test("the yard alone meanwhile, the country come and only the step holding you back: the feed says so once, the gate as you come to it, each time; zoomed in, out as ever", async () => {
    const leaf = country();
    const w = ways([() => leaf.opened]);
    awaitCountry({ site: SITE, ground: sitedGround(null, LAND) }, w.ways);
    w.waits[0]?.fn();
    await leaf.give();
    // Zoomed further out than the country's near steps; the land outside not in yet: nothing said, at the gate or in the feed.
    w.keeps.now = false;
    const { inside, far } = places();
    placeYou(inside);
    stepComing();
    expect([said, w.held()]).toEqual([[], 0]);
    placeYou(far);
    stepComing();
    // The land in: the feed says so, once.
    leaf.set(true);
    stepComing();
    stepComing();
    expect([w.held(), w.out.length, said]).toEqual([1, 0, []]);
    // At the gate: the same words, once each time you come to it.
    placeYou(inside);
    stepComing();
    stepComing();
    placeYou(far);
    stepComing();
    placeYou(inside);
    stepComing();
    expect([said, w.held()]).toEqual([[ZOOM_IN, ZOOM_IN], 1]);
    // Zoomed in to a step the country stands at: out, once; nothing more said.
    w.keeps.now = true;
    stepComing();
    stepComing();
    expect([w.out.length, said.length, w.held()]).toEqual([1, 2, 1]);
  });

  test("only a page opened at home (or in a visit) draws its yard first: every other way it opens is the country's first, waited for", () => {
    const at = { visiting: false, yardless: false, square: false, leftOut: false };
    expect([
      drawsYardFirst(at),
      drawsYardFirst({ ...at, visiting: true, leftOut: true }),
      drawsYardFirst({ ...at, square: true }),
      drawsYardFirst({ ...at, leftOut: true }),
      drawsYardFirst({ ...at, yardless: true, square: true }),
    ]).toEqual([true, true, false, false, false]);
  });
});
