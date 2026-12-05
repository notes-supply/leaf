/**
 * Filled orders handed over by the page itself (`auto.ts`): which go when (the switch, the order
 * clerk known, a visit, the letter, each tried once and again only after a newer read of Leaf's yard,
 * a few times at most), the switch kept on this device, and a page on a stand-in Leaf that opens with
 * every hook filled: without the order clerk nothing goes, whatever the switch kept, and the switch
 * stays kept for a yard that has it.
 */
import { describe, expect, test } from "bun:test";

import { check, create, goal, isFilled, ORDER_WAITS, stepTo, type Yard } from "@sequoia-leaf/factory";
import { learn } from "@sequoia-leaf/factory/test/goals.ts";
import { keptText } from "@sequoia-leaf/kit/keep.ts";
import { type Reply, type Sent, standin } from "@sequoia-leaf/kit/standin.ts";

import { ctx, type FakeLeaf, isRecord, net, opened, until, useFakeLeaf } from "../test/fake-leaf.ts";
import {
  AUTO,
  autoOpen,
  due,
  forgetTried,
  handOverAct,
  handOverDue,
  type Moment,
  ready,
  setAutoHandOver,
  type Tried,
  triedAgain,
} from "./auto.ts";
import { S } from "./state.ts";
import { collect, differences, doNow, parseScreen, type Screen, screen, yardReads } from "./yard.ts";

useFakeLeaf();

const ON: Moment = { on: true, open: true, visiting: false, letter: false, takes: true, reads: 1 };
const none: ReadonlyMap<number, Tried> = new Map();

describe("which filled orders the page hands over itself", () => {
  test("every one ready, in the board's order, only with the switch on and the order clerk known, on the member's own yard, with no letter up, and the yard taking commands", () => {
    expect(due(ON, [4, 2, 7], none)).toEqual([4, 2, 7]);
    for (const off of [{ on: false }, { open: false }, { visiting: true }, { letter: true }, { takes: false }])
      expect([off, due({ ...ON, ...off }, [4, 2, 7], none)]).toEqual([off, []]);
  });

  test("each once a page load; one tried again only after a newer read of Leaf's yard, and at most a few times", () => {
    const tried = new Map<number, Tried>([[4, triedAgain(undefined, 1)]]);
    expect(tried.get(4)).toEqual({ times: 1, reads: 1 });
    // Tried at this read: not again, however often it is asked.
    expect(due(ON, [4, 2], tried)).toEqual([2]);
    // Leaf's yard read since: tried again, up to `AUTO.tries` times in all.
    for (let times = 1, reads = 2; times < AUTO.tries; times++, reads++) {
      expect(due({ ...ON, reads }, [4], tried)).toEqual([4]);
      tried.set(4, triedAgain(tried.get(4), reads));
    }
    expect(tried.get(4)?.times).toBe(AUTO.tries);
    expect(due({ ...ON, reads: 99 }, [4], tried)).toEqual([]);
  });

  test("goes as the page's own hand-over, marked only when the page does it by itself", () => {
    expect([handOverAct(3, true), handOverAct(3, false)]).toEqual([
      { do: "handOver", order: 3, auto: true },
      { do: "handOver", order: 3 },
    ]);
  });
});

/** The screen's settings, kept and read back. */
const back = (s: Screen): Screen => parseScreen(JSON.stringify(s));

describe("the switch", () => {
  test("is kept when on, and dropped when off or nonsense", () => {
    const plain = { taught: [], zoom: 0, grades: {} };
    expect(back({ ...plain, autoHandOver: true })).toEqual({ ...plain, autoHandOver: true });
    for (const autoHandOver of [false, "yes", 1])
      expect(parseScreen(JSON.stringify({ ...plain, autoHandOver }))).toEqual(plain);
  });

  test("is kept on this device as it is turned, and read back so", async () => {
    await opened();
    setAutoHandOver(true);
    expect(parseScreen(keptText("works.screen.v1")).autoHandOver).toBe(true);
    setAutoHandOver(false);
    expect([screen.autoHandOver, parseScreen(keptText("works.screen.v1")).autoHandOver]).toEqual([
      undefined,
      undefined,
    ]);
  });
});

/**
 * A yard with every hook of its board filled (eight, at tier 9), and each order counting: by default
 * with all of tier 8 done, the order clerk among it; at `tier` 8, with it only if `clerk`.
 */
function allFilled(away = false, tier = 9, clerk = false): Yard {
  const y = create({ seed: 7, tier });
  if (clerk) learn(y, goal("clerk"));
  y.at = ctx().now;
  // Its owner away long enough for a letter: run on more than five minutes since they were last there.
  stepTo(y, y.tick + (away ? 3100 : ORDER_WAITS));
  for (const o of y.board) o.filled.set(o.want);
  y.at = ctx().now;
  return y;
}

/** The page's own hand-over, by the command it sends (the screen's part needs a page; `events.ts`). */
const hand = (order: number): unknown => doNow(handOverAct(order, true));

/** The page's clock on by `seconds`, its hand-over step taken: the order it handed over, or null. */
function onBy(seconds: number, letter = false): number | null {
  S.t += seconds;
  return handOverDue(letter, hand);
}

/** The stand-in Leaf, counting the commands in each batch it is sent. */
function counting(fake: FakeLeaf): number[] {
  const sizes: number[] = [];
  net.world?.done();
  net.world = standin({
    ...fake.routes,
    "POST /v1/game/play/works": (sent: Sent): Reply => {
      sizes.push(isRecord(sent.body) && Array.isArray(sent.body.commands) ? sent.body.commands.length : -1);
      return fake.routes["POST /v1/game/play/works"](sent);
    },
  });
  return sizes;
}

describe("a page with the switch on", () => {
  test("opened with every hook filled, hands each over once, one at a time, marked: a batch never more than eight", async () => {
    forgetTried();
    const fake = await opened(allFilled());
    const sizes = counting(fake);
    const filled = fake.leaf.yard.board.map((o) => o.id);
    expect(filled).toHaveLength(8);
    const handed = fake.leaf.yard.handed;
    // Off: nothing goes.
    expect(onBy(AUTO.gap)).toBeNull();
    setAutoHandOver(true);
    const gone: (number | null)[] = [];
    for (let k = 0; k < 10; k++) {
      gone.push(onBy(AUTO.gap));
      // A moment later is too soon for another.
      expect(onBy(AUTO.gap / 4)).toBeNull();
    }
    await until(() => fake.leaf.yard.handed - handed === 8);
    await Bun.sleep(5);
    expect(gone).toEqual([...filled, null, null]);
    expect(fake.leaf.commands.map((c) => (isRecord(c) ? [c.do, c.order, c.auto] : c))).toEqual(
      filled.map((order) => ["handOver", order, true]),
    );
    expect(sizes.every((n) => n >= 1 && n <= 8)).toBe(true);
    // Leaf hung a fresh order on each hook, and the copy is Leaf's yard.
    expect([fake.leaf.yard.handed - handed, S.world.board.length, differences(), yardReads()]).toEqual([8, 8, 0, 1]);
    expect(check(S.world)).toBe(check(fake.leaf.yard));
    setAutoHandOver(false);
  });

  test("hands over nothing while the letter about a time away is up; once it is put away, what it listed goes", async () => {
    forgetTried();
    await opened(allFilled(true));
    setAutoHandOver(true);
    expect(S.world.away).not.toBeNull();
    expect(S.world.board.filter((o) => isFilled(o.want, o.filled))).toHaveLength(8);
    const [first] = ready(S.world);
    expect([first, onBy(AUTO.gap), onBy(AUTO.gap)]).toEqual([expect.any(Number), null, null]);
    // Putting the letter away collects: then the orders go, but not while the page says the letter is up.
    expect("refused" in collect()).toBe(false);
    expect([S.world.away, onBy(AUTO.gap, true)]).toEqual([null, null]);
    expect(onBy(AUTO.gap)).toBe(first ?? -1);
    setAutoHandOver(false);
  });

  test("on a yard without the order clerk hands nothing over, and sends nothing, whatever the switch kept; a hand-over pressed goes as always, and the switch stays kept", async () => {
    forgetTried();
    const fake = await opened(allFilled(false, 8));
    const sizes = counting(fake);
    setAutoHandOver(true);
    expect([S.world.open.tier, autoOpen(S.world), screen.autoHandOver]).toEqual([8, false, true]);
    const filled = ready(S.world);
    expect(filled.length).toBeGreaterThan(1);
    const handed = fake.leaf.yard.handed;
    for (let k = 0; k < AUTO.tries + 3; k++) expect(onBy(AUTO.gap)).toBeNull();
    await Bun.sleep(5);
    expect([sizes, fake.leaf.commands, fake.leaf.yard.handed - handed]).toEqual([[], [], 0]);
    // Pressed, an order is handed over as it always was: not marked, and Leaf takes it.
    const [first = -1] = filled;
    expect("refused" in doNow(handOverAct(first, false))).toBe(false);
    await until(() => fake.leaf.yard.handed - handed === 1);
    expect(fake.leaf.commands.map((c) => (isRecord(c) ? [c.do, c.order, c.auto] : c))).toEqual([
      ["handOver", first, undefined],
    ]);
    // The page's own hand-over, marked, is refused on the page's copy before it is sent.
    const [second = -1] = ready(S.world);
    expect(doNow(handOverAct(second, true))).toEqual(
      expect.objectContaining({ refused: "locked", why: "Handing orders over automatically is not unlocked yet" }),
    );
    expect(onBy(AUTO.gap)).toBeNull();
    expect([differences(), check(S.world)]).toEqual([0, check(fake.leaf.yard)]);
    // The switch is as it was left, on this device, for when the yard has the order clerk.
    expect([screen.autoHandOver, parseScreen(keptText("works.screen.v1")).autoHandOver]).toEqual([true, true]);
    setAutoHandOver(false);
  });

  test("kept on from a yard without the order clerk, hands over on a tier 8 yard that has it", async () => {
    forgetTried();
    const fake = await opened(allFilled(false, 8, true));
    setAutoHandOver(true);
    expect([S.world.open.tier, autoOpen(S.world)]).toEqual([8, true]);
    const handed = fake.leaf.yard.handed;
    const [first] = ready(S.world);
    expect(onBy(AUTO.gap)).toBe(first ?? -1);
    await until(() => fake.leaf.yard.handed - handed === 1);
    expect(fake.leaf.commands.map((c) => (isRecord(c) ? [c.do, c.order, c.auto] : c))).toEqual([
      ["handOver", first, true],
    ]);
    expect(check(S.world)).toBe(check(fake.leaf.yard));
    setAutoHandOver(false);
  });

  test("tries an order Leaf says is not filled again only after reading Leaf's yard, and gives up after a few", async () => {
    forgetTried();
    const y = allFilled();
    // Leaf's first order is not filled; the page's copy, run ahead, thinks it is.
    const first = y.board[0];
    if (!first) throw new Error("no board");
    first.filled.fill(0);
    const fake = await opened(y);
    setAutoHandOver(true);
    const id = first.id;
    /** The copy, run ahead, has that order filled; the others it leaves for another time. */
    const onlyThat = (): void => {
      for (const o of S.world.board) o.filled.fill(0);
      S.world.board.find((o) => o.id === id)?.filled.set(first.want);
    };
    const tries: number[] = [];
    for (let k = 0; k < AUTO.tries + 2; k++) {
      onlyThat();
      const reads = yardReads();
      if (onBy(AUTO.gap) !== id) continue;
      tries.push(k);
      // Leaf turns it down, and the page takes Leaf's yard: the order back on the board, not filled.
      // oxlint-disable-next-line no-await-in-loop -- one try after another
      await until(() => yardReads() > reads);
      expect(S.world.board.some((o) => o.id === id)).toBe(true);
    }
    expect([tries, yardReads()]).toEqual([Array.from({ length: AUTO.tries }, (_, k) => k), 1 + AUTO.tries]);
    expect(fake.leaf.commands.filter((c) => isRecord(c) && c.order === id)).toHaveLength(AUTO.tries);
    expect(fake.leaf.yard.handed).toBe(y.handed);
    setAutoHandOver(false);
  });
});
