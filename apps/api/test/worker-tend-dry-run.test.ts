import { expect, it } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as F from "@sequoia-leaf/factory";
import { running } from "@sequoia-leaf/factory/test/running.ts";

import { ownerId } from "./load/shared.ts";
import { noNetwork, testLeaf } from "./support.ts";

it("compares a clocked home including an old gift, reports exclusions and never changes or names its source", async () => {
  const dir = mkdtempSync(join(tmpdir(), "worker-tend-"));
  const file = join(dir, "private.sqlite");
  const now = Date.UTC(2026, 10, 29);
  const leaf = testLeaf({ now }, noNetwork, { databasePath: file });
  const save = (n: number, state: string) =>
    leaf.query(
      (sql) => sql`
    INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
    VALUES (${ownerId(n)}, 'works', 1, ${state}, ${now}, ${now})`,
    );
  try {
    const build = await Bun.build({
      entrypoints: [join(import.meta.dir, "worker-tend-dry-run.ts")],
      target: "bun",
      outdir: dir,
    });
    expect(build.success).toBe(true);
    const run = (path: string, exit: number) => {
      const result = Bun.spawnSync([process.execPath, join(dir, "worker-tend-dry-run.js"), path], { cwd: dir });
      expect(result.stderr.toString()).toBe("");
      expect(result.stdout.toString()).toMatch(/^(\{"[a-zA-Z]+":[0-9{},":a-zA-Z]+\})\n$/);
      expect(result.stdout.toString()).not.toContain(ownerId(1));
      expect(result.exitCode).toBe(exit);
      return JSON.parse(result.stdout.toString());
    };
    const absent = join(dir, "absent.sqlite");
    expect(run(absent, 1)).toMatchObject({ errors: 1 });
    expect(existsSync(absent)).toBe(false);
    const { yard, body, copy } = await running(39);
    const other = await running(78);
    const tile = yard.kind.indexOf(F.GATHERER);
    const did = F.play(yard, { do: "clock", tick: yard.tick, tiles: [tile], n: 2, d: 7 });
    if ("refused" in did) throw new Error(did.why);
    F.stepTo(yard, yard.tick + 1);
    expect(yard.holders.carry[F.holderOf(yard, tile)]).toBeGreaterThan(0);
    yard.routesMade = 1;
    yard.gifts = [{ town: 0, n: 1, gave: F.untally({ pipe: 400 }, 400) }];
    await leaf.query(
      (sql) => sql`INSERT INTO works_lands (id, body, made_at)
      VALUES (${yard.land.id}, ${body}, ${now}), (${other.yard.land.id}, ${other.body}, ${now})`,
    );
    await leaf.query(
      (sql) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (0, ${ownerId(1)}, ${now})`,
    );
    await leaf.query(
      (sql) => sql`INSERT INTO town_orders (town,n,want,pay,givers,posted_at,filled_at)
      VALUES (0,1,'{"pipe":1600}',100,4,${now},${now})`,
    );
    await save(1, F.encode(yard));
    const several = copy();
    F.addOutpost(several, other.yard.land, 2);
    await save(2, F.encode(several));
    const routed = copy();
    routed.towns = { names: ["Town"], ways: [10], orders: [] };
    const made = F.play(routed, { do: "build", kind: F.LOADING, x: 1, y: 1, dir: 0, grade: 1, tick: routed.tick });
    if ("refused" in made) throw new Error(made.why);
    expect(F.sendToTown(routed, null, routed.kind.indexOf(F.LOADING), 0)).toBeNull();
    await save(3, F.encode(routed));
    const guild = F.create();
    guild.charge = 1; // Clock format without a clock installed.
    await save(4, F.encode(guild));
    const before = readFileSync(file);
    expect(run(file, 0)).toEqual({
      yards: 4,
      accepted: 1,
      rejected: 3,
      routes: 1,
      outposts: 1,
      multipleLands: 1,
      noLand: 1,
      noBody: 0,
      clocked: 1,
      clockedFormat: 2,
      clockedAccepted: 1,
      compared: 1,
      slices: expect.any(Number),
      unreadable: 0,
      errors: 0,
      differences: { text: 0, check: 0, dueAt: 0, awards: 0, standing: 0, postcard: 0, gifts: 0, coins: 0 },
    });
    expect(readFileSync(file)).toEqual(before);
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM town_gifts`)).toEqual([{ n: 0 }]);
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM town_orders`)).toEqual([{ n: 1 }]);
    // Give to a missing order. Only the serving side posts it on read, so this must trip the gate.
    yard.gifts = [{ town: 1, n: 1, gave: F.untally({ pipe: 400 }, 400) }];
    await leaf.query((sql) => sql`UPDATE play_state SET state = ${F.encode(yard)} WHERE player_id = ${ownerId(1)}`);
    expect(run(file, 1)).toMatchObject({ compared: 1, unreadable: 0, errors: 0, differences: { gifts: 1 } });
    await leaf.query((sql) => sql`UPDATE play_state SET state = ${F.encode(copy())} WHERE player_id = ${ownerId(1)}`);
    const missing = await running(117);
    const outpost = copy();
    F.addOutpost(outpost, missing.yard.land, 2);
    await save(5, F.encode(outpost));
    await save(6, "not a save");
    await save(7, F.encode(missing.yard));
    expect(run(file, 1)).toMatchObject({
      yards: 7,
      accepted: 1,
      compared: 1,
      outposts: 2,
      noBody: 2,
      unreadable: 3,
      differences: { gifts: 0 },
      errors: 0,
    });
  } finally {
    await leaf.dispose();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
