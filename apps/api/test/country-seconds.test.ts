/**
 * The capital's second-kind sites a yard is offered are only those whose land is sound: passes every
 * check a home's land is held to (`SOUND_SECONDS`, `src/country/site-work.ts`). One that is not is
 * never listed among a town's choices, and its take is refused before its land is made.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";

import { alice, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { SECOND, testSitesSound } from "./country-sites.ts";

const { leafWith } = countryLeaves();

/** The sites listed among the capital's choices for a player. */
const choices = async (l: ReturnType<typeof leafWith>, player: string): Promise<unknown[]> => {
  const body = await jsonOf(await l.settled(player, "GET", "/v1/game/country/towns/0/homes"));
  return (Array.isArray(body["sites"]) ? body["sites"] : []).map((c: unknown) => Reflect.get(Object(c), "site"));
};

describe("a second-kind site", () => {
  it("whose land is sound is offered and taken", async () => {
    const l = leafWith(true, ":memory:", undefined, { sites: () => testSitesSound(() => true) });
    await keep(l.leaf, alice, F.create({ seed: 7 }));
    expect(await choices(l, "alice")).toContain(SECOND.n);
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: SECOND.n })).status).toBe(200);
  });

  it("whose land is not sound is not offered, and its take is refused before its land is made", async () => {
    const l = leafWith(true, ":memory:", undefined, { sites: () => testSitesSound((n) => n !== SECOND.n) });
    await keep(l.leaf, alice, F.create({ seed: 7 }));
    expect(await choices(l, "alice")).not.toContain(SECOND.n);
    const res = await l.settled("alice", "POST", "/v1/game/country/homes", { site: SECOND.n });
    expect([res.status, await jsonOf(res)]).toEqual([
      409,
      { code: "not_offered", message: "That larger site is not offered to your yard" },
    ]);
  });
});
