import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { readWorld } from "@sequoia-leaf/world";
import { Schema } from "effect";

import type { Settings } from "../src/config.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const staff = playerId("10000000-0000-0000-0000-000000000003");
const T0 = Date.UTC(2026, 11, 11, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open (unless told otherwise); Alice and Bob members, and one of staff. */
function open(config: Partial<Settings> = { worldOpen: true }) {
  const { fetcher } = fakeBackend({
    alice: () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    bob: () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    staff: () => Response.json({ ...sessionOf(staff, "Staff", "CHIEF"), website_admin: true }),
  });
  const leaf = testLeaf({ now: T0 }, fetcher, config);
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (who: string, method: string, path: string, body?: unknown, also: Record<string, string> = {}) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: { Authorization: `Bearer ${who}`, "Content-Type": "application/json", ...also },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const tune = (body: unknown, who = "staff") => send(who, "PUT", "/v1/game/admin/tuning/thanks", body);
  const read = (who = "bob", also: Record<string, string> = {}) =>
    send(who, "GET", "/v1/game/world/thanks", undefined, also);
  return { send, tune, read };
}

const board = Schema.decodeUnknownSync(
  Schema.Struct({ plaques: Schema.Array(Schema.Struct({ site: Schema.NullOr(Schema.Int) })) }),
);
const coded = Schema.decodeUnknownSync(Schema.Struct({ code: Schema.String }));

/** A plaque of invented words, `n` words long. */
const plaque = (name: string, words: number, player?: PlayerId) => ({
  name,
  text: Array.from({ length: words }, (_, i) => `word${i}`).join(" "),
  ...(player === undefined ? {} : { player }),
});

describe("the board in Guild Town's hall", () => {
  it("has no plaques until staff write some, and is shut with the world", async () => {
    const { read } = open();
    const res = await read();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: "Thank you", from: "", plaques: [] });
    const shut = await open({}).read();
    expect([shut.status, await shut.json()]).toEqual([404, expect.objectContaining({ code: "world_shut" })]);
  });

  it("shows each plaque with the site its member holds, none for one with no home or no member, and never a member's id", async () => {
    const { send, tune, read } = open();
    expect((await send("alice", "POST", "/v1/game/world/claim", { site: one })).status).toBe(200);
    const plaques = [plaque("Tester One", 50, alice), plaque("Tester Two", 60, bob), plaque("Tester Three", 45)];
    expect((await tune({ title: "Thank you, testers", from: "From the owner", plaques })).status).toBe(200);
    const text = await (await read()).text();
    expect(JSON.parse(text)).toEqual({
      title: "Thank you, testers",
      from: "From the owner",
      plaques: [
        { name: "Tester One", text: plaques[0]?.text, site: one },
        { name: "Tester Two", text: plaques[1]?.text, site: null },
        { name: "Tester Three", text: plaques[2]?.text, site: null },
      ],
    });
    expect(text).not.toContain(alice);
    expect(text).not.toContain(bob);
  });

  it("is 304 asked again with its tag, and another answer once a member moves home or staff write again", async () => {
    const { send, tune, read } = open();
    await send("alice", "POST", "/v1/game/world/claim", { site: one });
    await tune({ title: "Thanks", from: "", plaques: [plaque("Tester One", 40, alice)] });
    const etag = (await read()).headers.get("etag") ?? "";
    expect((await read("alice", { "If-None-Match": etag })).status).toBe(304);
    await send("alice", "POST", "/v1/game/world/claim", { site: two });
    const moved = await read("alice", { "If-None-Match": etag });
    expect([moved.status, board(await moved.json()).plaques[0]?.site]).toEqual([200, two]);
    const now = (await read()).headers.get("etag") ?? "";
    await tune({ title: "Thanks again", from: "", plaques: [plaque("Tester One", 40, alice)] });
    expect((await read("alice", { "If-None-Match": now })).status).toBe(200);
  });

  // Leaf reads a body of at most 16 KiB: 40 plaques of 600 characters each are more, so the longest message is put alone.
  it("holds 40 plaques, 32-character names and 600-character messages, and refuses more, longer, a bad member or no staff", async () => {
    const { tune, read } = open();
    const longest = {
      title: "T".repeat(60),
      from: "F".repeat(120),
      plaques: [{ name: "x".repeat(32), text: "y".repeat(600) }],
    };
    expect((await tune(longest)).status).toBe(200);
    const full = Array.from({ length: 40 }, (_, i) => ({ name: `Tester ${i}`.padEnd(32, "x"), text: "y".repeat(300) }));
    expect((await tune({ title: "Thanks", from: "", plaques: full })).status).toBe(200);
    expect(board(await (await read()).json()).plaques).toHaveLength(40);
    const refused = async (body: unknown, who = "staff") => {
      const res = await tune(body, who);
      return [res.status, coded(await res.json()).code];
    };
    const base = { title: "Thanks", from: "" };
    expect(await refused({ ...base, plaques: [...full, plaque("Tester 41", 40)] })).toEqual([400, "invalid_tuning"]);
    expect(await refused({ ...base, plaques: [{ name: "x".repeat(33), text: "hello" }] })).toEqual([
      400,
      "invalid_tuning",
    ]);
    expect(await refused({ ...base, plaques: [{ name: "Tester", text: "y".repeat(601) }] })).toEqual([
      400,
      "invalid_tuning",
    ]);
    expect(await refused({ ...base, plaques: [{ name: "Tester", text: "hi", player: "Alice" }] })).toEqual([
      400,
      "invalid_tuning",
    ]);
    expect(await refused({ ...base, plaques: [] }, "bob")).toEqual([403, expect.any(String)]);
    expect(board(await (await read()).json()).plaques).toHaveLength(40);
  });
});
