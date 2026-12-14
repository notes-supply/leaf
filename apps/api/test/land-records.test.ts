import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { builtOf, holdsOn, homeRule, landParts } from "@sequoia-leaf/country";
import { SEED, type SiteGround } from "@sequoia-leaf/country/ground";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Effect } from "effect";

import { GAMES } from "../src/play/games.ts";
import { restandAll } from "../src/play/restand.ts";
import { Play } from "../src/play/service.ts";
import { homePlots, landsOf, preWorld, settled } from "../src/world/land.ts";
import { fakeBackend, type Fakes, type LogLine, sessionOf, type TestClock, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const T0 = Date.UTC(2026, 11, 9, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const home = world.sites.find((s) => s.kind === "home")?.id ?? -1;

const as = (player: PlayerId) => ({ playerId: player, guest: false });

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A staged yard set on a land of its own, made on open ground drawn by hand: its text (naming the land), and the land's record and id. */
function onItsLand(salt: number) {
  const [w, h] = [200, 160];
  const ground: SiteGround = {
    w,
    h,
    ground: new Uint8Array(w * h).fill(SEED.grass),
    inside: new Uint8Array(w * h).fill(1),
    high: new Uint8Array(w * h),
    wet: new Uint8Array(w * h),
    gate: [w / 2, h - 1],
    salt,
  };
  const yard = staged("mid");
  const rule = homeRule(builtOf(yard));
  const parts = landParts(ground, rule);
  const body = F.landText(parts);
  const id = new Bun.CryptoHasher("sha256").update(body).digest("hex");
  const land = F.landFromRecord(body, id);
  if (land === null) throw new Error("the land does not read back");
  const placed = F.placeOn(yard, land, holdsOn(rule.home?.built ?? null, parts));
  if (!("yard" in placed)) throw new Error(placed.refused);
  placed.yard.at = T0;
  placed.yard.seen = F.here(placed.yard);
  return { text: F.FACTORY.encode(placed.yard), body, id };
}

/**
 * A store whose every fetch of land records, once `armed`, lets go of each one Leaf keeps read, as 65 reads of other
 * lands between the fetch and the read would: other yards (`filler`'s land under other names) read meanwhile.
 */
function evictingStore() {
  const filler = onItsLand(9);
  const state = { armed: false, reads: 0 };
  const play: Fakes["play"] = (real) => ({
    ...real,
    lands: (ids) =>
      Effect.tap(real.lands(ids), () =>
        Effect.sync(() => {
          if (!state.armed) return;
          for (let i = 0; i < 65; i++) {
            const other = `${"e".repeat(60)}${i.toString(16).padStart(4, "0")}`;
            const text = filler.text.replaceAll(filler.id, other);
            if (GAMES.works.read(text, null, new Map([[other, filler.body]])) !== null) state.reads++;
          }
        }),
      ),
  });
  return { state, play };
}

function leafWith(withRecord: boolean, salt = withRecord ? 1 : 2, fakes: Fakes = {}, clock: TestClock = { now: T0 }) {
  const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  const logged: LogLine[] = [];
  const leaf = testLeaf(clock, fetcher, { worldOpen: true }, { ...fakes, logged });
  const app = leaf.app();
  leaves.push(leaf, app);
  // A land of its own each: a record once read is kept for good, as no record ever changes.
  const { text, body, id } = onItsLand(salt);
  const kept = Promise.all([
    leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${text}, ${T0})`,
    ),
    withRecord
      ? leaf.query((sql) => sql`INSERT INTO works_lands (id, body, made_at) VALUES (${id}, ${body}, ${T0})`)
      : Promise.resolve([]),
    leaf.query((sql) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${home}, ${alice}, ${T0})`),
  ]);
  return {
    leaf,
    logged,
    kept,
    text,
    body,
    id,
    open: () => leaf.run(Play.use((play) => play.open(as(alice), GAMES.works))),
    send: () => leaf.run(Play.use((play) => play.send(as(alice), GAMES.works, []))),
    visit: () => leaf.run(Play.use((play) => play.visit(alice, GAMES.works, as(bob)))),
    still: () =>
      Promise.resolve(
        app.request(`/v1/game/world/yard/${String(home)}`, {
          headers: { Cookie: "seq_session=alice-token", Origin: "https://leaf.seqwawa.com" },
        }),
      ),
    stored: async () =>
      (
        await leaf.query<{ rev: number; state: string }>(
          (sql) => sql`SELECT rev, state FROM play_state WHERE player_id = ${alice}`,
        )
      )[0],
  };
}

describe("a Works yard on a land of its own", () => {
  it("finds old plots and a purchase from the saved home exactly as opening the yard does", () => {
    const { text, body, id } = onItsLand(13);
    const bodies = new Map([[id, body]]);
    const yard = F.decode(text, landsOf(text, bodies));
    if (!yard) throw new Error("the placed yard did not read");
    const check = () =>
      expect(homePlots(F.encode(yard))?.read(bodies)).toEqual({ old: preWorld(yard), settled: settled(yard) });
    expect(settled(yard)).toBe(false);
    check();
    const paid = yard.land.plots.find((p) => p.price > 0 && !yard.plots.includes(p.plot));
    if (!paid) throw new Error("the site had no plot for sale");
    yard.plots.push(paid.plot);
    expect(settled(yard)).toBe(true);
    check();
  });

  it("shows a visitor and the owner the same complete yard as separate reads while the map reads its saved revision", async () => {
    // Let just two steps fit in each turn. The visitor joins the lane
    // after the owner has fetched the records, before the read returns.
    let ns = 0n;
    const fetch = Promise.withResolvers<void>();
    const clock = { now: T0 + 25_000, monotonic: () => (ns += 1_000_000n) };
    const on = leafWith(
      true,
      12,
      {
        play: (store) => ({
          ...store,
          lands: (ids) => Effect.tap(store.lands(ids), () => Effect.sync(() => fetch.resolve())),
        }),
      },
      clock,
    );
    await on.kept;
    const opening = on.open();
    await fetch.promise;
    const [opened, visited, still] = await Promise.all([opening, on.visit(), on.still()]);
    expect([opened.status, visited.status, still.status]).toEqual(["open", "open", 200]);
    const one = leafWith(true, 12, {}, { now: clock.now });
    await one.kept;
    const before = await (await one.still()).json();
    const expected = await one.open();
    if (expected.status !== "open") throw new Error("the control did not open");
    // A queued visitor defers the write until the last job in the lane.
    // The view is ready for its owner while the revision is still the old one.
    expect(opened).toEqual({ ...expected, rev: 1 });
    expect(visited).toEqual(await one.visit());
    expect(await on.stored()).toEqual(await one.stored());
    const after = await (await one.still()).json();
    expect([before, after]).toContainEqual(await still.json());
  });

  it("is read with its land record from `works_lands`: opened, sent to, visited, and its still served", async () => {
    const on = leafWith(true);
    await on.kept;
    expect(F.landsNamed(on.text)).toEqual([on.id]);
    expect((await on.open()).status).toBe("open");
    expect((await on.send()).status).toBe("done");
    expect((await on.visit()).status).toBe("open");
    const still = await on.still();
    expect(still.status).toBe(200);
  });

  it("whose record Leaf does not have is left as it is, and says which record", async () => {
    const on = leafWith(false);
    await on.kept;
    expect((await on.open()).status).toBe("unreadable");
    expect(await on.stored()).toEqual({ rev: 1, state: on.text });
    expect(JSON.stringify(on.logged)).toContain(`names the land record ${on.id}`);
  });

  it("is read with its record however many other records are read while Leaf fetches it: a miss never writes", async () => {
    const evicting = evictingStore();
    const on = leafWith(true, 3, { play: evicting.play });
    await on.kept;
    // A standing that is wrong, for the restand to put right; the record read once and kept, then let go of meanwhile.
    await on.leaf.query(
      (sql) =>
        sql`INSERT INTO standings (player_id, game, score, also, guest, updated_at) VALUES (${alice}, 'works', -1, '[]', 0, ${T0})`,
    );
    const score = GAMES.works.read(on.text, null, new Map([[on.id, on.body]]))?.standing()?.score;
    evicting.state.armed = true;
    expect(await on.leaf.run(restandAll)).toBe("done");
    const [stands] = await on.leaf.query<{ score: number }>(
      (sql) => sql`SELECT score FROM standings WHERE player_id = ${alice} AND game = 'works'`,
    );
    expect([evicting.state.reads, typeof score, stands?.score]).toEqual([65, "number", score]);
    expect(JSON.stringify(on.logged)).not.toContain("does not read");
  });

  it("is opened, sent to and its still served with its record however many others are read meanwhile", async () => {
    const evicting = evictingStore();
    const opened = leafWith(true, 4, { play: evicting.play });
    const sent = leafWith(true, 5, { play: evicting.play });
    await Promise.all([opened.kept, sent.kept]);
    // Each record read once and kept, as an earlier read would leave it, then let go of during each fetch.
    for (const on of [opened, sent])
      expect(GAMES.works.read(on.text, null, new Map([[on.id, on.body]]))).not.toBeNull();
    evicting.state.armed = true;
    expect((await opened.open()).status).toBe("open");
    expect((await sent.send()).status).toBe("done");
    expect((await sent.still()).status).toBe(200);
    expect(evicting.state.reads).toBeGreaterThanOrEqual(3 * 65);
    expect(JSON.stringify([...opened.logged, ...sent.logged])).not.toContain("does not read");
  });
});
