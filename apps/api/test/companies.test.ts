import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";
import { type Change, type CompanyOrder } from "@sequoia-leaf/core/interiors.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Schema } from "effect";

import { CompaniesListed, CompanyFloor, CompanyRead, type Headquarters } from "../src/api/companies.ts";
import { mergeInto } from "../src/players/merge.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const ada = playerId("80000000-0000-0000-0000-000000000001");
const ben = playerId("80000000-0000-0000-0000-000000000002");
const sam = playerId("80000000-0000-0000-0000-000000000003");
const sessions: Record<PlayerId, string> = { [ada]: "ada-token", [ben]: "ben-token", [sam]: "sam-token" };
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [a = -1, b = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);
const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

const decode = Schema.decodeUnknownSync(CompanyRead);
const list = Schema.decodeUnknownSync(CompaniesListed);
const code = async (res: Response) => [res.status, Reflect.get(Object(await res.json()), "code")];

function setup(worldOpen = true) {
  const clock = { now: Date.UTC(2026, 11, 13, 16) };
  const { fetcher } = fakeBackend({
    "ada-token": () => Response.json(sessionOf(ada, "Ada", "CAPTAIN")),
    "ben-token": () => Response.json(sessionOf(ben, "Ben", "RECRUIT")),
    "sam-token": () => Response.json(sessionOf(sam, "Sam", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, { worldOpen });
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (player: PlayerId, path: string, body?: unknown) =>
    Promise.resolve(
      app.request("/v1/game/world/" + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Cookie: "seq_session=" + sessions[player],
          Origin: "https://leaf.seqwawa.com",
          "Content-Type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const post = (player: PlayerId, order: CompanyOrder) => send(player, "companies", order);
  const read = (player: PlayerId, id: number) => send(player, "companies/" + id);
  const keys = async (player: PlayerId) => list(await (await send(player, "companies")).json()).companies;
  const act = async (player: PlayerId, order: CompanyOrder): Promise<Headquarters> => {
    const res = await post(player, order);
    const data = await res.json();
    if (res.status !== 200) throw new Error(JSON.stringify(data));
    const { hq } = decode(data);
    if (!hq) throw new Error("Missing key");
    return hq;
  };
  async function start() {
    expect((await send(ada, "claim", { site: a })).status).toBe(200);
    expect((await send(ben, "claim", { site: b })).status).toBe(200);
    const first = await act(ada, { action: "found" });
    const { id, rev } = first;
    expect(await act(ada, { action: "found" })).toEqual(first);
    const invited = await act(ada, { action: "invite", player: ben, id, rev });
    return invited;
  }
  const link = () => leaf.run(mergeInto(ada, ben, minecraftId("b0b0b0b0-0000-4000-8000-000000000950"), clock.now));
  return { leaf, send, read, post, keys, act, start, link, clock };
}

const fern: Change = { action: "place", room: 0, kind: "fern", x: 7, y: 8, turned: false };
const edit = (hq: Headquarters, change: Change): CompanyOrder => ({ action: "edit", id: hq.id, rev: hq.rev, change });

describe("A company's headquarters", () => {
  it("only lets the roster in, from acceptance until a founder takes back the key", async () => {
    const { start, post, act, read, keys, leaf } = setup();
    const invited = await start();
    const { id } = invited;
    expect(await keys(ben)).toEqual([{ id, founder: ada, role: "invited" }]);
    expect(await keys(sam)).toEqual([]);
    expect(await code(await post(sam, { action: "join", id }))).toEqual([409, "no_access"]);
    expect(await code(await read(ben, id))).toEqual([409, "no_access"]);
    expect(await code(await post(ben, edit(invited, fern)))).toEqual([409, "no_access"]);
    const joined = await act(ben, { action: "join", id });
    expect(await keys(ben)).toEqual([{ id, founder: ada, role: "employee" }]);
    expect(await code(await post(ben, { action: "invite", id, rev: joined.rev, player: sam }))).toEqual([
      409,
      "not_founder",
    ]);
    const decorated = await act(ben, edit(joined, fern));
    expect(decode(await (await read(ada, id)).json()).hq).toEqual(decorated);
    const dismissed = await act(ada, { action: "dismiss", player: ben, id, rev: decorated.rev });
    expect(dismissed.building).toEqual(decorated.building);
    expect(await keys(ben)).toEqual([]);
    expect(await code(await read(ben, id))).toEqual([409, "no_access"]);
    expect(await code(await post(ben, edit(dismissed, fern)))).toEqual([409, "no_access"]);
    expect(await leaf.query((sql) => sql`SELECT type FROM events WHERE type LIKE 'company_%' ORDER BY id`)).toEqual([
      { type: "company_invited" },
      { type: "company_joined" },
    ]);
  });

  it("keeps the first colleague’s work when two players send changes to the same floor", async () => {
    const { start, post, act, read, send } = setup();
    const { id } = await start();
    const joined = await act(ben, { action: "join", id });
    const repaired = await act(ben, edit(joined, { action: "repair", room: 2, fault: "roots" }));
    expect(repaired.building.rooms[2]?.damage).toEqual(["glass", "pump"]);
    const [one, two] = await Promise.all([
      post(ada, edit(repaired, fern)),
      post(ben, edit(repaired, { action: "door", room: 1, shut: false })),
    ]);
    const [success, stale] = one.ok ? [one, two] : [two, one];
    expect(success.status).toBe(200);
    expect(await code(stale)).toEqual([409, "stale"]);
    const current = decode(await (await read(ben, id)).json()).hq;
    expect(current).toEqual(decode(await success.json()).hq);
    if (!current) throw new Error("Missing headquarters");
    expect(current.rev).toBe(repaired.rev + 1);
    expect(decode(await (await send(ada, "companies/" + id + "?differs=" + current.rev)).json()).hq).toBeNull();
    const built = await act(ben, edit(current, { action: "build", room: 0, kind: "kitchen", door: "north" }));
    expect(built.building.rooms.at(-1)?.kind).toBe("kitchen");
    expect(
      await code(await post(ada, edit(built, { action: "place", room: 3, kind: "sofa", x: 12, y: 5, turned: false }))),
    ).toEqual([409, "outside"]);
    expect(decode(await (await read(ada, id)).json()).hq).toEqual(built);
  });

  it("only shows current employees on open floor, without saving their footsteps", async () => {
    const { clock, send, start, act } = setup();
    const invited = await start();
    const { id } = invited;
    const floor = Schema.decodeUnknownSync(CompanyFloor);
    const visit = (player: PlayerId, rev: number, room = 0, x = 7, y = 8) =>
      send(player, "companies/" + id + "/visit", { rev, room, x, y });
    expect(await code(await visit(ben, invited.rev))).toEqual([409, "no_access"]);
    const joined = await act(ben, { id, action: "join" });
    const meet = async (player: PlayerId, room = 0, x = 7, y = 8) =>
      floor(await (await visit(player, joined.rev, room, x, y)).json());
    expect(await meet(ada)).toEqual({ hq: null, here: [] });
    const adaHere = { player: ada, room: 0, x: 7, y: 8 };
    expect(await meet(ben)).toEqual({ hq: null, here: [adaHere] });
    await meet(ben, 1);
    expect((await meet(ada)).here).toEqual([]);
    await meet(ben, 2, 8, 7);
    expect((await meet(ada)).here).toEqual([]);
    await meet(ben, 0, -1);
    expect((await meet(ada)).here).toEqual([]);
    await meet(ben, 0, 9, 4);
    expect((await meet(ada)).here).toEqual([]);
    expect((await meet(ben, 2, 9, 9)).here).toEqual([adaHere]);
    expect((await meet(ada)).here).toEqual([{ player: ben, room: 2, x: 9, y: 9 }]);
    clock.now += 6000;
    expect((await meet(ada)).here).toEqual([]);
    await meet(ben);
    const dismissed = await act(ada, { action: "dismiss", id, rev: joined.rev, player: ben });
    expect(await meet(ada)).toEqual({ hq: dismissed, here: [] });
    expect(await code(await visit(ben, dismissed.rev))).toEqual([409, "no_access"]);
  });

  it("can turn down an invitation, leave and join again without changing the rooms", async () => {
    const { start, post, keys, read, act } = setup();
    const { id } = await start();
    expect((await post(ben, { action: "decline", id })).ok).toBe(true);
    expect(await keys(ben)).toEqual([]);
    const current = decode(await (await read(ada, id)).json()).hq;
    if (!current) throw new Error("Missing headquarters");
    await act(ada, { action: "invite", id, player: ben, rev: current.rev });
    await act(ben, { action: "join", id });
    expect((await post(ben, { action: "leave", id })).ok).toBe(true);
    expect(await code(await read(ben, id))).toEqual([409, "no_access"]);
    expect(decode(await (await read(ada, id)).json()).hq?.building).toEqual(current.building);
  });

  it("keeps both offices across a link, without a second roster entry for the founder", async () => {
    const { start, act, link, read, keys } = setup();
    const { id } = await start();
    const company = await act(ben, { action: "found" });
    const joined = await act(ben, { action: "join", id });
    const done = await act(ada, edit(joined, fern));
    expect((await link()).status).toBe("merged");
    expect(await keys(ben)).toEqual([id, company.id].map((n) => ({ id: n, founder: ben, role: "founder" })));
    const moved = decode(await (await read(ben, id)).json()).hq;
    expect(moved?.roster).toEqual([]);
    expect(moved?.building).toEqual(done.building);
  });

  it("refuses an unrecognised furnishing, a missing home and a shut world", async () => {
    const { post, send } = setup();
    expect(await code(await post(sam, { action: "found" }))).toEqual([409, "no_home"]);
    expect(
      await code(await send(ada, "companies", { action: "edit", id: 1, rev: 1, change: { ...fern, kind: "bank" } })),
    ).toEqual([400, "invalid_company"]);
    const closed = setup(false);
    expect(await code(await closed.send(ada, "companies"))).toEqual([404, "world_shut"]);
    expect(await code(await closed.post(ada, { action: "found" }))).toEqual([404, "world_shut"]);
  });
});
