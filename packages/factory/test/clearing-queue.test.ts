/**
 * The clearing queue (`src/clearing.ts`, the command `clearQueue`): with the order clerk, plots lined up
 * to clear are begun one after another inside the tick, each handed over once it has all it wants, as
 * the member's own press would, and left for the page to buy with the member's `buyPlot`; one that can
 * begin only once a plot before it is bought waits in its place until then. Kept and read back as it
 * was; a yard with no queue is kept as before.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bought, buying, give, must } from "./yards.ts";

const name = (p: F.Plot): string => F.plotName(F.LAND, p);

/** A yard with every goal done (the order clerk known) that owns the first ring, so plots that need clearing are for sale. */
function yard(): F.Yard {
  const y = F.create({ seed: 1, tier: F.TIERS.length });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  for (const p of F.LAND.plots)
    if (F.plotState(y, p.plot).state === "for sale" && !F.plotClearing(F.LAND, p.plot)) bought(y, p.id);
  return y;
}

/** The plots of a yard that need clearing and may be cleared now; and one that may be once `first` is owned. */
function plotsOf(y: F.Yard): { now: F.Plot[]; after: F.Plot; first: F.Plot } {
  const now = F.LAND.plots
    .map((p) => p.plot)
    .filter((p) => F.clearingState(y, p) === "to clear" && F.clearRefusal(y, p) === null);
  for (const first of now) {
    const probe = F.decode(F.encode(y)) ?? y;
    bought(probe, name(first));
    const after = F.LAND.plots
      .map((p) => p.plot)
      .find(
        (p) =>
          F.clearingState(y, p) === "to clear" && F.clearRefusal(y, p) !== null && F.clearRefusal(probe, p) === null,
      );
    if (after !== undefined) return { now, after, first };
  }
  throw new Error("no plot waits on another");
}

/** Everything the clearing being done wants, delivered to the depot, and a tick. */
function fill(y: F.Yard): void {
  const c = y.clearing;
  if (!c) throw new Error("nothing being cleared");
  for (const k of F.ALL_ITEMS)
    if ((c.want[k] ?? 0) > (c.filled[k] ?? 0)) F.deliver(y, k, (c.want[k] ?? 0) - (c.filled[k] ?? 0));
  F.step(y);
}

const lined = (y: F.Yard, plots: readonly F.Plot[]): string => {
  const did = give(y, { do: "clearQueue", plots: plots.map(name) });
  return "refused" in did ? `${did.refused}: ${did.why}` : "done";
};

describe("the clearing queue", () => {
  test("waits for the order clerk, and is refused for a plot twice, one cleared or owned, or one that needs no clearing", () => {
    const early = F.create({ seed: 1, tier: 5 });
    expect(lined(early, [])).toMatch(/^locked/);
    const y = yard();
    const { now } = plotsOf(y);
    const [a] = now;
    if (a === undefined) throw new Error("no plot to clear");
    expect(lined(y, [a, a])).toBe("cannot_queue_clearing: A plot is lined up twice");
    expect(lined(y, [F.plotNamed(F.LAND, "yard") ?? a])).toBe("cannot_queue_clearing: The Yard needs no clearing");
    expect(F.readCommand({ tick: 0, do: "clearQueue", plots: Array.from({ length: 9 }, () => "workings") })).toBeNull();
  });

  test("runs inside the tick: each handed over once it has all it wants, the next begun, the plots left for the page to buy", () => {
    const y = yard();
    const [a, b] = plotsOf(y).now;
    if (a === undefined || b === undefined) throw new Error("two plots to clear");
    expect(lined(y, [a, b])).toBe("done");
    expect([y.clearing?.plot, y.clearing?.queued, y.clearQueue]).toEqual([a, true, [b]]);
    fill(y);
    expect([y.cleared.at(-1), y.clearing?.plot, y.clearQueue, y.queueCleared]).toEqual([a, b, [], [a]]);
    fill(y);
    expect([y.cleared.slice(-2), y.clearing, y.queueCleared]).toEqual([[a, b], null, [a, b]]);
    // The page buys them with the member's own press: bought, a plot is the queue's no more.
    must(y, buying(y, name(a)));
    expect([y.plots.includes(a), y.queueCleared]).toEqual([true, [b]]);
  });

  test("a plot that may be cleared only once one before it is bought waits in its place, and begins once it is", () => {
    const y = yard();
    const { after, first } = plotsOf(y);
    expect(lined(y, [first, after])).toBe("done");
    fill(y);
    // Handed over, not bought: the next cannot begin, and waits.
    expect([y.clearing, y.clearQueue, y.queueCleared]).toEqual([null, [after], [first]]);
    F.step(y);
    expect(y.clearing).toBeNull();
    must(y, buying(y, name(first)));
    F.step(y);
    expect([y.clearing?.plot, y.clearing?.queued, y.clearQueue]).toEqual([after, true, []]);
  });

  test("a clearing it began stopped by its owner, the next lined up begins", () => {
    const y = yard();
    const [a, b] = plotsOf(y).now;
    if (a === undefined || b === undefined) throw new Error("two plots to clear");
    expect(lined(y, [a, b])).toBe("done");
    must(y, { do: "stopClearing", plot: name(a), start: y.clearing?.start });
    expect([y.clearing?.plot, y.clearing?.queued, y.clearQueue]).toEqual([b, true, []]);
  });

  test("kept and read back mid-queue, it goes on as the one kept; a yard with none keeps no queue", () => {
    const y = yard();
    const [a, b] = plotsOf(y).now;
    if (a === undefined || b === undefined) throw new Error("two plots to clear");
    expect(JSON.parse(F.encode(y)).clearQueue).toBeUndefined();
    expect(lined(y, [a, b])).toBe("done");
    fill(y);
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.QUEUED);
    const copy = F.decode(text);
    if (!copy) throw new Error("not read back");
    expect([copy.clearing?.plot, copy.clearing?.queued, copy.queueCleared]).toEqual([b, true, [a]]);
    fill(y);
    fill(copy);
    expect(F.check(copy)).toBe(F.check(y));
    expect(F.encode(copy)).toBe(F.encode(y));
  });
});
