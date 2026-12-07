/**
 * Outposts through Leaf's routes (`src/country/outpost-keeping.ts`, `docs/COUNTRY.md` 10): taken for
 * their price in the yard's one transaction with the claim and the record; asked again, answered as
 * taken with the Coins moved once; refused for the tier, the Coins, the town, a site somebody has,
 * and a player with no home; given up; answered for by the stills and "where a yard stands" as a
 * home is; and none of it while the country is shut.
 */
import { describe, expect, it } from "bun:test";

import type { PlayerId } from "@sequoia-leaf/core";
import { legsOf } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { Coins, WELCOME_COINS } from "../src/play/coins.ts";
import { LandRecords } from "../src/play/lands.ts";
import type { Play } from "../src/play/service.ts";
import { alice, bob, carol, countryLeaves, jsonOf, keep, onNow } from "./country-leaf.ts";
import { A, B, C, OUTPOST, OUTPOST2, testRegion, testSites } from "./country-sites.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;

/** A yard at tier `tier` open, with `coins` in its till. */
const yardAt = (tier: number, coins: number): F.Yard => {
  const y = F.create({ seed: 7, tier });
  y.till = coins * F.MILLI;
  return y;
};

/** A player with a yard of `tier` and a home on a site. */
async function homed(
  l: Leaf,
  who: "alice" | "bob" | "carol",
  player: PlayerId,
  site: number,
  tier = 7,
  coins = 60_000,
) {
  await keep(l.leaf, player, yardAt(tier, coins));
  expect((await l.settled(who, "POST", "/v1/game/country/homes", { site })).status).toBe(200);
}

/** The drive from a home's site to a site as the plan's legs give it: its lanes and its roads (`country-drives.test.ts`). */
const wayOf = (from: number, site: number): { lanes: number; roads: number } | null => {
  const legs = legsOf(testRegion().layout, from, site)?.legs;
  return legs === undefined ? null : { lanes: legs[0] + legs[2], roads: legs[1] };
};
/** The test town's two outpost sites as the list gives them (by site), the first as said and the second free, each with the drive from a home on `from` (`country-drives.test.ts`). */
const twoSites = (first: { free: boolean; yours: boolean }, from = A.n) =>
  [
    { site: OUTPOST().n, ...first, drive: wayOf(from, OUTPOST().n) },
    { site: OUTPOST2().n, free: true, yours: false, drive: wayOf(from, OUTPOST2().n) },
  ].toSorted((a, b) => a.site - b.site);
const balance = (l: Leaf, player: PlayerId): Promise<number> => l.leaf.run(Coins.use((c) => c.balance(player)));
/** A take, at the price the page was shown: the first outpost's unless said. */
const take = (l: Leaf, who: string, site = OUTPOST().n, price: number = F.OUTPOST_FIRST) =>
  l.settled(who, "POST", "/v1/game/country/outposts", { site, price });
/** A field of something read off JSON, if it is a record. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);
/** An answer's status and its code. */
const code = async (r: Response): Promise<[number, unknown]> => [r.status, (await jsonOf(r))["code"]];

/** The version a player's state is kept at, and its outposts' sites and land records, as stored. */
const stateOf = async (l: Leaf, player: PlayerId) => {
  const [row] = await l.leaf.query<{ state: string }>(
    (sql) => sql`SELECT state FROM play_state WHERE player_id = ${player}`,
  );
  const raw: unknown = JSON.parse(row?.state ?? "{}");
  const kept = field(raw, "outposts");
  return {
    v: field(raw, "v"),
    outposts: Array.isArray(kept) ? kept.map((o: unknown) => [field(o, "site"), field(o, "land")]) : undefined,
  };
};

describe("taking an outpost", () => {
  it("in another town, for its price: its claim an outpost, its land a record, the yard keeping it", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const res = await take(l, "alice");
    expect(res.status).toBe(200);
    const taken = await jsonOf(res);
    // Read before it is matched: a match puts its matchers into the object it is given.
    const land = String(taken["land"]);
    expect(taken).toMatchObject({ site: OUTPOST().n, town: OUTPOST().town, land: expect.any(String) });
    const [claim] = await l.leaf.query<{ kind: string; land_id: string }>(
      (sql) => sql`SELECT kind, land_id FROM world_claims WHERE site = ${OUTPOST().n}`,
    );
    expect(claim).toEqual({ kind: "outpost", land_id: land });
    const state = await stateOf(l, alice);
    expect([state.v, state.outposts]).toEqual([F.OUTPOSTS, [[OUTPOST().n, land]]]);
    // Her yard was kept with no Coins account: the welcome she held opens it, then the till paid in
    // and the price paid: 300 and 60,000, less 50,000.
    expect(await balance(l, alice)).toBe(WELCOME_COINS + 60_000 - F.OUTPOST_FIRST);
    // Where its yard stands, and its still, as a home's.
    const where = await jsonOf(await l.app.request(`/v1/game/country/lands/${land}`));
    expect([where["site"], where["kind"]]).toEqual([OUTPOST().n, "outpost"]);
    const still = await l.app.request(`/v1/game/country/stills/${OUTPOST().n}`);
    expect([still.status, (await jsonOf(still))["land"]]).toEqual([200, land]);
  });

  it("gives a land with a bed of each of its town's two things in the house's power: a gatherer there is the first command", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const id = String((await jsonOf(await take(l, "alice")))["land"]);
    const named = await l.leaf.run(LandRecords.use((lands) => lands.named([id])));
    const body = "records" in named ? named.records.get(id) : undefined;
    const land = body === undefined ? null : F.landFromRecord(body, id);
    if (land === null) throw new Error("the outpost's land does not read");
    // A tile of the house's plot within its power that holds something to gather.
    const [hx, hy] = land.depot;
    const reach = F.squared(F.REACH.depot);
    const tile = Array.from(land.plot.keys()).find((i) => {
      const [dx, dy] = [(i % land.w) - hx, Math.floor(i / land.w) - hy];
      return land.plot[i] === 0 && land.deposit[i] !== F.NONE && dx * dx + dy * dy <= reach;
    });
    if (tile === undefined) throw new Error("nothing to gather by the house");
    const at = { x: tile % land.w, y: Math.floor(tile / land.w) };
    const res = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "g-1", do: "build", kind: "gatherer", ...at, dir: 0, tick: 0, site: OUTPOST().n }],
    });
    expect([res.status, JSON.stringify((await jsonOf(res))["results"])]).toEqual([200, '[{"id":"g-1","notes":[]}]']);
  });

  it("leaves the player free to move their home, the outposts coming across untouched", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const land = String((await jsonOf(await take(l, "alice")))["land"]);
    const moved = await l.settled("alice", "POST", "/v1/game/country/homes", { site: B.n });
    expect([moved.status, (await jsonOf(moved))["site"]]).toEqual([200, B.n]);
    expect((await stateOf(l, alice)).outposts).toEqual([[OUTPOST().n, land]]);
    const claims = await l.leaf.query<{ site: number; kind: string }>(
      (sql) => sql`SELECT site, kind FROM world_claims WHERE player_id = ${alice} ORDER BY kind`,
    );
    expect(claims).toEqual([
      { site: B.n, kind: "home" },
      { site: OUTPOST().n, kind: "outpost" },
    ]);
  });

  it("asked again, in turn or at once, is answered as taken, and the Coins move once", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const first = await jsonOf(await take(l, "alice"));
    const again = await Promise.all([take(l, "alice"), take(l, "alice"), take(l, "alice")]);
    expect(again.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await Promise.all(again.map(async (r) => (await jsonOf(r))["land"]))).toEqual([
      first["land"],
      first["land"],
      first["land"],
    ]);
    expect(await balance(l, alice)).toBe(WELCOME_COINS + 60_000 - F.OUTPOST_FIRST);
    expect((await stateOf(l, alice)).outposts?.length).toBe(1);
  });

  it("asked twice at once for a free site, takes it once and answers both as taken", async () => {
    // Both takes read the site free and wait in the yard's line at once, the first held where the
    // site's land is made until the second has asked: the second is done on what the first kept.
    let asked = 0;
    const both = Promise.withResolvers<void>();
    const playing = (real: Play["Service"]): Play["Service"] => ({
      ...real,
      change: (who, played, change) =>
        Effect.andThen(
          Effect.sync(() => (asked += 1) === 2 && both.resolve()),
          real.change(who, played, change),
        ),
    });
    const sites = () =>
      Effect.map(testSites(), (s) => ({
        ...s,
        outpostLand: (site: number) =>
          Effect.andThen(
            Effect.promise(() => both.promise),
            s.outpostLand(site),
          ),
      }));
    const l = leafWith(true, ":memory:", undefined, { sites, playing });
    await homed(l, "alice", alice, A.n);
    const takes = await Promise.all([take(l, "alice"), take(l, "alice")]);
    const answers = await Promise.all(takes.map(async (r) => [r.status, (await jsonOf(r))["site"]]));
    expect(answers).toEqual([
      [200, OUTPOST().n],
      [200, OUTPOST().n],
    ]);
    expect(await balance(l, alice)).toBe(WELCOME_COINS + 60_000 - F.OUTPOST_FIRST);
    expect((await stateOf(l, alice)).outposts?.length).toBe(1);
  });

  it("is refused before its tier, without the Coins, in the capital, on a site somebody has, and with no home", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n, 6);
    expect(await code(await take(l, "alice"))).toEqual([409, "not_yet"]);
    await homed(l, "bob", bob, B.n, 7, 100);
    expect(await code(await take(l, "bob"))).toEqual([409, "not_enough_coins"]);
    await homed(l, "carol", carol, C.n);
    expect(await code(await take(l, "carol", A.n))).toEqual([409, "site_taken"]);
    expect(await code(await take(l, "carol", OUTPOST().n + 1))).toEqual([404, "no_such_site"]);
    expect(await code(await l.settled("carol", "GET", "/v1/game/country/towns/0/outposts"))).toEqual([
      409,
      "town_not_open",
    ]);
    expect((await take(l, "carol")).status).toBe(200);
    // Bob finds the site taken before his Coins are weighed; a player with no home is told to take one.
    expect(await code(await take(l, "bob"))).toEqual([409, "site_taken"]);
    const none = leafWith();
    await keep(none.leaf, alice, yardAt(7, 60_000));
    expect(await code(await take(none, "alice"))).toEqual([409, "no_home"]);
  });

  it("is refused at a price other than the one it costs now, in the rules' words, nothing taken or paid", async () => {
    const l = leafWith();
    // Tier 8: a second outpost may be taken, at its price.
    await homed(l, "alice", alice, A.n, 8, 1_000_000);
    expect((await take(l, "alice")).status).toBe(200);
    // The first outpost's price, shown before it was taken (another tab, a slow answer): the second costs three times it.
    const stale = await take(l, "alice", OUTPOST2().n, F.OUTPOST_FIRST);
    const refused = await jsonOf(stale);
    expect([stale.status, refused["code"], refused["message"]]).toEqual([
      409,
      "price_moved",
      "The price is now 150,000 Coins",
    ]);
    expect(await balance(l, alice)).toBe(WELCOME_COINS + 1_000_000 - F.OUTPOST_FIRST);
    expect((await stateOf(l, alice)).outposts?.length).toBe(1);
    expect((await take(l, "alice", OUTPOST2().n, 3 * F.OUTPOST_FIRST)).status).toBe(200);
  });

  it("asks the price the page was shown: a take without one is not read", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const bare = await l.settled("alice", "POST", "/v1/game/country/outposts", { site: OUTPOST().n });
    expect(bare.status).toBe(400);
    expect((await stateOf(l, alice)).outposts).toBeUndefined();
  });

  it("lists a town's sites as outposts, with the price and why one may not be taken", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const list = async () =>
      jsonOf(await l.settled("alice", "GET", `/v1/game/country/towns/${OUTPOST().town}/outposts`));
    expect(await list()).toEqual({
      town: OUTPOST().town,
      sites: twoSites({ free: true, yours: false }),
      price: F.OUTPOST_FIRST,
      refused: null,
    });
    await take(l, "alice");
    expect(await list()).toMatchObject({
      sites: twoSites({ free: false, yours: true }),
      price: 3 * F.OUTPOST_FIRST,
      refused: { code: "not_yet" },
    });
  });

  it("says no_home for a player with a yard and no home, as the take does", async () => {
    const l = leafWith();
    await keep(l.leaf, bob, yardAt(7, 60_000));
    const listed = await jsonOf(await l.settled("bob", "GET", `/v1/game/country/towns/${OUTPOST().town}/outposts`));
    expect(field(listed, "refused")).toMatchObject({ code: "no_home" });
    expect(await code(await take(l, "bob"))).toEqual([409, "no_home"]);
  });
});

describe("giving up an outpost", () => {
  it("lets it go while nothing stands on it but its house, for no Coins back", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    await take(l, "alice");
    const site = OUTPOST().n;
    const [x, y] = [0, 0];
    // Something stood on it: refused until it is taken up.
    const state = await l.call("alice", "GET", "/v1/game/play/works");
    expect(state.status).toBe(200);
    const sent = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "b-1", do: "build", kind: "belt", x: x + 2, y: y + 2, dir: 0, tick: 0, site }],
    });
    expect(sent.status).toBe(200);
    const built = (await jsonOf(sent))["results"];
    const stood = Array.isArray(built) && built.every((r) => !("refused" in r));
    const give = () => l.call("alice", "DELETE", `/v1/game/country/outposts/${site}`);
    if (stood) expect([(await give()).status]).toEqual([409]);
    if (stood)
      await l.call("alice", "POST", "/v1/game/play/works", {
        player: alice,
        on: await onNow(l.leaf, alice),
        commands: [{ id: "r-1", do: "remove", x: x + 2, y: y + 2, tick: 0, site }],
      });
    const before = await balance(l, alice);
    const gone = await give();
    expect([gone.status, typeof (await jsonOf(gone))["rev"]]).toEqual([200, "number"]);
    expect(await l.leaf.query((sql) => sql`SELECT 1 FROM world_claims WHERE site = ${site}`)).toEqual([]);
    expect([(await stateOf(l, alice)).outposts, await balance(l, alice)]).toEqual([undefined, before]);
    expect([(await give()).status, (await jsonOf(await give()))["code"]]).toEqual([409, "not_yours"]);
  });
});

describe("with the country shut", () => {
  it("has none of it", async () => {
    const l = leafWith(false);
    const answers = await Promise.all([
      l.call("alice", "GET", "/v1/game/country/towns/1/outposts"),
      l.call("alice", "POST", "/v1/game/country/outposts", { site: OUTPOST().n, price: F.OUTPOST_FIRST }),
      l.call("alice", "DELETE", `/v1/game/country/outposts/${OUTPOST().n}`),
    ]);
    expect(await Promise.all(answers.map(async (r) => [r.status, (await jsonOf(r))["code"]]))).toEqual([
      [404, "country_shut"],
      [404, "country_shut"],
      [404, "country_shut"],
    ]);
  });
});
