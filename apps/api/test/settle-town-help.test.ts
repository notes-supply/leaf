import { expect, test } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import settle from "../migrations/0099_settle_town_help.ts";
import { testLeaf } from "./support.ts";

test("an old yard gets its unused study worth once and its cart sells every good on arrival", async () => {
  const member = playerId("80000000-0000-0000-0000-000000000001");
  const y = F.create({ seed: 3, tier: 3 });
  y.towns = { names: ["Harbour"], ways: [1600], builds: [[F.item("hull")]] };
  const x = y.land.depot[0] + 4;
  const z = y.land.depot[1];
  must(y, { do: "build", kind: "loading", x, y: z, dir: 0 });
  must(y, { do: "send", town: 0, x, y: z });
  const route = y.routes[0];
  if (!route) throw Error("No route");
  for (const name of ["hull", "hull", "plank"] as const) F.push(route, F.WAITING, F.item(name));
  F.stepTo(y, route.since + F.oneWay(route.length) - 1);
  const old = JSON.parse(F.encode(y));
  const order = { n: 1, want: { hull: 200 }, cap: { hull: 200 }, limit: 1, last: [] };
  const state = JSON.stringify({
    ...old,
    v: F.TOWN_HELP,
    towns: { ...old.towns, orders: [order] },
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
    ]);
    const back = F.decode(state);
    if (!back) throw Error("Unreadable yard");
    const saved = F.encode(back);
    const raw = JSON.parse(saved);
    for (const key of ["townPickup", "townHelp", "gifts", "built"]) expect(raw).not.toHaveProperty(key);
    expect(raw.towns).not.toHaveProperty("orders");
    expect(F.keptLater(saved)).toBe(false);
    const again = F.decode(saved);
    if (!again) throw Error("Unreadable rewritten yard");
    const sold = again.sold;
    F.step(again);
    expect(again.sold - sold).toBe(
      2 * F.TOWN_BUILDS.pays * F.arrivalOf(F.item("hull"), 3) + F.townSells(F.item("plank"), 3),
    );
    expect(again.depot[F.item("hull")]).toBe(2);
    F.step(again);
    expect(again.depot[F.item("hull")]).toBe(2);
  } finally {
    await leaf.dispose();
  }
});
