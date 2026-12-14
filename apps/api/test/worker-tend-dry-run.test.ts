import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { EARNINGS } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { running } from "@sequoia-leaf/factory/test/running.ts";
import { Array as Arr } from "effect";

import { ctxOf, played } from "../src/play/games.ts";
import { slicer } from "../src/play/tending.ts";
import { ownerId } from "./load/shared.ts";
import { noNetwork, testLeaf } from "./support.ts";
import { dryRun } from "./worker-tend-dry-run.ts";

async function bundle(dir: string) {
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "worker-tend-dry-run.ts")],
    target: "bun",
    outdir: dir,
  });
  expect(build.success).toBe(true);
  return [process.execPath, join(dir, "worker-tend-dry-run.js")];
}

function masked(output: string) {
  expect(output).toMatch(/^(\{"[a-zA-Z]+":[0-9{},":a-zA-Z[\].]+\})$/);
  expect(output).not.toContain(ownerId(1));
  expect(output).not.toContain("private");
}

describe("the offline worker comparison", () => {
  const now = Date.UTC(2026, 10, 29);
  async function seed(leaf: ReturnType<typeof testLeaf>, file: string) {
    const save = (n: number, state: string) =>
      leaf.query(
        (sql) => sql`
    INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
    VALUES (${ownerId(n)}, 'works', 1, ${state}, ${now}, ${now})`,
      );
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
    const post = F.addOutpost(several, other.yard.land, 65);
    const load = F.at(several, 1, 1);
    const drop = F.at(post, 1, 1);
    expect(F.setDown(several, F.LOADING, 1, 1, 0, 1e9).ok).toBe(true);
    expect(F.setDown(post, F.CARTDOCK, 1, 1, 0, 1e9).ok).toBe(true);
    expect(F.joinDocks(several, { from: null, load, to: 65, drop }, 10)).toBeNull();
    await leaf.query((sql) => sql`INSERT INTO world_homes (site,player_id,moved_at) VALUES (197,${ownerId(2)},${now})`);
    await leaf.query(
      (sql) => sql`INSERT INTO world_outposts (site,player_id,taken_at) VALUES (65,${ownerId(2)},${now})`,
    );
    await save(2, F.encode(several));
    const routed = copy();
    routed.towns = { names: ["Town"], ways: [10], orders: [] };
    const made = F.play(routed, { do: "build", kind: F.LOADING, x: 1, y: 1, dir: 0, grade: 1, tick: routed.tick });
    if ("refused" in made) throw new Error(made.why);
    expect(F.sendToTown(routed, null, routed.kind.indexOf(F.LOADING), 0)).toBeNull();
    await leaf.query((sql) => sql`INSERT INTO world_homes (site,player_id,moved_at) VALUES (19,${ownerId(3)},${now})`);
    await save(3, F.encode(routed));
    const guild = F.create();
    guild.charge = 1; // Clock format without a clock installed.
    await save(4, F.encode(guild));
    await leaf.query(
      (sql) => sql`INSERT INTO awards (player_id, id, at) VALUES (${ownerId(1)}, 'synthetic', ${yard.at})`,
    );
    await leaf.query(
      (sql) => sql`INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
      VALUES (${ownerId(1)}, 123, 'test', 'works', 'test', ${yard.at}, 1)`,
    );
    return { yard, tile, several, other, copy, save, leaf, file };
  }

  let dir: string;
  let cli: string[];
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "worker-tend-"));
    cli = await bundle(dir);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const command = (...args: string[]) => Bun.spawnSync([...cli, ...args], { cwd: dir });
  const capture = (file: string) => {
    const doc = file + ".json";
    const result = command("--snapshot", file);
    expect(result.exitCode).toBe(0);
    expect(result.stderr.length).toBe(0);
    expect(Array.isArray(JSON.parse(result.stdout.toString()))).toBe(true);
    writeFileSync(doc, result.stdout, { mode: 0o600 });
    return doc;
  };
  const run = (path: string, exit: number, ...args: string[]) => {
    const result = command("--replay", path, ...args);
    expect(result.stderr.toString()).toBe("");
    expect(result.stdout.toString().endsWith("\n")).toBe(true);
    masked(result.stdout.toString().slice(0, -1));
    expect(result.exitCode).toBe(exit);
    return JSON.parse(result.stdout.toString());
  };

  it("rejects missing files and a private record without creating a database or echoing input", () => {
    const absent = join(dir, "absent.sqlite");
    const missingDb = command("--snapshot", absent);
    expect(missingDb.exitCode).toBe(1);
    expect(missingDb.stderr.toString()).toBe('{"errors":1}\n');
    expect(missingDb.stdout.length).toBe(0);
    expect(existsSync(absent)).toBe(false);
    expect(run(absent, 1)).toMatchObject({ errors: 1 });
    const bad = join(dir, "bad.json");
    writeFileSync(bad, '[\n{"format":"private"},\n{}\n]', { mode: 0o600 });
    expect(run(bad, 1)).toMatchObject({ errors: 1 });
  });

  // Give each case its own SQLite source. Only the CLI bundle is shared.
  function withYards(name: string, check: (fixture: Awaited<ReturnType<typeof seed>>) => void | Promise<void>) {
    it(name, async () => {
      const file = join(mkdtempSync(join(dir, "source-")), "private.sqlite");
      const leaf = testLeaf({ now }, noNetwork, { databasePath: file });
      try {
        const fixture = await seed(leaf, file);
        // SQLite can checkpoint the fixture. data_version only counts other connections' commits.
        const before = await leaf.query((sql) => sql`PRAGMA data_version`);
        await check(fixture);
        expect(await leaf.query((sql) => sql`PRAGMA data_version`)).toEqual(before);
      } finally {
        await leaf.dispose();
      }
    });
  }

  withYards("snapshots and replays both targets through the CLI", async ({ file, leaf }) => {
    const doc = capture(file);
    expect(command(file).exitCode).toBe(1);
    expect(run(doc, 0)).toEqual({
      yards: 4,
      accepted: 3,
      rejected: 1,
      routes: 0,
      outposts: 0,
      multipleLands: 0,
      noLand: 1,
      noBody: 0,
      clocked: 1,
      clockedFormat: 2,
      clockedAccepted: 1,
      compared: 3,
      slices: expect.any(Number),
      unreadable: 0,
      errors: 0,
      differences: { text: 0, check: 0, dueAt: 0, awards: 0, standing: 0, postcard: 0, gifts: 0, built: 0, coins: 0 },
    });
    expect(run(doc, 0, "--hour")).toMatchObject({ compared: 3, errors: 0 });
    expect(run(doc, 1, "--invalid")).toMatchObject({ compared: 0, errors: 1 });
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM town_gifts`)).toEqual([{ n: 0 }]);
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM town_orders`)).toEqual([{ n: 1 }]);
  });

  withYards("combines all three offline readers in the one-hour gate", ({ file }) => {
    const gate = Bun.spawnSync([process.execPath, join(import.meta.dir, "worker-hour-dry-run.ts"), file]);
    expect(gate.exitCode).toBe(0);
    expect(gate.stderr.length).toBe(0);
    expect(JSON.parse(gate.stdout.toString())).toEqual({
      yards: 4,
      accepted: 3,
      compared: 3,
      slices: expect.any(Number),
      unreadable: 0,
      errors: 0,
      text: 0,
      check: 0,
      dueAt: 0,
      awards: 0,
      standing: 0,
      postcard: 0,
      gifts: 0,
      built: 0,
      coins: 0,
    });
  });

  withYards("masks a cold handoff fault at the second turn", async ({ yard, tile, several, other, file }) => {
    const doc = capture(file);
    // A cold handoff corrupts carry and transport on the second turn. A key from the save must never become a label.
    let turns = 0;
    let target = 0;
    let room = 0;
    let awards: readonly string[] = [];
    const fault = await dryRun(["--replay", doc], (ask) => {
      if (ask.player === ownerId(3)) return slicer(() => played(F.FACTORY))({ ...ask, ms: Infinity });
      if (ask.player === ownerId(2)) {
        const step = slicer(() => played(F.FACTORY))({ ...ask, ms: ask.text === F.encode(several) ? 0 : Infinity });
        expect(ask.world?.between?.[0]?.length).toBeGreaterThan(10);
        if (step.status !== "kept") throw Error("missing routed save");
        const lands = new Map([
          [yard.land.id ?? "", yard.land],
          [other.yard.land.id ?? "", other.yard.land],
        ]);
        // A new road is an offer for a new route. Even the last slice keeps this route's original timetable.
        expect(F.decode(step.text, lands)?.routes[0]?.length).toBe(10);
        return step;
      }
      room = ask.room;
      awards = ask.awards;
      turns++;
      target = ask.at;
      const step = slicer(() => played(F.FACTORY))({ ...ask, ms: 0 });
      if (turns !== 2 || step.status !== "kept" || !step.further) return step;
      const changed = F.decode(step.text, yard.land);
      if (!changed) throw new Error();
      const row = F.holderOf(changed, tile);
      changed.holders.carry[row] = ((changed.holders.carry[row] ?? 0) + 1) % 7;
      const belt = changed.kind.indexOf(F.BELT);
      changed.item[belt] = changed.item[belt] === F.NONE ? F.item("stone") : F.NONE;
      changed.prog[belt] = changed.item[belt] === F.NONE ? 0 : 1;
      changed.tunnels.under[0] = changed.tunnels.under[0] === F.NONE ? F.item("ore") : F.NONE;
      const text = F.encode(changed).replace("{", `{"${ownerId(1)}":"private",`);
      return { ...step, text };
    });
    expect(target).toBe(yard.at + F.LEAD * F.TICK_MS + 600_000);
    expect(turns).toBe(2);
    expect(room).toBe(EARNINGS.hourly - 123);
    expect(awards).toEqual(["synthetic"]);
    expect(fault).toMatchObject({
      code: 1,
      report: {
        compared: 3,
        slices: 5,
        unreadable: 0,
        errors: 0,
        differences: {
          text: 1,
          check: 1,
          dueAt: 0,
          awards: 0,
          standing: 0,
          postcard: 0,
          gifts: 0,
          built: 0,
          coins: 0,
        },
        diagnostics: [
          {
            clocked: 1,
            version: F.CLOCKED,
            pieces: 0,
            keys: ["cells"],
            holders: ["carry"],
            transport: expect.arrayContaining(["item", "tunnels.under"]),
            reloadChanged: 0,
          },
        ],
      },
    });
    expect(JSON.stringify(fault)).not.toContain(ownerId(1));
    expect(JSON.stringify(fault)).not.toContain("private");
    const long = await dryRun(["--replay", doc, "--hour"], (ask) => {
      if (ask.player !== ownerId(1)) return slicer(() => played(F.FACTORY))(ask);
      target = ask.at;
      room = ask.room;
      awards = ask.awards;
      return slicer(() => played(F.FACTORY))(ask);
    });
    expect(long.code).toBe(0);
    expect(target).toBe(yard.at + F.LEAD * F.TICK_MS + 3_600_000);
    expect(room).toBe(EARNINGS.hourly);
    expect(awards).toEqual(["synthetic"]);
  });

  withYards("rejects malformed, truncated and duplicate records without exposing the input", async ({ file }) => {
    const doc = capture(file);
    const good = readFileSync(doc, "utf8");
    for (const invalid of [
      "",
      "[]",
      "{}",
      good.slice(0, -3),
      good + "{}",
      good.replace('"hour":', '"missing":'),
      good.replace('"ten":{"at":', '"ten":{"at":1'),
      good.replace(`"player":"${ownerId(2)}"`, `"player":"${ownerId(1)}"`),
    ]) {
      writeFileSync(doc, invalid);
      // oxlint-disable-next-line no-await-in-loop -- reuse one file, including for truncated streams
      const { code, report } = await dryRun(["--replay", doc]);
      expect(code).toBe(1);
      expect(report.errors).toBe(1);
      masked(JSON.stringify(report));
    }
  });

  withYards("catches an unposted gift even with no order to give to", async ({ yard, file, leaf }) => {
    // Give to a missing order. Only the serving side posts it on read, so this must trip the gate.
    yard.gifts = [{ town: 1, n: 1, gave: F.untally({ pipe: 400 }, 400) }];
    await leaf.query((sql) => sql`UPDATE play_state SET state = ${F.encode(yard)} WHERE player_id = ${ownerId(1)}`);
    const doc = capture(file);
    expect(run(doc, 1)).toMatchObject({
      compared: 3,
      unreadable: 0,
      errors: 0,
      differences: { gifts: 1 },
      diagnostics: [{ clocked: 1, version: F.CLOCKED, pieces: 0, keys: [], holders: [] }],
    });
  });

  withYards("compares saves larger than one MiB", async ({ copy, save, file }) => {
    // Even a save larger than the old 1 MiB cut-off must be compared.
    await save(8, F.encode(copy()) + " ".repeat(1024 * 1024));
    const doc = capture(file);
    expect(run(doc, 0)).toMatchObject({ yards: 5, accepted: 4, compared: 4, rejected: 1 });
  });

  withYards("distinguishes missing land from worker differences", async ({ copy, save, file }) => {
    const missing = await running(117);
    const outpost = copy();
    F.addOutpost(outpost, missing.yard.land, 2);
    await save(5, F.encode(outpost));
    await save(6, "not a save");
    await save(7, F.encode(missing.yard));
    const doc = capture(file);
    expect(run(doc, 1)).toMatchObject({
      yards: 7,
      accepted: 3,
      compared: 3,
      outposts: 0,
      noBody: 2,
      unreadable: 3,
      differences: { gifts: 0 },
      errors: 0,
    });
  });
});

it("resumes a mill mid-recipe after a move with carry, with the same save as an uninterrupted hour with town orders", async () => {
  const { yard } = await running(39);
  const target = await running(78);
  const mill = yard.kind.indexOf(F.MILL);
  const r = F.holderOf(yard, mill);
  const did = F.play(yard, { do: "clock", tick: yard.tick, tiles: [mill], n: 5, d: 7 });
  if ("refused" in did) throw new Error(did.why);
  for (let t = 0; t < 100; t++) {
    F.stepTo(yard, yard.tick + 1);
    if (yard.holders.making[r] !== F.NONE && yard.holders.work[r] && yard.holders.carry[r]) break;
  }
  expect(yard.holders.making[r]).not.toBe(F.NONE);
  expect(yard.holders.work[r]).toBeGreaterThan(0);
  expect(yard.holders.carry[r]).toBeGreaterThan(0);
  const moved = F.placeOn(yard, target.yard.land, null, [], "kept");
  if ("refused" in moved) throw new Error(moved.refused);
  const { land } = moved.yard;
  if (!land.id) throw new Error();
  const player = ownerId(1);
  const at = moved.yard.at + F.LEAD * F.TICK_MS + 3_600_000;
  const start = F.encode(moved.yard);
  const control = F.decode(start, land);
  if (!control) throw new Error();
  expect(control.holders.carry.some((v) => v > 0)).toBe(true);
  const given = {
    awards: [],
    postcards: {},
    world: {
      names: ["Town"],
      ways: [10],
      orders: [{ n: 2, want: { pipe: 400 }, cap: { pipe: 100 }, last: ["brick"] }],
    },
  };
  const ctx = ctxOf({ playerId: player, guest: false }, at, 0, 100, given);
  F.FACTORY.advance(control, ctx);
  let text = start;
  let postcard: string | null = null;
  let cuts = 0;
  for (;;) {
    const step = slicer(() => played(F.FACTORY))({
      id: 1,
      game: "works",
      player,
      guest: false,
      lands: [{ id: land.id, body: target.body }],
      due: true,
      at,
      room: 100,
      awards: [],
      text,
      postcard,
      ms: 0,
    });
    if (step.status !== "kept") throw new Error();
    cuts++;
    text = step.text;
    postcard = step.postcard ?? postcard;
    if (!step.further) break;
  }
  expect(cuts).toBeGreaterThan(1000);
  expect(text).toBe(F.encode(control));
  const resumed = F.decode(text, land);
  const saved = F.decode(F.encode(control), land);
  if (!resumed || !saved) throw new Error();
  expect(F.check(resumed)).toBe(F.check(saved));
}, 30_000);

// WORKER_TEND_PROFILE=1 bun test apps/api/test/worker-tend-dry-run.test.ts -t "measures"
if (process.env.WORKER_TEND_PROFILE === "1") {
  it("measures standalone snapshot and replay peaks for 46 running homes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "worker-tend-profile-"));
    const file = join(dir, "synthetic.sqlite");
    const doc = join(dir, "synthetic.json");
    const now = Date.UTC(2026, 10, 29);
    try {
      const cli = await bundle(dir);
      const leaf = testLeaf({ now }, noNetwork, { databasePath: file });
      try {
        const small = await running(39);
        const large = await running(4_836);
        await leaf.query(
          (sql) => sql`INSERT INTO works_lands (id, body, made_at)
            VALUES (${small.yard.land.id}, ${small.body}, ${now}), (${large.yard.land.id}, ${large.body}, ${now})`,
        );
        const rows = Arr.makeBy(46, (i) => ({
          player_id: ownerId(i + 1),
          game: "works",
          rev: 1,
          state: F.encode(i % 15 === 0 ? large.yard : small.yard),
          updated_at: now,
          due_at: now,
        }));
        await leaf.query((sql) => sql`INSERT INTO play_state ${sql.insert(rows)}`);
      } finally {
        await leaf.dispose();
      }
      // resourceUsage.maxRSS includes the test runner's memory at fork. Sample the new process image.
      const measure = async (...args: string[]) => {
        const start = performance.now();
        const child = Bun.spawn([...cli, ...args], { cwd: dir, stdout: "pipe", stderr: "pipe" });
        let peakKiB = 0;
        const timer = setInterval(() => {
          try {
            const status = readFileSync(`/proc/${child.pid}/status`, "utf8");
            peakKiB = Math.max(peakKiB, Number(/VmHWM:\s+(\d+)/.exec(status)?.[1] ?? 0));
          } catch {
            // The child exited between samples.
          }
        }, 5);
        try {
          const [code, stdout, stderr] = await Promise.all([child.exited, child.stdout.bytes(), child.stderr.bytes()]);
          expect(code).toBe(0);
          expect(stderr.length).toBe(0);
          expect(peakKiB).toBeGreaterThan(0);
          return { stdout, peakKiB, ms: Math.round(performance.now() - start) };
        } finally {
          clearInterval(timer);
        }
      };
      const before = Bun.hash(readFileSync(file));
      const shot = await measure("--snapshot", file);
      expect(Bun.hash(readFileSync(file))).toBe(before);
      writeFileSync(doc, shot.stdout, { mode: 0o600 });
      rmSync(file);
      const replay = async (...args: string[]) => {
        const { stdout, peakKiB, ms } = await measure("--replay", doc, ...args);
        const report = JSON.parse(new TextDecoder().decode(stdout));
        expect(report).toMatchObject({ yards: 46, accepted: 46, compared: 46, unreadable: 0, errors: 0 });
        return { slices: report.slices, peakKiB, ms };
      };
      console.log(
        JSON.stringify({
          bytes: shot.stdout.length,
          peakKiB: shot.peakKiB,
          ms: shot.ms,
          ten: await replay(),
          hour: await replay("--hour"),
        }),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 165_000);
}
