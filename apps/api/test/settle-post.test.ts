import { expect, test } from "bun:test";

import { playerId } from "@sequoia-leaf/core";

import settle from "../migrations/0097_settle_post.ts";
import { testLeaf } from "./support.ts";

test("the open letter pays its current owner once without changing past payments or the old book", async () => {
  const owner = playerId("80000000-0000-0000-0000-000000000001");
  const member = playerId("80000000-0000-0000-0000-000000000002");
  const leaf = testLeaf({ now: 500 }, () => Promise.reject(new Error("No backend")));
  try {
    await leaf.query(
      (sql) => sql`
      INSERT INTO merges (from_id, into_id, account, moved, merged_at) VALUES (${owner}, ${member}, 'linked', '{}', 200)
    `,
    );
    await leaf.query(
      (sql) => sql`
      INSERT INTO post_runs (player_id, origin, n, dest, started_at, arrives_at, delivered_at, paid, covered_at)
      VALUES (${owner}, 1, 1, 2, 0, 100, 120, 120, NULL),
             (${owner}, 1, 2, 0, 140, 600, NULL, 0, NULL),
             (${member}, 1, 1, 2, 0, 100, NULL, 0, 200)
    `,
    );
    const book = () => leaf.query((sql) => sql`SELECT * FROM post_runs ORDER BY player_id, origin, n`);
    const original = await book();
    await leaf.run(settle);
    await leaf.run(settle);
    expect(
      await leaf.query(
        (sql) => sql`
      SELECT player_id, key, amount, earned FROM coin_entries WHERE game = 'works'
    `,
      ),
    ).toEqual([{ player_id: member, key: `works:post:${member}:1:2`, amount: 120, earned: 0 }]);
    expect(await book()).toEqual(original);
  } finally {
    await leaf.dispose();
  }
});
