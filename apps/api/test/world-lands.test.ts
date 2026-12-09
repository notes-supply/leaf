import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const T0 = Date.UTC(2026, 11, 9, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);

/** A field of an answer's body. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open, Alice's tier 2 yard kept on the guild land. */
async function open() {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, { worldOpen: true });
  const app = leaf.app();
  leaves.push(leaf, app);
  const yard = staged("mid");
  yard.at = T0;
  yard.seen = F.here(yard);
  await leaf.query(
    (sql) =>
      sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${F.FACTORY.encode(yard)}, ${T0})`,
  );
  const send = async (method: string, path: string, player: PlayerId = alice, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: {
        Cookie: `seq_session=${SESSIONS[player]}`,
        Origin: "https://leaf.seqwawa.com",
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return [res.status, await res.json()] as const;
  };
  const stored = async (player: PlayerId = alice) =>
    (
      await leaf.query<{ rev: number; state: string; placed: number }>(
        (sql) => sql`SELECT rev, state, placed FROM play_state WHERE player_id = ${player} AND game = 'works'`,
      )
    )[0];
  const kept = (id: string) => leaf.query((sql) => sql`SELECT id FROM works_lands WHERE id = ${id}`);
  return {
    leaf,
    send,
    stored,
    kept,
    claim: (site: number, player: PlayerId = alice) => send("POST", "/v1/game/world/claim", player, { site }),
  };
}

describe("a home taken on the world", () => {
  it("sets the yard on its site's land, kept as a record, the state marked placed and read with it", async () => {
    const { send, stored, kept, claim } = await open();
    expect(await claim(one)).toEqual([200, { site: one }]);
    const after = await stored();
    const [land] = F.landsNamed(after?.state ?? "");
    expect([typeof land, after?.placed]).toEqual(["string", after?.rev]);
    expect(await kept(land ?? "")).toEqual([{ id: land }]);
    const [status, shown] = await send("GET", "/v1/game/play/works");
    expect([status, field(shown, "on"), field(shown, "rev")]).toEqual([200, land, after?.rev]);
  });

  it("refuses a batch played on the land the yard stood on before (`moved`), and does one played on its new land", async () => {
    const { send, stored, claim } = await open();
    await claim(one);
    const [land] = F.landsNamed((await stored())?.state ?? "");
    const batch = (on: string | null) =>
      send("POST", "/v1/game/play/works", alice, { player: alice, on, commands: [] });
    expect(field((await batch(null))[1], "code")).toBe("moved");
    expect((await batch(land ?? ""))[0]).toBe(200);
  });

  it("moves while the yard holds none of its site's own plots, its stamp laid on the new site's land", async () => {
    const { stored, claim } = await open();
    await claim(one);
    const [first] = F.landsNamed((await stored())?.state ?? "");
    expect(await claim(two)).toEqual([200, { site: two }]);
    const [second] = F.landsNamed((await stored())?.state ?? "");
    expect([typeof second, second === first]).toEqual(["string", false]);
  });

  it("is settled once the yard holds a plot of its site's own land: no move and no giving up", async () => {
    const { leaf, send, stored, claim } = await open();
    await claim(one);
    const was = await stored();
    const [id] = F.landsNamed(was?.state ?? "");
    const [body] = await leaf.query<{ body: string }>(
      (sql) => sql`SELECT body FROM works_lands WHERE id = ${id ?? ""}`,
    );
    const land = F.landFromRecord(body?.body ?? "", id ?? "");
    const y = land && F.decode(was?.state, land);
    const natural = land?.plots.find((p) => !F.LAND.plots.some((g) => g.id === p.id));
    if (!y || !natural) throw new Error("no yard on its land, or no natural plot");
    y.plots.push(natural.plot);
    await leaf.query(
      (sql) => sql`UPDATE play_state SET rev = rev + 1, state = ${F.FACTORY.encode(y)} WHERE player_id = ${alice}`,
    );
    expect(field((await claim(two))[1], "code")).toBe("settled");
    expect(field((await send("DELETE", "/v1/game/world/claim"))[1], "code")).toBe("settled");
  });

  it("is never given up once the yard stands on its site's land", async () => {
    const { send, claim } = await open();
    await claim(one);
    expect(await send("DELETE", "/v1/game/world/claim")).toEqual([409, expect.objectContaining({ code: "settled" })]);
  });
});
