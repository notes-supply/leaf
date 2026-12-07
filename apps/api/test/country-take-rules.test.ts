/**
 * A site is taken only as its town takes it, whichever way its land comes (`SiteWork.takeable`, asked by
 * both takes before any land is read or made): a home site of a town that takes outposts is never
 * taken as a home, and a capital home site never as an outpost, though its natural land is kept and a
 * take would be given it (`naturalTaking`). Refused as the land's making refuses them, in the same words.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { NaturalLands } from "../src/country/natural.ts";
import { alice, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { A, B, OUTPOST } from "./country-sites.ts";
import { until } from "./waits.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;

/** A town's natural lands made, as its map far out asks: `site`'s kept. */
async function naturalMade(l: Leaf, town: number, site: number): Promise<void> {
  expect((await l.settled("alice", "GET", `/v1/game/country/towns/${town}/lands`)).status).toBe(200);
  const made = () => l.leaf.run(NaturalLands.use((n) => Effect.succeed(n.site(site) !== undefined)));
  await until(made, `site ${site}'s natural land`);
}

/** An answer's status and its code and words. */
const refusal = async (r: Response): Promise<[number, unknown, unknown]> => {
  const body = await jsonOf(r);
  return [r.status, body["code"], body["message"]];
};

describe("a site taken as its town does not take it, its natural land kept", () => {
  it("an outpost town's home site taken as a home: refused, town_not_open, nothing kept", async () => {
    const l = leafWith();
    await naturalMade(l, OUTPOST().town, OUTPOST().n);
    await keep(l.leaf, alice, F.create({ seed: 7 }));
    const took = await l.settled("alice", "POST", "/v1/game/country/homes", { site: OUTPOST().n });
    expect(await refusal(took)).toEqual([409, "town_not_open", "That site is not in a town open for homes"]);
    const homes = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/homes"));
    expect(homes["home"]).toBeNull();
  });

  it("a capital home site taken as an outpost: refused, town_not_open, nothing kept", async () => {
    const l = leafWith();
    await naturalMade(l, 0, B.n);
    const y = F.create({ seed: 7, tier: 7 });
    y.till = 60_000 * F.MILLI;
    await keep(l.leaf, alice, y);
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const took = await l.settled("alice", "POST", "/v1/game/country/outposts", { site: B.n, price: F.OUTPOST_FIRST });
    expect(await refusal(took)).toEqual([409, "town_not_open", "That town takes no outposts"]);
    const claims = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/claims"));
    expect(claims["claims"]).toEqual([expect.objectContaining({ site: A.n, kind: "home" })]);
  });
});
