/**
 * Moving a home through Leaf's routes (`docs/COUNTRY.md` 8, `src/country/homes.ts`), and where the
 * yard on a land stands: a move kept, the old site free for another player at once and the old
 * land record kept; each refusal (land of the site's own held, a move within a day, and what a
 * first take refuses); a move raced by somebody taking the new site; the old site's mark gone and
 * the new one heard; and the by-land answer for a home, after a move, and for a land on no claim.
 */
import { describe, expect, it } from "bun:test";

import type { PlayerId } from "@sequoia-leaf/core";
import { decode, FACTORY, LAND, type Land, landFromRecord, landsNamed } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { Homes, MOVE_EVERY } from "../src/country/homes.ts";
import { CountryRoom } from "../src/live/country.ts";
import {
  alice,
  bob,
  carol,
  countryLeaves,
  jsonOf,
  keep,
  listener,
  marksIn,
  reachingRing2,
  stateOf,
  T0,
} from "./country-leaf.ts";
import { A, B, C, SMALL } from "./country-sites.ts";
import { until } from "./waits.ts";

const { leafWith } = countryLeaves();
const HOMES = "/v1/game/country/homes";
type Leaf = ReturnType<typeof leafWith>;

/** Whose each site is, by site. */
const owners = async ({ leaf }: Leaf) =>
  Object.fromEntries(
    (await leaf.query<{ site: number; player_id: string }>((sql) => sql`SELECT site, player_id FROM world_claims`)).map(
      (row) => [row.site, row.player_id],
    ),
  );
/** The land record the player's yard stands on. */
const landOf = async ({ leaf }: Leaf, player: PlayerId) => landsNamed((await stateOf(leaf, player)) ?? "")[0];
/** Takes a site for a player, or moves their home to it; the answer's status and JSON. */
const take = async (l: Leaf, who: string, site: number) => {
  const res = await l.settled(who, "POST", HOMES, { site });
  return [res.status, await jsonOf(res)] as const;
};

describe("moving a home", () => {
  it("keeps the yard on the new site, frees the old one for another player at once, and keeps the old land record", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("mid"));
    await keep(l.leaf, bob, staged("mid"));
    const [took, taken] = await take(l, "alice", A.n);
    expect(took).toBe(200);
    const first = await landOf(l, alice);
    const [status, moved] = await take(l, "alice", B.n);
    // A move is one write of the play service's, the yard brought to now and moved together.
    expect([status, moved]).toEqual([200, expect.objectContaining({ site: B.n, rev: Number(taken["rev"]) + 1 })]);
    expect(await landOf(l, alice)).toBe(String(moved["land"]));
    expect((await take(l, "bob", A.n))[0]).toBe(200);
    expect(await owners(l)).toEqual({ [A.n]: bob, [B.n]: alice });
    // The record of the land she left is kept, as every record is: Bob's yard stands on the same land now.
    expect(await landOf(l, bob)).toBe(first);
    const records = await l.leaf.query((sql) => sql`SELECT id FROM works_lands WHERE id = ${first ?? ""}`);
    expect(records).toHaveLength(1);
  });

  it("is refused within a day of the last move, saying from when, and allowed after", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("mid"));
    await take(l, "alice", A.n);
    // The first take is no move: she may move at once.
    expect((await take(l, "alice", B.n))[0]).toBe(200);
    const from = new Date(T0 + MOVE_EVERY).toISOString();
    expect(await take(l, "alice", C.n)).toEqual([
      409,
      { code: "moved_lately", message: `You moved less than a day ago. You may move again from ${from}` },
    ]);
    const choices = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/homes"));
    expect(choices).toMatchObject({
      home: B.n,
      sites: expect.arrayContaining([expect.objectContaining({ site: B.n, yours: true, free: false })]),
      move: { allowed: false, code: "moved_lately", from },
    });
    l.clock.now = T0 + MOVE_EVERY;
    expect((await take(l, "alice", C.n))[0]).toBe(200);
  });

  it("is refused for a yard that holds land of its site's own, naming it", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("mid"));
    await take(l, "alice", A.n);
    // She buys a plot of the site's own: hers is a home that stays.
    const id = (await landOf(l, alice)) ?? "";
    const [record] = await l.leaf.query<{ body: string }>((sql) => sql`SELECT body FROM works_lands WHERE id = ${id}`);
    const land: Land | null = landFromRecord(record?.body ?? "", id);
    if (!land) throw new Error("her land does not read");
    const y = decode((await stateOf(l.leaf, alice)) ?? "", land);
    const own = land.plots.find((p) => !LAND.plots.some((q) => q.id === p.id));
    if (!y || !own) throw new Error("no plot of the site's own");
    y.plots.push(own.plot);
    const text = FACTORY.encode(y);
    await l.leaf.query((sql) => sql`UPDATE play_state SET state = ${text}, rev = rev + 1 WHERE player_id = ${alice}`);
    const message = `Your yard holds ${own.name}, which is its site's own land, so it stays where it is`;
    expect(await take(l, "alice", B.n)).toEqual([409, { code: "bought_land", message }]);
    const choices = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/homes"));
    expect(choices).toMatchObject({ home: A.n, move: { allowed: false, code: "bought_land", message, from: null } });
    expect(await owners(l)).toEqual({ [A.n]: alice });
  });

  it("is refused as a first take is: a site somebody holds, the player's own, one that does not hold the yard", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("mid"));
    await keep(l.leaf, bob, staged("mid"));
    const { yard, plot } = reachingRing2();
    await keep(l.leaf, carol, yard);
    await take(l, "alice", A.n);
    await take(l, "bob", B.n);
    expect((await take(l, "carol", C.n))[0]).toBe(200);
    expect(await take(l, "alice", B.n)).toEqual([409, { code: "site_taken", message: "Somebody has taken that site" }]);
    expect(await take(l, "alice", A.n)).toEqual([
      409,
      { code: "site_taken", message: "That site is your home already" },
    ]);
    expect(await take(l, "carol", SMALL.n)).toEqual([
      409,
      { code: "does_not_hold", message: `${plot.name} does not fit on that site` },
    ]);
    expect(await owners(l)).toEqual({ [A.n]: alice, [B.n]: bob, [C.n]: carol });
  });

  it("raced by somebody taking the new site: one has it, the other is told, and the mover stays where they were", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("mid"));
    await keep(l.leaf, bob, staged("mid"));
    await take(l, "alice", A.n);
    const before = await landOf(l, alice);
    await l.settled("bob", "GET", "/v1/game/country/towns/0/homes");
    const [moved, taken] = await Promise.all([take(l, "alice", C.n), take(l, "bob", C.n)]);
    expect([moved[0], taken[0]].toSorted((x, y) => x - y)).toEqual([200, 409]);
    const lost = moved[0] === 409 ? moved : taken;
    expect(lost[1]).toMatchObject({ code: "site_taken" });
    if (moved[0] === 409) {
      expect(await owners(l)).toEqual({ [A.n]: alice, [C.n]: bob });
      expect(await landOf(l, alice)).toBe(before);
    } else expect(await owners(l)).toEqual({ [C.n]: alice });
  });

  it("drops the old site's mark and puts the new one, as players in the room hear them", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("mid"));
    await take(l, "alice", A.n);
    await l.leaf.run(Homes.use((h) => h.mark));
    const room = await l.leaf.run(CountryRoom.use((r) => Effect.succeed(r)));
    const nearA = listener(room, A.gate ?? A.cut, 6);
    const nearB = listener(room, B.gate ?? B.cut, 7);
    nearA.length = 0;
    nearB.length = 0;
    expect((await take(l, "alice", B.n))[0]).toBe(200);
    await until(() => marksIn(nearA).length > 0 && marksIn(nearB).length > 0, "the marks near A and B");
    expect(marksIn(nearA)).toEqual([{ t: "marks", put: [], gone: [`site:${A.n}`] }]);
    expect(marksIn(nearB)).toEqual([
      {
        t: "marks",
        put: [expect.objectContaining({ key: `site:${B.n}`, body: expect.objectContaining({ owner: alice }) })],
        gone: [],
      },
    ]);
  });
});

describe("where the yard on a land stands", () => {
  it("is told to anybody for a home's land, follows a move, and is 404 for a land on no claim", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("mid"));
    expect((await l.call("alice", "GET", "/v1/game/me")).status).toBe(200);
    await take(l, "alice", A.n);
    const first = (await landOf(l, alice)) ?? "";
    const res = await l.app.request(`/v1/game/country/lands/${first}`);
    expect([res.status, res.headers.get("cache-control"), await res.json()]).toEqual([
      200,
      "public, max-age=5",
      { site: A.n, kind: "home", town: 0, x: A.x, y: A.y, w: A.w, h: A.h, gate: [A.gate?.x, A.gate?.y], name: "Alice" },
    ]);
    await take(l, "alice", B.n);
    const second = (await landOf(l, alice)) ?? "";
    const left = await l.app.request(`/v1/game/country/lands/${first}`);
    expect([left.status, (await jsonOf(left))["code"]]).toEqual([404, "no_such_claim"]);
    expect(await jsonOf(await l.app.request(`/v1/game/country/lands/${second}`))).toMatchObject({
      site: B.n,
      name: "Alice",
    });
    const none = await l.app.request(`/v1/game/country/lands/${"0".repeat(64)}`);
    expect([none.status, (await jsonOf(none))["code"]]).toEqual([404, "no_such_claim"]);
  });

  it("is no route while the country is shut", async () => {
    const l = leafWith(false);
    const res = await l.app.request(`/v1/game/country/lands/${"0".repeat(64)}`);
    expect([res.status, (await jsonOf(res))["code"]]).toEqual([404, "country_shut"]);
  });
});
