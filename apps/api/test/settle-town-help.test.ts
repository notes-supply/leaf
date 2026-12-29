import { expect, test } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import settle from "../migrations/0099_settle_town_help.ts";
import { testLeaf } from "./support.ts";

test("an old yard gets its unused study worth once plus the carts and all cargo once", async () => {
  const member = playerId("80000000-0000-0000-0000-000000000001");
  const y = F.create({ seed: 3, tier: 3 });
  const x = y.land.depot[0] + 4;
  const z = y.land.depot[1];
  must(y, { do: "build", kind: "loading", x, y: z, dir: 0 });
  const dock = F.at(y, x, z);
  const queues = {
    0: Uint8Array.of(F.item("plank"), F.item("hull")).toBase64(),
    1: Uint8Array.of(F.item("hull"), F.item("hull")).toBase64(),
    [F.CARTS_MOST + 2]: Uint8Array.of(0).toBase64(),
  };
  const old = JSON.parse(F.encode(y));
  const order = { n: 1, want: { hull: 200 }, cap: { hull: 200 }, limit: 3, last: [] };
  const state = JSON.stringify({
    ...old,
    v: F.TOWN_HELP,
    towns: { names: ["Harbour"], ways: [1600], builds: [["hull"]], orders: [order] },
    routesMade: 1,
    routes: [{ id: 0, from: null, load: dock, town: 0, length: 1600, since: 0, carts: 4, queues }],
    gifts: [{ town: 0, n: 1, gave: { hull: 2 } }],
    built: [{ town: 0, sold: { hull: 5 } }],
    townPickup: { town: 0, n: 1 },
    townHelp: { earned: 800, used: 59 },
  });
  const leaf = testLeaf({ now: 500 }, () => Promise.reject(new Error("No backend")));
  try {
    await leaf.query(
      (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${member}, 'works', 1, ${state}, 200)
    `,
    );
    await leaf.run(settle);
    await leaf.run(settle);
    expect(await leaf.query((sql) => sql`SELECT key, amount, earned FROM coin_entries WHERE game = 'works'`)).toEqual([
      { key: `works:town-help:${member}`, amount: 75, earned: 0 },
      { key: `works:town-carts:${member}`, amount: 4102, earned: 0 },
    ]);
    const back = F.decode(state);
    if (!back) throw Error("Unreadable yard");
    const saved = F.encode(back);
    const raw = JSON.parse(saved);
    for (const key of ["townPickup", "townHelp", "gifts", "built"]) expect(raw).not.toHaveProperty(key);
    expect(raw).not.toHaveProperty("towns");
    expect(F.keptLater(saved)).toBe(false);
    const again = F.decode(saved);
    if (!again) throw Error("Unreadable rewritten yard");
    expect(again.routes).toEqual([]);
    expect(again.kind[dock]).toBe(F.LOADING);
    expect(again.routesMade).toBe(1);
  } finally {
    await leaf.dispose();
  }
});
