/**
 * The play server's stage that places a yard on a capital home site (`stage-works.ts`,
 * `{ place: { near | site | beside } }`) stages a yard Leaf could have made: the home taken through
 * the chooser's own call (`Homes.take`), claimed and revisioned, so Leaf says the home and an outpost's
 * offer does not ask for one. A member's earlier claims are let go first, as their yard is staged anew.
 */
import { describe, expect, it } from "bun:test";

import { alice, countryLeaves, jsonOf } from "./country-leaf.ts";
import { A, B, C, SMALL, testRegion } from "./country-sites.ts";
import { stageWorks } from "./stage-works.ts";

const { leafWith } = countryLeaves();
const SITES = new Set([A.n, B.n, C.n, SMALL.n]);

/** Alice's yard staged as `ops`, with the test country's capital to choose its site in: the site it took, or -1. */
const stage = async (l: ReturnType<typeof leafWith>, ops: readonly unknown[]): Promise<number> => {
  const made = await l.leaf.run(stageWorks(alice, ops, [], undefined, "Alice", testRegion()));
  return made !== null && "sited" in made ? made.sited.site : -1;
};

describe("staging a yard on a capital home site", () => {
  it("takes the home through the chooser's call: Leaf says the home, the claim is kept, and an outpost's offer does not ask for one", async () => {
    const l = leafWith();
    const site = await stage(l, [{ yard: "mid" }, { place: { near: 0 } }]);
    expect(SITES.has(site)).toBe(true);
    const homes = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/homes"));
    expect(homes["home"]).toBe(site);
    const claims = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/claims"));
    expect(claims["claims"]).toEqual([expect.objectContaining({ site, kind: "home" })]);
    const offer = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/1/outposts"));
    expect(Reflect.get(Object(offer["refused"]), "code")).not.toBe("no_home");
  });

  it("staged again elsewhere, lets the earlier home go and takes the new one: one claim, Leaf's word the new site", async () => {
    const l = leafWith();
    const first = await stage(l, [{ yard: "mid" }, { place: { near: 0 } }]);
    const again = await stage(l, [{ yard: "mid" }, { place: { near: 1 } }]);
    expect([SITES.has(again), again === first]).toEqual([true, false]);
    const claims = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/claims"));
    expect(claims["claims"]).toEqual([expect.objectContaining({ site: again, kind: "home" })]);
  });
});
