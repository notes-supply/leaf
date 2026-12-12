/**
 * One size at a time: bun packages/factory/review/size.ts 4836   (also 14508, 24180, 48360).
 * Keep the same LEAD before and after the hour, as in exact.ts. No database or network.
 */
import { loadavg } from "node:os";

import * as F from "../src/index.ts";
import { cost, running } from "../test/running.ts";

const { facts, copy } = await running(Number(process.argv[2]));
const load = loadavg()[0];
const times = cost(copy, (y, ticks) => {
  F.FACTORY.advance(y, {
    now: y.at + (ticks + F.LEAD) * F.TICK_MS,
    player: { id: "", guest: false },
    seed: 1,
    room: 1e12,
    awards: [],
    postcards: {},
  });
});
console.log(
  JSON.stringify({ ...facts, ...times, load, endLoad: loadavg()[0], peakRssKiB: process.resourceUsage().maxRSS }),
);
