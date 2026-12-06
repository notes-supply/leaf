/**
 * The country's sites on Leaf (`src/country/sites.ts`): what is being worked out is held apart from
 * what is kept, so a question asked again while it is worked out is never worked out twice, however
 * many others wait beside it (more than the `HOLDINGS_KEPT` answers kept).
 */
import { describe, expect, it } from "bun:test";

import { Effect } from "effect";

import { CountrySites, HOLDINGS_KEPT, sitesOn, type SiteWorker } from "../src/country/sites.ts";

/** A sites' thread that never answers, counting what it is asked, by the yard's first plot. */
function stalled() {
  const asked = new Map<string, number>();
  const worker: SiteWorker = {
    homes: () => Effect.never,
    holding: (_town, reached) =>
      Effect.suspend(() => {
        const key = reached[0] ?? "";
        asked.set(key, (asked.get(key) ?? 0) + 1);
        return Effect.never;
      }),
    seconds: () => Effect.never,
    land: () => Effect.never,
    outposts: () => Effect.never,
    outpostLand: () => Effect.never,
    routeLength: () => Effect.never,
    siteMap: () => Effect.never,
  };
  return { asked, worker };
}

describe("the country's sites", () => {
  it("work out a question asked again while it is worked out once, however many others wait", async () => {
    const { asked, worker } = stalled();
    const waiting = HOLDINGS_KEPT + 44;
    const again = await Effect.runPromise(
      Effect.gen(function* () {
        const sites = yield* CountrySites;
        if (sites === null) throw new Error("no sites");
        for (let k = 0; k < waiting; k++) yield* sites.holding(0, [`plot-${k}`]);
        yield* Effect.sleep("5 millis");
        const answer = yield* sites.holding(0, ["plot-0"]);
        // Whatever the thread was asked meanwhile, it has been asked by now.
        yield* Effect.sleep("5 millis");
        return answer;
      }).pipe(Effect.provide(sitesOn(Effect.succeed(worker))), Effect.scoped),
    );
    expect(again).toEqual({ is: "coming", seconds: 2 });
    expect([asked.size, asked.get("plot-0")]).toEqual([waiting, 1]);
  });
});
