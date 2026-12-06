/**
 * Taking a home through Leaf's routes (`docs/COUNTRY.md` 8, `src/country/homes.ts`), on the test
 * country (`country-sites.ts`): a free site taken, the yard placed on its land and kept; two
 * players taking one site at once, one told it is taken; a second home refused; a site that does
 * not hold a yard refused, naming the plot; the claims of a town; shut, every route `404` and
 * nothing written; the marks a player near a site hears as it is taken, and at a start of Leaf
 * with claims kept; and a merge letting the claims of the state that goes be let go.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  CELL_UNITS,
  encodeCountryMove,
  Flag,
  minecraftId,
  type PlayerId,
  playerId,
  SERVER_HZ,
  TILE_UNITS,
} from "@sequoia-leaf/core";
import { FACTORY, LAND, landsNamed, type Yard } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { Homes } from "../src/country/homes.ts";
import { CountryRoom } from "../src/live/country.ts";
import { mergeInto } from "../src/players/merge.ts";
import { A, B, SMALL, testSites } from "./country-sites.ts";
import { fakeBackend, MINUTE, sessionOf, testLeaf } from "./support.ts";

/** Wednesday 25 November 2026, noon UTC. */
const T0 = Date.UTC(2026, 10, 25, 12);
const alice = playerId("10000000-0000-0000-0000-00000000000a");
const bob = playerId("10000000-0000-0000-0000-00000000000b");
const carol = playerId("10000000-0000-0000-0000-00000000000c");

const leaves: { dispose: () => Promise<void> }[] = [];
const folders: string[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A Leaf with the country open (or shut) on the test country, and its routes, for alice, bob and carol. */
function leafWith(countryOpen = true, databasePath = ":memory:") {
  const clock = { now: T0 };
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol")),
  });
  const leaf = testLeaf(clock, fake.fetcher, { countryOpen, databasePath }, { sites: testSites });
  const app = leaf.app();
  leaves.push(app, leaf);
  const call = (who: string, method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { Authorization: `Bearer ${who}-token`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  /** A call answered once what it waits for is worked out: asked again while it is `202`. */
  const settled = async (who: string, method: string, path: string, body?: unknown): Promise<Response> => {
    for (let k = 0; k < 200; k++) {
      // oxlint-disable-next-line no-await-in-loop -- asked again only once answered
      const res = await call(who, method, path, body);
      if (res.status !== 202) return res;
      // oxlint-disable-next-line no-await-in-loop -- the thread works meanwhile
      await Bun.sleep(5);
    }
    throw new Error(`${method} ${path} was never more than coming`);
  };
  return { clock, leaf, app, call, settled };
}

/** An answer's JSON, as a record. */
const jsonOf = async (res: Response): Promise<Record<string, unknown>> => {
  const v: unknown = await res.json();
  return typeof v === "object" && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {};
};

/** Keeps a yard as a player's, written now. */
const keep = (leaf: ReturnType<typeof testLeaf>, player: PlayerId, yard: Yard) =>
  leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${player}, 'works', 1, ${FACTORY.encode(yard)}, ${T0})
    `,
  );
const stateOf = async (leaf: ReturnType<typeof testLeaf>, player: PlayerId) =>
  (await leaf.query<{ state: string }>((sql) => sql`SELECT state FROM play_state WHERE player_id = ${player}`))[0]
    ?.state;
const counts = (leaf: ReturnType<typeof testLeaf>) =>
  leaf.query(
    (sql) => sql`SELECT (SELECT count(*) FROM world_claims) AS claims, (SELECT count(*) FROM works_lands) AS lands`,
  );

/** The gate goes, a town over: a ring-2 plot of the guild land, owned, so the yard has reached the second ring. */
function reachingRing2(): { yard: Yard; plot: { id: string; name: string } } {
  const y = staged("gate");
  const plot = LAND.plots.find((p) => p.ring === 2);
  if (!plot) throw new Error("the guild land has no second ring");
  y.plots.push(plot.plot);
  return { yard: y, plot };
}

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
      sites: expect.arrayContaining([{ site: A.n, kind: "home", free: true, holds: true }]),
    });
    const taken = await settled("alice", "POST", "/v1/game/country/homes", { site: A.n });
    expect(taken.status).toBe(200);
    const body = await jsonOf(taken);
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

  it("gives a player with no yard yet a new one on the site", async () => {
    const { leaf, settled } = leafWith();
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

  it("refuses a second home, and a site that does not hold the yard, naming the plot; keeping nothing", async () => {
    const { leaf, settled } = leafWith();
    await keep(leaf, alice, staged("mid"));
    expect((await settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const again = await settled("alice", "POST", "/v1/game/country/homes", { site: B.n });
    expect([again.status, await again.json()]).toEqual([409, expect.objectContaining({ code: "has_home" })]);
    const { yard, plot } = reachingRing2();
    await keep(leaf, bob, yard);
    const choices = await settled("bob", "GET", "/v1/game/country/towns/0/homes");
    expect(await choices.json()).toMatchObject({
      sites: expect.arrayContaining([{ site: SMALL.n, kind: "home", free: true, holds: false }]),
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

/** Somebody in the country's room standing at a tile, and what they are sent. */
function listener(room: CountryRoom["Service"], at: { x: number; y: number }, n: number) {
  const said: Record<string, unknown>[] = [];
  const outbox = {
    send: (frame: string | Uint8Array) => {
      if (typeof frame === "string") said.push(JSON.parse(frame));
      return true;
    },
    connection: () => ({ writeIf: () => Effect.void }),
    close: () => undefined,
  };
  const who = { player: `00000000-0000-4000-8000-0000000000${n}0`, name: `Near${n}`, rank: null, guest: false };
  const d = room.join(who, outbox, 0, SERVER_HZ, 3);
  const going = {
    x: at.x * TILE_UNITS,
    y: at.y * TILE_UNITS,
    vx: 0,
    vy: 0,
    facing: 0,
    pose: 0,
    flags: Flag.Moving,
    jump: 0,
    mode: "foot" as const,
  };
  const move = room.read(encodeCountryMove(1, going));
  if (!move) throw new Error("the move did not read");
  room.move(d.member.id, move.seq, move.motion, 0);
  return said;
}
const marksIn = (said: Record<string, unknown>[]) => said.filter((m) => m["t"] === "marks");
/** Waits until a condition holds, a millisecond at a time: the room's marks are put on a fiber of their own. */
async function until(ok: () => boolean, tries = 2000): Promise<void> {
  if (ok() || tries === 0) return;
  await Bun.sleep(1);
  await until(ok, tries - 1);
}

describe("a claim's mark", () => {
  it("is heard by a player near the site as it is taken, and at a start of Leaf with the claim kept", async () => {
    const folder = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "homes-"));
    folders.push(folder);
    const path = join(folder, "leaf.db");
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
    await until(() => marksIn(near).length > 0);
    const body = { site: A.n, kind: "home", owner: alice, name: "Alice", land: expect.any(String) };
    expect(marksIn(near)).toEqual([
      { t: "marks", put: [expect.objectContaining({ key: `site:${A.n}`, body })], gone: [] },
    ]);
    expect(marksIn(far)).toEqual([]);
    await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
    // Leaf starts again on the same database: the claim is a mark before anybody comes near.
    const second = leafWith(true, path);
    const again = await second.leaf.run(CountryRoom.use((r) => Effect.succeed(r)));
    const later = listener(again, A.gate ?? A.cut, 3);
    await until(() => marksIn(later).length > 0);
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
});
