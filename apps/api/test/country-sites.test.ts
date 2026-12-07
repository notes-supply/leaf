/**
 * The country's sites on Leaf (`src/country/sites.ts`): what is being worked out is held apart from
 * what is kept, so a question asked again while it is worked out is never worked out twice, however
 * many others wait beside it (more than the `HOLDINGS_KEPT` answers kept).
 */
import { describe, expect, it } from "bun:test";

import { Effect } from "effect";

import { CountrySites, HOLDINGS_KEPT, sitesOn, type SiteWorker } from "../src/country/sites.ts";
import { turnsUntil } from "./waits.ts";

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
    drives: () => Effect.never,
    outpostTowns: () => Effect.never,
    ends: () => Effect.never,
    takeable: () => Effect.never,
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
        // Each question goes to the thread on a fiber of its own: until it has been asked them all.
        yield* turnsUntil(() => asked.size >= waiting, "every question at the thread");
        const answer = yield* sites.holding(0, ["plot-0"]);
        // A question asked after it, once at the thread, shows that whatever went before has too.
        yield* sites.holding(0, ["plot-after"]);
        yield* turnsUntil(() => asked.has("plot-after"), "the question asked after it, at the thread");
        return answer;
      }).pipe(Effect.provide(sitesOn(Effect.succeed(worker))), Effect.scoped),
    );
    expect(again).toEqual({ is: "coming", seconds: 2 });
    expect([asked.size, asked.get("plot-0")]).toEqual([waiting + 1, 1]);
  });
});
