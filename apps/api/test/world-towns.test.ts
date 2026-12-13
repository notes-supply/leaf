import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { CATCHING_UP, type PlayerId, playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { readWorld, townWays } from "@sequoia-leaf/world";

import { siteCarts } from "../src/world/claims.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const T0 = Date.UTC(2026, 11, 10, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one, two] = world.sites.filter((s) => s.kind === "home");
const SALTBY = world.towns.findIndex((t) => t.name === "Saltby");
const roadFrom = (site: typeof one, town: number): number | null => {
  const way = site === undefined ? null : townWays(world, site.node)[town];
  return way === null || way === undefined ? null : Math.round(way);
};

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open, and a yard past tier 2's commission for Alice with a loading dock beside its depot, on the guild land. */
async function open() {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, { worldOpen: true });
  const app = leaf.app();
  leaves.push(leaf, app);
  const y = F.create({ seed: 5, tier: 3 });
  const [dx, dz] = y.land.depot;
  const did = F.play(y, { do: "build", kind: F.LOADING, x: dx + 4, y: dz, dir: 0, grade: 1, tick: y.tick });
  if ("refused" in did) throw new Error(did.why);
  y.at = T0;
  y.seen = F.here(y);
  await leaf.query(
    (sql) =>
      sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${F.FACTORY.encode(y)}, ${T0})`,
  );
  const send = async (method: string, path: string, body?: unknown, player: PlayerId = alice) => {
    const res = await app.request(path, {
      method,
      headers: {
        Cookie: `seq_session=${SESSIONS[player]}`,
        Origin: "https://leaf.seqwawa.com",
        "Content-Type": "application/json",
        [CATCHING_UP.header]: CATCHING_UP.value,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return [res.status, await res.json()] as const;
  };
  /** Alice's yard as stored, read with its land record. */
  const yard = async (): Promise<F.Yard | null> => {
    const [row] = await leaf.query<{ state: string }>(
      (sql) => sql`SELECT state FROM play_state WHERE player_id = ${alice} AND game = 'works'`,
    );
    const ids = F.landsNamed(row?.state ?? "");
    const rows = await leaf.query<{ id: string; body: string }>(
      (sql) => sql`SELECT id, body FROM works_lands WHERE id IN ${sql.in(ids.length > 0 ? ids : [""])}`,
    );
    const lands: F.Lands = new Map(
      rows.flatMap((r) => F.landFromRecord(r.body, r.id) ?? []).map((l) => [l.id ?? "", l]),
    );
    return F.decode(row?.state ?? "", lands);
  };
  /** One command for Alice's yard, played on the land it stands on now, as the page sends it. */
  const command = async (c: Record<string, unknown>, id: string) => {
    const now = await yard();
    // The placing the page played on: how many times the yard has been placed, as Leaf names it.
    const [row] = await leaf.query<{ placed: number }>(
      (sql) => sql`SELECT placed FROM play_state WHERE player_id = ${alice} AND game = 'works'`,
    );
    const on = (row?.placed ?? 0) > 0 ? String(row?.placed) : null;
    const [status, body] = await send("POST", "/v1/game/play/works", {
      player: alice,
      on,
      commands: [{ id, tick: now?.tick ?? 0, ...c }],
    });
    const results: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "results") : undefined;
    return { status, result: Array.isArray(results) ? results[0] : undefined };
  };
  /** The loading dock's tile in Alice's yard now. */
  const dock = async (): Promise<{ x: number; y: number }> => {
    const now = await yard();
    const i = now?.kind.findIndex((k, j) => k === F.LOADING && (now.part[j] ?? 0) === 0) ?? -1;
    return { x: i % (now?.land.w ?? 1), y: Math.floor(i / (now?.land.w ?? 1)) };
  };
  return { send, yard, command, dock, clock };
}

describe("routes to towns", () => {
  it("are joined from a home's loading dock as long as the world's road from its site to the town, and shown to everyone on the map", async () => {
    if (one === undefined || two === undefined) throw new Error("no home sites");
    const { send, yard, command, dock } = await open();
    expect((await send("POST", "/v1/game/world/claim", { site: one.id }))[0]).toBe(200);
    const sent = await command({ do: "send", town: SALTBY, ...(await dock()) }, "send-1");
    expect(sent.status).toBe(200);
    expect(sent.result).not.toHaveProperty("refused");
    const route = (await yard())?.routes[0];
    expect([route?.town, route?.length]).toEqual([SALTBY, roadFrom(one, SALTBY)]);
    // Everyone's map has the route from the site, as the yard's postcard says it.
    const [status, shown] = await send("GET", "/v1/game/world/carts", undefined, bob);
    expect(status).toBe(200);
    expect(shown).toEqual({
      carts: [
        { site: one.id, town: SALTBY, length: roadFrom(one, SALTBY), carts: F.CARTS_FIRST, since: expect.any(Number) },
      ],
    });
  });

  it("are refused where no road joins the home to the town, and for a yard on no site", async () => {
    if (one === undefined) throw new Error("no home sites");
    const { send, command, dock } = await open();
    // Not yet on a site: Leaf tells it no roads.
    const before = await command({ do: "send", town: SALTBY, ...(await dock()) }, "send-0");
    expect(before.result).toMatchObject({ refused: "cannot_send" });
    expect((await send("POST", "/v1/game/world/claim", { site: one.id }))[0]).toBe(200);
    const far = await command({ do: "send", town: world.towns.length, ...(await dock()) }, "send-far");
    expect(far.result).toMatchObject({ refused: "cannot_send" });
  });

  it("are as long as the new site's road after a home moves", async () => {
    if (one === undefined || two === undefined) throw new Error("no home sites");
    const { send, yard, command, dock } = await open();
    expect((await send("POST", "/v1/game/world/claim", { site: one.id }))[0]).toBe(200);
    await command({ do: "send", town: SALTBY, ...(await dock()) }, "send-1");
    expect((await send("POST", "/v1/game/world/claim", { site: two.id }))[0]).toBe(200);
    expect((await yard())?.routes.map((r) => [r.town, r.length])).toEqual([[SALTBY, roadFrom(two, SALTBY)]]);
  });
});

describe("a home's routes on everyone's map", () => {
  it("name a site at each end: the home's where the postcard names none, and a route to a town from where it is loaded", () => {
    const run = { length: 900, carts: 2, since: 1 };
    expect(
      siteCarts(7, [
        { town: 3, ...run },
        { from: 40, town: 3, ...run },
        { from: 40, ...run },
        { to: 41, ...run },
        { from: 40, to: 41, ...run },
      ]),
    ).toEqual([
      { site: 7, town: 3, ...run },
      { site: 40, town: 3, ...run },
      { site: 40, to: 7, ...run },
      { site: 7, to: 41, ...run },
      { site: 40, to: 41, ...run },
    ]);
  });
});
