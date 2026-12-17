/**
 * The line of clearings as the page says and changes it (`queue.ts`), and what the page buys of it
 * (`queue-buys.ts`), against the rules themselves on the game's own land: the line in the order made,
 * what each wants and costs, the plot that waits for the one before it to be bought, the total in
 * buying order, and which cleared plot is bought next.
 */
import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { give } from "@sequoia-leaf/factory/test/yards.ts";

import { makeLane } from "./lane.ts";
import { layout, preparePlotLane } from "./layout.ts";
import { BUYS, dueToBuy, triedKey } from "./queue-buys.ts";
import { clerkGoal, lineMoved, lineWith, lineWithout, mayLineUp, mayQueue, placeOf, queueView } from "./queue.ts";
import { atOnce } from "./steps.ts";

const LAND = F.LAND;
const WORKINGS = F.plotOn(LAND, "workings");
const FLATS = F.plotOn(LAND, "flats");

/** A yard past tier 4's commission owning the first ring, with the order clerk known unless `clerk` says not. */
function yard(clerk = true): F.Yard {
  const y = F.create({ seed: 5, tier: 5 });
  for (let more = true; more;) {
    const p = y.land.plots.find((q) => q.ring === 1 && F.plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) F.buyPlot(y, p.plot, F.plotPrice(y, p.plot), Infinity);
  }
  const by = clerkGoal();
  if (clerk && by !== null) {
    y.done = [...y.done, by];
    F.reopen(y);
  }
  return y;
}
/** A plot to clear that is not for sale until The Old Workings is the yard's: it touches it, and no land the yard owns. */
function behind(y: F.Yard): F.Plot {
  const p = y.land.plots.find(
    (q) =>
      q.step <= y.open.land &&
      F.plotClearing(y.land, q.plot) !== null &&
      F.plotState(y, q.plot).state === "not yet" &&
      y.land.touch[q.plot]?.includes(WORKINGS) === true,
  );
  if (!p) throw new Error("no plot behind The Old Workings");
  return p.plot;
}
const names = (y: F.Yard): string[] => (queueView(y)?.line ?? []).map((l) => `${l.is}: ${l.name}`);

test("the clerk's research is what lets a yard line clearings up", () => {
  expect(clerkGoal()).not.toBeNull();
  expect([mayQueue(yard(false)), mayQueue(yard())]).toEqual([false, true]);
  const y = yard(false);
  expect(F.takeClearing(y, WORKINGS, "")).toBe(true);
  expect(mayLineUp(y, FLATS)).toBe(false);
  expect(queueView(y)).toBeNull();
});

test("the line is in the order made: the one being cleared, then those lined up, each with what it wants and its price now", () => {
  const y = yard();
  expect(F.takeClearing(y, WORKINGS, "")).toBe(true);
  expect(mayLineUp(y, FLATS)).toBe(true);
  F.lineUp(y, lineWith(y, FLATS));
  const far = behind(y);
  expect(mayLineUp(y, far)).toBe(true);
  F.lineUp(y, lineWith(y, far));
  expect([placeOf(y, FLATS), placeOf(y, far), placeOf(y, WORKINGS)]).toEqual([1, 2, 0]);
  const view = queueView(y);
  expect(names(y)).toEqual([
    "clearing: The Old Workings",
    `lined up: ${LAND.plots[FLATS]?.name ?? ""}`,
    `lined up: ${LAND.plots[far]?.name ?? ""}`,
  ]);
  expect(view?.line.map((l) => l.wants)[0]).toBe("600 lanterns and 900 pipes");
  expect(view?.line.map((l) => l.price)).toEqual([WORKINGS, FLATS, far].map((p) => F.plotPrice(y, p)));
  // The plot behind the workings waits for them to be bought; the flats touch the yard and wait for nothing.
  expect(view?.line.map((l) => l.waits?.plots.map((p) => p.plot) ?? [])).toEqual([[], [], [WORKINGS]]);
  expect(view?.line[2]?.waits?.text).toContain(LAND.plots[WORKINGS]?.name ?? "");
  // The total is what they cost bought in this order: land that rises is dearer by the second and third.
  const owned = [...y.plots];
  let total = 0;
  for (const p of [WORKINGS, FLATS, far]) {
    total += F.plotPrice({ land: y.land, plots: owned }, p);
    owned.push(p);
  }
  expect(view?.total).toBe(total);
  expect(total).toBeGreaterThanOrEqual([WORKINGS, FLATS, far].reduce((sum, p) => sum + F.plotPrice(y, p), 0));
});

test("a plot is moved sooner or later and taken out by sending the whole line", () => {
  const y = yard();
  F.takeClearing(y, WORKINGS, "");
  const far = behind(y);
  F.lineUp(y, [FLATS, far]);
  expect(lineMoved(y, far, -1)).toEqual([far, FLATS]);
  expect(lineMoved(y, FLATS, 1)).toEqual([far, FLATS]);
  // Nowhere to move it: as it is.
  expect(lineMoved(y, FLATS, -1)).toEqual([FLATS, far]);
  expect(lineWithout(y, FLATS)).toEqual([far]);
  expect(F.lineUpRefusal(y, lineMoved(y, far, -1))).toBeNull();
});

test("the queue hands a clearing over and begins the next inside the tick; the page buys the cleared plot, the first it has the Coins for", () => {
  const y = yard();
  F.takeClearing(y, WORKINGS, "");
  F.lineUp(y, [FLATS]);
  const c = y.clearing;
  if (!c) throw new Error("nothing is being cleared");
  c.filled.set(c.want);
  F.step(y);
  expect([y.queueCleared, y.clearing?.plot, y.clearQueue]).toEqual([[WORKINGS], FLATS, []]);
  expect(names(y)).toEqual(["to buy: The Old Workings", `clearing: ${LAND.plots[FLATS]?.name ?? ""}`]);
  const price = F.plotPrice(y, WORKINGS);
  const none = new Map();
  expect(dueToBuy(y, price - 1, 0, none)).toBeNull();
  expect(dueToBuy(y, price, 0, none)).toBe(WORKINGS);
  // Tried and refused, it is tried again only once Leaf's yard has been read since, and three times at most.
  expect(dueToBuy(y, price, 0, new Map([[triedKey(y, WORKINGS), { times: 1, reads: 0 }]]))).toBeNull();
  expect(dueToBuy(y, price, 1, new Map([[triedKey(y, WORKINGS), { times: 1, reads: 0 }]]))).toBe(WORKINGS);
  expect(dueToBuy(y, price, 9, new Map([[triedKey(y, WORKINGS), { times: BUYS.tries, reads: 0 }]]))).toBeNull();
  // Bought by the member's own buying, it leaves the line.
  expect(F.buyPlot(y, WORKINGS, price, price)).toMatchObject({ ok: true });
  expect(names(y)).toEqual([`clearing: ${LAND.plots[FLATS]?.name ?? ""}`]);
});

test.each(["clear", "blocked"])("the queue buys a plot with the prepared lane %s", (path) => {
  const y = yard();
  y.cleared.push(WORKINGS);
  y.queueCleared.push(WORKINGS);
  const was = F.encode(y);
  const before = layout(y);
  const lane = atOnce(preparePlotLane(y));
  expect(F.encode(y)).toBe(was);
  expect(layout(y)).toBe(before);
  if (path === "blocked") {
    const [x, z] = y.land.depot;
    expect("refused" in give(y, { do: "build", kind: "crate", x, y: z + 3, dir: 0 })).toBe(false);
  }
  const bought = give(y, { do: "buyPlot", plot: "workings", price: F.plotPrice(y, WORKINGS) });
  expect("refused" in bought).toBe(false);
  const after = layout(y);
  expect(after.lane === lane).toBe(path === "clear");
  expect(after.lane).toEqual(makeLane(y, after.gate));
});
