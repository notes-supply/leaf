/**
 * Taking a home is never time away (`placeOn`, the rules' `seen`): a member who spends minutes
 * choosing a site, no command sent meanwhile, takes it and comes into their yard told nothing of a
 * time away; the same yard left where it was for those minutes is told of them.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";

import { alice, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { A } from "./country-sites.ts";

const { leafWith } = countryLeaves();
const MINUTES = 10;

/** A Leaf with Alice's yard kept as she leaves it now, something built and making. */
async function aliceNow() {
  const l = leafWith(true);
  const y = staged("small");
  y.at = l.clock.now;
  await keep(l.leaf, alice, y);
  return l;
}

/** What the yard as the page is given it says of a time away (its `away`, which the page's letter shows): its seconds, or null for none. */
const awaySeconds = (body: Record<string, unknown>): number | null => {
  const view = F.readView(body["state"]);
  if (!view) throw new Error("Not a yard's view");
  const away: unknown = Reflect.get(Object(JSON.parse(view.yard)), "away");
  const seconds: unknown = away === undefined ? null : Reflect.get(Object(away), "seconds");
  return typeof seconds === "number" ? seconds : null;
};

describe("a time away", () => {
  it(`is told of a yard left ${MINUTES} minutes with no command`, async () => {
    const l = await aliceNow();
    l.clock.now += MINUTES * 60_000;
    expect(awaySeconds(await jsonOf(await l.settled("alice", "GET", "/v1/game/play/works")))).toBe(
      MINUTES * 60 - F.LEAD / 10,
    );
  });

  it(`is never the minutes spent choosing a home: taken after ${MINUTES} minutes, the yard tells of none`, async () => {
    const l = await aliceNow();
    l.clock.now += MINUTES * 60_000;
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    expect(awaySeconds(await jsonOf(await l.settled("alice", "GET", "/v1/game/play/works")))).toBeNull();
  });
});
