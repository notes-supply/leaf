// A Works design saved in a batch is measured off the thread that serves (`play/measurer.ts`, `workers/measuring.ts`):
// the batch's state asks it (`Game.asks`), the worker measures it, and the measure is put on the yard in the player's
// lane, on its way to land at a tick both Leaf and the page see.
import { describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { benchBlock } from "@sequoia-leaf/factory/test/designed.ts";
import { Effect } from "effect";

import { GAMES } from "../src/play/games.ts";
import { Play } from "../src/play/service.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, steadyDice, testLeaf } from "./support.ts";

const T0 = Date.UTC(2026, 11, 13, 12);
const alice = playerId("00000000-0000-4000-8000-000000000999");

describe("a design saved", () => {
  it("is measured in a worker and put on its yard, on its way to land", async () => {
    const clock = { now: T0 };
    const leaf = testLeaf(
      clock,
      fakeBackend().fetcher,
      { databasePath: ":memory:", worldOpen: false },
      { dice: steadyDice(7) },
    );
    // A yard past tier 8's commission, a bench making gears by its depot, its lines crossing in and out.
    const y = F.create({ seed: 1, tier: 9 });
    const [x, z] = [y.land.depot[0] - 5, y.land.depot[1] - 2];
    const tiles = benchBlock(y, x, z);
    y.seen = F.here(y);
    y.at = T0;
    const state = F.FACTORY.encode(y);
    await leaf.query(
      (sql) => sql`
        INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at, placed)
        VALUES (${alice}, 'works', 1, ${state}, ${T0}, ${T0 + TEND_AFTER}, 0)
      `,
    );
    const batch = await leaf.run(
      Play.use((play) =>
        play.send({ playerId: alice, guest: false }, GAMES.works, [
          { id: "s-1", do: "saveDesign", tiles, tick: y.tick },
        ]),
      ),
    );
    expect(JSON.stringify(batch)).not.toContain("refused");
    // The worker's measure, put on the yard by the measurer: read until it is there.
    let landing: readonly F.Landing[] = [];
    for (let k = 0; k < 600 && landing.length === 0; k++) {
      // oxlint-disable-next-line no-await-in-loop -- waiting on the measurer, polling the kept state
      await Bun.sleep(100);
      // oxlint-disable-next-line no-await-in-loop -- as above
      const [row] = await leaf.query<{ state: string }>(
        (sql) => sql`SELECT state FROM play_state WHERE player_id = ${alice}`,
      );
      const kept = row ? F.decode(row.state, y.land) : null;
      landing = kept?.landing ?? [];
    }
    expect(landing.map((l) => [l.design, l.made && F.tally(l.made.outs)])).toEqual([[1, { gear: 360 }]]);
    await leaf.run(Effect.void);
  }, 90_000);
});
