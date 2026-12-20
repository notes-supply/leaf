import { expect, test } from "bun:test";

import { check, create, ORDER_WAITS, plotOn, plotPrice, stepTo } from "@sequoia-leaf/factory";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { ctx, opened, useFakeLeaf } from "../test/fake-leaf.ts";
import { stepWalkers } from "./actors.ts";
import { setAutoHandOver } from "./auto.ts";
import { atTheGate, callers } from "./events.ts";
import { S } from "./state.ts";
import { coins, drained, runYard } from "./yard.ts";

useFakeLeaf();

test("automatic handovers and plot purchases leave catch-up to the frames, then go through together", async () => {
  const y = create({ tier: 9, seed: 7 });
  stepTo(y, ORDER_WAITS);
  const order = y.board[0];
  if (!order) throw Error("No order");
  order.filled.set(order.want);
  y.plots.push(...y.land.plots.filter((p) => p.ring === 1).map((p) => p.plot));
  const plot = plotOn(y.land, "workings");
  y.cleared.push(plot);
  y.queueCleared.push(plot);
  y.at = ctx().now;
  const fake = await opened(y, plotPrice(y, plot));
  const page = aPage();
  const feed = new Part("div");
  Object.assign(document, { getElementById: (id: string) => (id === "feed" ? feed : null) });
  try {
    setAutoHandOver(true);
    callers();
    stepWalkers(60);
    // Back after 50 seconds, with time for only a few ticks in the first frame.
    fake.leaf.ms = 50_000;
    const back = 1000 + fake.leaf.ms;
    const clock = { ms: back };
    performance.now = () => clock.ms++;
    runYard(back);
    const partial = S.home.tick;
    expect(partial).toBeLessThan(y.tick + 500);
    atTheGate(false);
    expect([S.home.tick, S.home.handed, S.home.queueCleared, feed.children.length]).toEqual([partial, 0, [plot], 0]);

    performance.now = () => back;
    runYard(back);
    S.t += 0.25;
    atTheGate(false);
    await drained();
    expect([S.home.handed, S.home.plots.includes(plot), coins(), feed.children.length]).toEqual([
      1,
      true,
      order.pay,
      2,
    ]);
    expect(fake.leaf.commands).toHaveLength(2);
    expect(check(S.home)).toBe(check(fake.leaf.yard));
  } finally {
    page.done();
  }
});
