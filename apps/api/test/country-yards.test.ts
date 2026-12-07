import { afterEach, describe, expect, it } from "bun:test";
/**
 * Which yard of which player stands on a site (`src/country/standing.ts`, `docs/COUNTRY.md` 8 and
 * 11), through the routes: a player with a home and two outposts, each site's still that site's own
 * yard, the same asked several at once; a command at an outpost changing that outpost's still and
 * tag and, in the same tick, neither the home's nor the other outpost's, and at a later tick every
 * yard's (each stands still later); a tag moving as its owner comes back to a yard stood still and
 * not for ticks alone; a tag held from before a deploy a miss, never an error; a watch of an outpost's room hearing that
 * outpost's commands (an Undo of one too) and not the home's, and of the home's room the other way round; a claim whose
 * yard is not in its owner's state answered 404 with words a page shows; and where each of the
 * player's yards stands.
 */
import { createHash } from "node:crypto";

import { COUNTRY_ROOM, visitRoom, yardRoom } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";

import { STILL_FRESH_MS } from "../src/country/stills.ts";
import { LandRecords } from "../src/play/lands.ts";
import { alice, countryLeaves, jsonOf, keep, onNow, stateOf } from "./country-leaf.ts";
import { freeTiles } from "./country-now.ts";
import { A, OUTPOST, OUTPOST2 } from "./country-sites.ts";
import { LiveClient } from "./live-client.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;

/** Alice with a home on A and outposts on the test country's two outpost sites (tier 8: two may be taken). */
async function threeYards(l: Leaf): Promise<{ home: number; one: number; two: number }> {
  const y = F.create({ seed: 7, tier: 8 });
  y.till = 400_000 * F.MILLI;
  await keep(l.leaf, alice, y);
  expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
  for (const [n, site] of [OUTPOST().n, OUTPOST2().n].entries()) {
    const price = F.outpostPrice(n);
    // oxlint-disable-next-line no-await-in-loop -- one take after another
    expect((await l.settled("alice", "POST", "/v1/game/country/outposts", { site, price })).status).toBe(200);
  }
  return { home: A.n, one: OUTPOST().n, two: OUTPOST2().n };
}

/** A state's text read on the land records it names, as Leaf keeps them. */
async function decoded(l: Leaf, text: string): Promise<F.Yard | null> {
  const named = await l.leaf.run(LandRecords.use((lands) => lands.named(F.landsNamed(text))));
  const lands = new Map<string, F.Land>();
  for (const [id, body] of "records" in named ? named.records : []) {
    const land = F.landFromRecord(body, id);
    if (land) lands.set(id, land);
  }
  return F.decode(text, lands);
}

/** A still's state (`{ yard, clock }`) read: the player's home, with their outposts. */
async function homeIn(l: Leaf, state: unknown): Promise<F.Yard | null> {
  const text = typeof state === "object" && state !== null ? Reflect.get(state, "yard") : null;
  return typeof text === "string" ? await decoded(l, text) : null;
}

/** The yard on `site` in a still's state (the home's for a home). */
async function yardIn(l: Leaf, state: unknown, site: number, home: boolean): Promise<F.Yard | null> {
  const read = await homeIn(l, state);
  return read === null ? null : F.yardAt(read, home ? null : site);
}

/** The first part of a still's tag: 8 hex of the hash of its yard in its owner's hand. */
const handPart = (home: F.Yard | null, site: number | null): string =>
  home === null
    ? ""
    : createHash("sha256")
        .update(F.yardHandOf(home, site) ?? "")
        .digest("hex")
        .slice(0, 8);

const still = (l: Leaf, site: number, held?: string) =>
  l.app.request(`/v1/game/country/stills/${site}`, held === undefined ? {} : { headers: { "If-None-Match": held } });

const built = { n: 0 };
/** Alice's page builds a belt in one of her yards (`site`: an outpost's, or none for the home) on a free tile of it: the tile, and the command's id. */
async function beltIn(l: Leaf, site: number | null): Promise<{ tile: number; id: string }> {
  const kept = await decoded(l, (await stateOf(l.leaf, alice)) ?? "");
  const yard = kept === null ? null : F.yardAt(kept, site);
  const tile = yard === null ? undefined : freeTiles(yard)[0];
  if (yard === null || tile === undefined) throw new Error("no free tile");
  built.n += 1;
  const id = `belt-${built.n}`;
  const res = await l.call("alice", "POST", "/v1/game/play/works", {
    player: alice,
    on: await onNow(l.leaf, alice),
    commands: [
      {
        id,
        do: "build",
        kind: "belt",
        x: tile % yard.land.w,
        y: Math.floor(tile / yard.land.w),
        dir: 0,
        tick: 0,
        ...(site === null ? {} : { site }),
      },
    ],
  });
  expect(JSON.stringify((await jsonOf(res))["results"])).not.toContain("refused");
  return { tile, id };
}

describe("each of a player's yards on its site", () => {
  it("is that site's still, its own yard with its own tag, and the same asked several at once", async () => {
    const l = leafWith();
    const { home, one, two } = await threeYards(l);
    const stills = [];
    for (const [site, kind] of [
      [home, "home"],
      [one, "outpost"],
      [two, "outpost"],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one site after another
      const res = await still(l, site);
      expect(res.status).toBe(200);
      // oxlint-disable-next-line no-await-in-loop -- its body
      const body = await jsonOf(res);
      // oxlint-disable-next-line no-await-in-loop -- the yard it names
      const yard = await yardIn(l, body["state"], site, kind === "home");
      // Its kind, its yard's own land, and a tag that is that yard in its owner's hand.
      expect([body["kind"], yard?.land.id === body["land"]]).toEqual([kind, true]);
      // oxlint-disable-next-line no-await-in-loop -- the state it is of
      const hand = handPart(await homeIn(l, body["state"]), kind === "home" ? null : site);
      expect([yard === null, String(body["tag"]).slice(0, 8)]).toEqual([false, hand]);
      stills.push(body);
    }
    expect(new Set(stills.map((s) => s["tag"])).size).toBe(3);
    const many = await jsonOf(await l.app.request(`/v1/game/country/stills?sites=${home},${one},${two}`));
    expect(many["stills"]).toEqual(
      stills.map((s) => expect.objectContaining({ site: s["site"], kind: s["kind"], tag: s["tag"] })),
    );
  }, 120_000);

  it("changes with a command at it, and the player's other yards' tags do not in that tick; a command at a later tick moves them all", async () => {
    const l = leafWith();
    const { home, one, two } = await threeYards(l);
    const tagsNow = async (held?: Map<number, string>) => {
      const out = new Map<number, { status: number; tag: string }>();
      for (const site of [home, one, two]) {
        // oxlint-disable-next-line no-await-in-loop -- one site after another
        const res = await still(l, site, held?.get(site));
        out.set(site, { status: res.status, tag: res.headers.get("etag") ?? "" });
      }
      return out;
    };
    // Her owner at home in this tick; the stills asked in it.
    await beltIn(l, null);
    const before = new Map([...(await tagsNow())].map(([site, t]) => [site, t.tag]));
    // In the same tick, a belt at the first outpost; asked again once the stills kept have had their seconds.
    const { tile } = await beltIn(l, one);
    l.clock.now += STILL_FRESH_MS + 1;
    const after = await tagsNow(before);
    expect([after.get(home)?.status, after.get(one)?.status, after.get(two)?.status]).toEqual([304, 200, 304]);
    expect(after.get(one)?.tag).not.toBe(before.get(one));
    const yard = await yardIn(l, (await jsonOf(await still(l, one)))["state"], one, false);
    expect(yard?.kind[tile]).toBe(F.BELT);
    // A command at a later tick: every yard of hers now stands still later, so each still is taken anew.
    const held = new Map([...after].map(([site, t]) => [site, t.tag === "" ? (before.get(site) ?? "") : t.tag]));
    await beltIn(l, two);
    l.clock.now += STILL_FRESH_MS + 1;
    const later = await tagsNow(held);
    expect([...later.values()].map((t) => t.status)).toEqual([200, 200, 200]);
  }, 120_000);

  it("is 404, with words a page shows, for a claim whose yard is not in its owner's state", async () => {
    const l = leafWith();
    const { one } = await threeYards(l);
    // Alice's state written without her outposts, as a tool might, her claims left as they were.
    const bare = F.create({ seed: 7, tier: 7 });
    await l.leaf.query(
      (sql) => sql`UPDATE play_state SET state = ${F.encode(bare)}, rev = rev + 1 WHERE player_id = ${alice}`,
    );
    const res = await still(l, one);
    expect([res.status, await jsonOf(res)]).toEqual([
      404,
      expect.objectContaining({ code: "no_such_yard", message: "The yard on that site cannot be found" }),
    ]);
    const many = await jsonOf(await l.app.request(`/v1/game/country/stills?sites=${one}`));
    expect(many["stills"]).toEqual([{ site: one, none: true }]);
  }, 120_000);

  it("stands where its land says, each of the player's yards named, and no yard on a land none stands on", async () => {
    const l = leafWith();
    const { home, one, two } = await threeYards(l);
    for (const [site, kind] of [
      [home, "home"],
      [one, "outpost"],
      [two, "outpost"],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one site after another
      const land = String((await jsonOf(await still(l, site)))["land"]);
      // oxlint-disable-next-line no-await-in-loop -- where it stands
      const where = await jsonOf(await l.app.request(`/v1/game/country/lands/${land}`));
      expect(where).toMatchObject({ site, kind });
    }
    const none = await l.app.request(`/v1/game/country/lands/${"0".repeat(64)}`);
    expect([none.status, (await jsonOf(none))["message"]]).toEqual([404, "No yard stands on that land"]);
  }, 120_000);
});

const served: { close: () => Promise<void> }[] = [];
const clients: LiveClient[] = [];
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await Promise.all(served.splice(0).map((s) => s.close()));
});

/** Bob (or `who`) in the country, watching a room of Leaf served on a port of its own. */
async function watcher(origin: string, room: string, who = "bob"): Promise<LiveClient> {
  const c = await LiveClient.open(origin, { cookie: `${who}-token`, origin: "https://leaf.seqwawa.com" }, COUNTRY_ROOM);
  clients.push(c);
  await c.welcome();
  c.send({ t: "watch", room });
  expect(await c.heard("watching")).toEqual({ t: "watching", room });
  return c;
}

/** Leaf served on a port of its own, let go after the test. */
async function serving(l: Leaf): Promise<string> {
  const server = await l.leaf.serve();
  served.push(server);
  return server.origin;
}

describe("a watch of one of a player's yards", () => {
  it("hears the commands done to that yard and not those done to the player's others", async () => {
    const l = leafWith();
    const { one } = await threeYards(l);
    const origin = await serving(l);
    const watching = (room: string) => watcher(origin, room);
    const outpost = await watching(yardRoom("works", alice, one));
    await beltIn(l, null);
    await outpost.settled();
    expect(outpost.texts.filter((m) => m.t === "did")).toEqual([]);
    const there = await beltIn(l, one);
    expect(await outpost.next("did")).toMatchObject({ t: "did", ids: [there.id] });
    outpost.close();
    const home = await watching(yardRoom("works", alice, null));
    await beltIn(l, one);
    await home.settled();
    expect(home.texts.filter((m) => m.t === "did")).toEqual([]);
    const here = await beltIn(l, null);
    expect(await home.next("did")).toMatchObject({ t: "did", ids: [here.id] });
  }, 120_000);

  it("hears an Undo of a command done at that yard, which names no yard, in that yard's room and not the home's", async () => {
    const l = leafWith();
    const { one } = await threeYards(l);
    const origin = await serving(l);
    const [atOutpost, atHome] = [
      await watcher(origin, yardRoom("works", alice, one)),
      await watcher(origin, yardRoom("works", alice, null), "carol"),
    ];
    const belt = await beltIn(l, one);
    await atOutpost.next("did");
    const undone = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "undo-1", do: "undo", entry: belt.id, tick: 0 }],
    });
    expect(JSON.stringify((await jsonOf(undone))["results"])).not.toContain("refused");
    expect(await atOutpost.next("did")).toMatchObject({ t: "did", ids: ["undo-1"] });
    await atHome.settled();
    expect(atHome.texts.filter((m) => m.t === "did")).toEqual([]);
  }, 120_000);
});

describe("a still's tag", () => {
  it("moves when its owner comes back to a yard stood at its away limit, and not for ticks alone", async () => {
    const l = leafWith();
    const y = F.create({ seed: 7, tier: 7 });
    await keep(l.leaf, alice, y);
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const open = async () => expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
    // Ticks alone, kept by the play service: the same yard run on.
    l.clock.now += 60_000;
    await open();
    const first = (await still(l, A.n)).headers.get("etag") ?? "";
    l.clock.now += STILL_FRESH_MS + 60_000;
    await open();
    expect((await still(l, A.n, first)).status).toBe(304);
    // Away past its limit: it stands still there, and ticks alone still change nothing.
    l.clock.now += y.open.away * F.TICK_MS + 3_600_000;
    await open();
    expect((await still(l, A.n, first)).status).toBe(304);
    // The owner comes back and collects: the yard runs again from here, so the page must take it anew.
    l.clock.now += STILL_FRESH_MS + 1;
    const collected = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "collect-1", do: "collect", tick: 0 }],
    });
    expect(JSON.stringify((await jsonOf(collected))["results"])).not.toContain("refused");
    const after = await still(l, A.n, first);
    expect(after.status).toBe(200);
    expect(after.headers.get("etag")).not.toBe(first);
  }, 120_000);

  it("held from before this Leaf, or not one of its tags at all, is a miss for its site and never refuses the call", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, F.create({ seed: 7, tier: 7 }));
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const res = await l.app.request(`/v1/game/country/stills?sites=${A.n},${A.n}&held=6.9cae14bc2708,nonsense`);
    expect(res.status).toBe(200);
    const said = (await jsonOf(res))["stills"];
    expect(said).toEqual([
      expect.objectContaining({ site: A.n, kind: "home", tag: expect.any(String) }),
      expect.objectContaining({ site: A.n, kind: "home", tag: expect.any(String) }),
    ]);
  }, 120_000);
});

describe("a page whose watch has just begun", () => {
  it("is told each batch with the room it was told for, the visit's and the yard's", async () => {
    const l = leafWith();
    await threeYards(l);
    const origin = await serving(l);
    const [visit, home] = [visitRoom("works", alice), yardRoom("works", alice, null)];
    const all = await watcher(origin, visit);
    const one = await watcher(origin, home, "carol");
    await beltIn(l, null);
    expect([await all.next("did"), await one.next("did")]).toEqual([
      expect.objectContaining({ t: "did", room: visit }),
      expect.objectContaining({ t: "did", room: home }),
    ]);
  }, 120_000);

  it("asks a still fresh and is given the yard as Leaf keeps it now, never the one made in the last seconds", async () => {
    const l = leafWith();
    const { home } = await threeYards(l);
    const before = await jsonOf(await still(l, home));
    await beltIn(l, null);
    // Within the seconds Leaf keeps a still, it is the one from before the belt...
    const kept = await jsonOf(await still(l, home));
    expect([kept["rev"], kept["tag"]]).toEqual([before["rev"], before["tag"]]);
    // ...but asked fresh, the yard as kept now: a later revision, and kept by no browser.
    const res = await l.app.request(`/v1/game/country/stills/${home}`, { headers: { "Cache-Control": "no-cache" } });
    const fresh = await jsonOf(res);
    expect([Number(fresh["rev"]) > Number(before["rev"]), fresh["tag"] === before["tag"]]).toEqual([true, false]);
    expect(res.headers.get("cache-control")).toBe("no-store");
  }, 120_000);
});
