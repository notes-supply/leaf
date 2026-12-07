/**
 * Taking a home through Leaf's routes (`docs/COUNTRY.md` 8, `src/country/homes.ts`), on the test
 * country (`country-sites.ts`): a free site taken, the yard placed on its land and kept; two
 * players taking one site at once, one told it is taken; a site that does not hold a yard refused,
 * naming the plot; the claims of a town; shut, every route `404` and nothing written; the marks a
 * player near a site hears as it is taken, and at a start of Leaf with claims kept; and a merge
 * letting the claims of the state that goes be let go.
 */
import { describe, expect, it } from "bun:test";
import { join } from "node:path";

import { CELL_UNITS, minecraftId, TILE_UNITS } from "@sequoia-leaf/core";
import { FACTORY, landsNamed } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect, Fiber, Option } from "effect";

import { Homes } from "../src/country/homes.ts";
import { CountryRoom } from "../src/live/country.ts";
import { mergeInto } from "../src/players/merge.ts";
import {
  alice,
  bob,
  carol,
  countryLeaves,
  counts,
  heardPut,
  jsonOf,
  keep,
  lastWord,
  listener,
  marksIn,
  reachingRing2,
  stateOf,
  T0,
} from "./country-leaf.ts";
import { A, B, SMALL } from "./country-sites.ts";
import { MINUTE } from "./support.ts";
import { until } from "./waits.ts";

const { leafWith, folder, stopAll } = countryLeaves();

describe("taking a home", () => {
  it("places the yard on a free site's land, kept with its claim and record, and lists it for the town", async () => {
    const { leaf, app, call, settled } = leafWith();
    await keep(leaf, alice, staged("gate"));
    // Her page has opened the game, so Leaf knows her name.
    expect((await call("alice", "GET", "/v1/game/me")).status).toBe(200);
    const choices = await settled("alice", "GET", "/v1/game/country/towns/0/homes");
    expect(choices.status).toBe(200);
    expect(await choices.json()).toMatchObject({
      town: 0,
      home: null,
      yard: true,
      sites: expect.arrayContaining([{ site: A.n, kind: "home", free: true, holds: true, yours: false }]),
      move: null,
    });
    const taken = await settled("alice", "POST", "/v1/game/country/homes", { site: A.n });
    expect(taken.status).toBe(200);
    const body = await jsonOf(taken);
    // Its rev: kept, then taken, the yard brought to now and kept by the play service in one write (`throughNow`).
    expect(body).toMatchObject({ site: A.n, town: 0, rev: 2 });
    const land = String(body["land"]);
    // The yard stands on the land the record names, which anybody may fetch.
    expect(landsNamed((await stateOf(leaf, alice)) ?? "")).toEqual([land]);
    expect((await app.request(`/land/${land}`)).status).toBe(200);
    expect(await counts(leaf)).toEqual([{ claims: 1, lands: 1 }]);
    // Her choices now say her home, and the town's claims list it to anybody.
    expect(await (await call("alice", "GET", "/v1/game/country/towns/0/homes")).json()).toMatchObject({ home: A.n });
    const claims = await app.request("/v1/game/country/towns/0/claims");
    expect([claims.status, claims.headers.get("cache-control"), await claims.json()]).toEqual([
      200,
      "public, max-age=5",
      { town: 0, claims: [{ site: A.n, kind: "home", name: "Alice" }] },
    ]);
  });

  it("tells a player with no yard yet that they have none, and gives them a new one on the site", async () => {
    const { leaf, settled } = leafWith();
    const choices = await settled("bob", "GET", "/v1/game/country/towns/0/homes");
    expect(await choices.json()).toMatchObject({ home: null, yard: false });
    expect(await stateOf(leaf, bob)).toBeUndefined();
    expect((await settled("bob", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
    const yard = FACTORY.decode((await stateOf(leaf, bob)) ?? "", new Map());
    expect(yard).toBeNull();
    expect(landsNamed((await stateOf(leaf, bob)) ?? "")).toHaveLength(1);
  });

  it("lets one of two players taking one site at once have it, and tells the other it is taken", async () => {
    const { leaf, settled } = leafWith();
    await keep(leaf, alice, staged("mid"));
    await keep(leaf, bob, staged("mid"));
    await settled("alice", "GET", "/v1/game/country/towns/0/homes");
    const [a, b] = await Promise.all([
      settled("alice", "POST", "/v1/game/country/homes", { site: A.n }),
      settled("bob", "POST", "/v1/game/country/homes", { site: A.n }),
    ]);
    const answers = [a.status, b.status].toSorted((x, y) => x - y);
    expect(answers).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(await loser.json()).toMatchObject({ code: "site_taken" });
    expect(await counts(leaf)).toEqual([{ claims: 1, lands: 1 }]);
  });

  it("refuses a site that does not hold the yard, naming the plot, and a site there is not; keeping nothing", async () => {
    const { leaf, settled } = leafWith();
    await keep(leaf, alice, staged("mid"));
    expect((await settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const { yard, plot } = reachingRing2();
    await keep(leaf, bob, yard);
    const choices = await settled("bob", "GET", "/v1/game/country/towns/0/homes");
    expect(await choices.json()).toMatchObject({
      sites: expect.arrayContaining([{ site: SMALL.n, kind: "home", free: true, holds: false, yours: false }]),
    });
    const small = await settled("bob", "POST", "/v1/game/country/homes", { site: SMALL.n });
    expect([small.status, await small.json()]).toEqual([
      409,
      { code: "does_not_hold", message: `${plot.name} does not fit on that site` },
    ]);
    const none = await settled("bob", "POST", "/v1/game/country/homes", { site: 12_345 });
    expect([none.status, (await jsonOf(none))["code"]]).toEqual([404, "no_such_site"]);
    expect(await counts(leaf)).toEqual([{ claims: 1, lands: 1 }]);
  });

  it("is no route while the country is shut: every one is 404, and nothing is written", async () => {
    const { leaf, app, call } = leafWith(false);
    await keep(leaf, alice, staged("mid"));
    const answers = await Promise.all([
      call("alice", "GET", "/v1/game/country/towns/0/homes"),
      call("alice", "POST", "/v1/game/country/homes", { site: A.n }),
      app.request("/v1/game/country/towns/0/claims"),
    ]);
    const said = await Promise.all(answers.map(async (res) => [res.status, (await jsonOf(res))["code"]]));
    expect(said).toEqual([
      [404, "country_shut"],
      [404, "country_shut"],
      [404, "country_shut"],
    ]);
    expect(await counts(leaf)).toEqual([{ claims: 0, lands: 0 }]);
    expect(landsNamed((await stateOf(leaf, alice)) ?? "")).toEqual([]);
  });
});

describe("a claim's mark", () => {
  it("is heard by a player near the site as it is taken, and at a start of Leaf with the claim kept", async () => {
    const path = join(folder(), "leaf.db");
    const first = leafWith(true, path);
    await first.leaf.query(
      (sql) =>
        sql`INSERT INTO player_names (player_id, username, updated_at, asked_at) VALUES (${alice}, 'Alice', ${T0}, ${T0})`,
    );
    const room = await first.leaf.run(CountryRoom.use((r) => Effect.succeed(r)));
    const near = listener(room, A.gate ?? A.cut, 1);
    const far = listener(room, { x: A.x + 10 * (CELL_UNITS / TILE_UNITS), y: A.y }, 2);
    near.length = 0;
    far.length = 0;
    expect((await first.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    await until(() => marksIn(near).length > 0, "the marks near A");
    const body = { site: A.n, kind: "home", owner: alice, name: "Alice", land: expect.any(String) };
    expect(marksIn(near)).toEqual([
      { t: "marks", put: [expect.objectContaining({ key: `site:${A.n}`, body })], gone: [] },
    ]);
    expect(marksIn(far)).toEqual([]);
    await stopAll();
    // Leaf starts again on the same database: the claim is a mark before anybody comes near.
    const second = leafWith(true, path);
    const again = await second.leaf.run(CountryRoom.use((r) => Effect.succeed(r)));
    const later = listener(again, A.gate ?? A.cut, 3);
    await until(() => marksIn(later).length > 0, "the marks for one who came later");
    expect(marksIn(later)).toEqual([
      { t: "marks", put: [expect.objectContaining({ key: `site:${A.n}`, body })], gone: [] },
    ]);
  });

  it("goes with a claim a merge lets go, and moves with the yard that stays", async () => {
    const { leaf, settled } = leafWith();
    await keep(leaf, alice, staged("mid"));
    await keep(leaf, carol, staged("mid"));
    expect((await settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    expect((await settled("carol", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
    // The marks as the takes left them, before anybody comes near.
    await leaf.run(Homes.use((h) => h.mark));
    const room = await leaf.run(CountryRoom.use((r) => Effect.succeed(r)));
    const near = listener(room, A.gate ?? A.cut, 4);
    const nearB = listener(room, B.gate ?? B.cut, 5);
    near.length = 0;
    nearB.length = 0;
    // Alice's yard was played last, so hers stays and Carol's goes, with its claim; then each minute's marks.
    // Alice's yard the newer: each was written as its home was taken, the play service bringing it to now first.
    await leaf.query((sql) => sql`UPDATE play_state SET updated_at = ${T0} WHERE player_id = ${carol}`);
    await leaf.query((sql) => sql`UPDATE play_state SET updated_at = ${T0 + MINUTE} WHERE player_id = ${alice}`);
    await leaf.run(mergeInto(alice, carol, minecraftId("00000000-0000-4000-8000-0000000000cc"), T0 + 2 * MINUTE));
    const kept = await leaf.query<{ site: number; player_id: string }>(
      (sql) => sql`SELECT site, player_id FROM world_claims`,
    );
    expect(kept).toEqual([{ site: A.n, player_id: carol }]);
    await leaf.run(Homes.use((h) => h.mark));
    expect(marksIn(near).at(-1)).toMatchObject({ put: [{ key: `site:${A.n}`, body: { owner: carol } }] });
    expect(marksIn(nearB).at(-1)).toEqual({ t: "marks", put: [], gone: [`site:${B.n}`] });
  });

  it("ends as the claims last kept, however the refreshes before a merge finish", async () => {
    // The first name asked of Mojang (alice's, as her home is taken) is answered at once; every later one
    // only when the test says, so the refresh after carol's take holds both homes' claims, unput.
    const gate = Promise.withResolvers<void>();
    const held = Promise.withResolvers<void>();
    let asked = 0;
    const mojang = {
      profile: () =>
        Effect.as(
          Effect.suspend(() => {
            asked += 1;
            if (asked === 1) return Effect.void;
            held.resolve();
            return Effect.promise(() => gate.promise);
          }),
          Option.some({ name: "Someone", skin: undefined }),
        ),
      texture: () => Effect.never,
    };
    const { leaf, settled } = leafWith(true, ":memory:", mojang);
    await keep(leaf, alice, staged("mid"));
    await keep(leaf, carol, staged("mid"));
    const room = await leaf.run(CountryRoom.use((r) => Effect.succeed(r)));
    const nearA = listener(room, A.gate ?? A.cut, 8);
    const nearB = listener(room, B.gate ?? B.cut, 9);
    // Two homes taken: each refresh of the marks after them waits for Mojang to name their owners.
    expect((await settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    expect((await settled("carol", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
    // The refresh after carol's take has read both claims and waits on Mojang for her name.
    await held.promise;
    await leaf.query(
      (sql) => sql`
        INSERT OR IGNORE INTO standings (player_id, game, score, also, guest, updated_at)
        VALUES (${alice}, 'works', 1, '{}', 0, ${T0}), (${carol}, 'works', 1, '{}', 0, ${T0})
      `,
    );
    // Meanwhile alice merges into carol: alice's yard stays, with its claim; carol's goes, with hers.
    // Alice's yard the newer: each was written as its home was taken, the play service bringing it to now first.
    await leaf.query((sql) => sql`UPDATE play_state SET updated_at = ${T0} WHERE player_id = ${carol}`);
    await leaf.query((sql) => sql`UPDATE play_state SET updated_at = ${T0 + MINUTE} WHERE player_id = ${alice}`);
    await leaf.run(mergeInto(alice, carol, minecraftId("00000000-0000-4000-8000-0000000000cc"), T0 + 2 * MINUTE));
    await leaf.query(
      (sql) =>
        sql`INSERT OR REPLACE INTO player_names (player_id, username, updated_at, asked_at) VALUES (${carol}, 'Carol', ${T0}, ${T0})`,
    );
    // The latest refresh waits behind the one held on Mojang (one at a time), and only then is Mojang let
    // answer: the held one puts its older claims first, and the latest, once joined, has put its own after.
    await leaf.run(
      Homes.use((h) =>
        Effect.gen(function* () {
          const latest = yield* Effect.forkChild(h.mark, { startImmediately: true });
          gate.resolve();
          return yield* Fiber.join(latest);
        }),
      ),
    );
    // The held refresh has put its claims too (carol's B, before the merge), whichever finished first.
    await until(() => heardPut(nearB, `site:${B.n}`), "the held refresh's claims in the room");
    // Each site's last word in the room: A is carol's, and B is gone.
    expect([lastWord(nearA, `site:${A.n}`), lastWord(nearB, `site:${B.n}`)]).toEqual([carol, "gone"]);
  });
});
