import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { homeRule, landParts } from "@sequoia-leaf/country";
import { SEED, type SiteGround } from "@sequoia-leaf/country/ground";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { GAMES } from "../src/play/games.ts";
import { Play } from "../src/play/service.ts";
import { fakeBackend, type LogLine, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const T0 = Date.UTC(2026, 11, 9, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const home = world.sites.find((s) => s.kind === "home")?.id ?? -1;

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
  const body = F.landText(landParts(ground, homeRule(F.reachedPlots(yard))));
  const id = new Bun.CryptoHasher("sha256").update(body).digest("hex");
  const land = F.landFromRecord(body, id);
  if (land === null) throw new Error("the land does not read back");
  const placed = F.placeOn(yard, land);
  if (!("yard" in placed)) throw new Error(placed.refused);
  placed.yard.at = T0;
  placed.yard.seen = F.here(placed.yard);
  return { text: F.FACTORY.encode(placed.yard), body, id };
}

function leafWith(withRecord: boolean) {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  const logged: LogLine[] = [];
  const leaf = testLeaf(clock, fetcher, { worldOpen: true }, { logged });
  const app = leaf.app();
  leaves.push(leaf, app);
  // A land of its own each: a record once read is kept for good, as no record ever changes.
  const { text, body, id } = onItsLand(withRecord ? 1 : 2);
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
  const as = (player: PlayerId) => ({ playerId: player, guest: false });
  return {
    leaf,
    logged,
    kept,
    text,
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
});
