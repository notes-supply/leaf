/**
 * The one way a change of the country's reaches a yard (`throughNow`, `src/country/home-keeping.ts`):
 * checked on the yard as kept, brought to now by the play service by its own means, then checked
 * again, changed and kept over the `rev` read. Through a cart bought: on a home and three large
 * outposts an hour behind, the catching up done by the play service on its worker and none of it
 * here, other calls answered meanwhile, and the same as catching up first and buying after (twelve
 * hours behind: `country-now.pins.ts`, run by name); a refused cart catching nothing up; a page's
 * commands before and after it; the try-again's bound; and two at once.
 */
import { describe, expect, it } from "bun:test";

import { visitRoom } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { Watchers } from "../src/live/watchers.ts";
import { alice, countryLeaves, jsonOf } from "./country-leaf.ts";
import {
  asked0,
  balance,
  BIG_ROUTE,
  bigPlayer,
  buy,
  counted,
  freeTiles,
  HOUR,
  keepBig,
  keptYard,
  type Leaf,
  ONE,
  open,
  sameAsCaughtUpFirst,
} from "./country-now.ts";

const { leafWith } = countryLeaves();

describe("a change of the country's to a yard an hour behind", () => {
  it("is made on the yard the play service brought to now on its worker, none of it here, other calls answered meanwhile, the same as catching up first", async () => {
    await sameAsCaughtUpFirst(leafWith, HOUR);
  }, 600_000);

  it("with no worker, is brought to now in the play service's slices: every tick under its budget, none here at once, other calls answered between, the same as catching up first", async () => {
    await sameAsCaughtUpFirst(leafWith, HOUR / 6, 0);
  }, 600_000);

  it("refused before any work: a cart for a route the player has not catches nothing up", async () => {
    const asked = asked0();
    const l = counted(leafWith, asked);
    await keepBig(l, bigPlayer(12 * HOUR));
    // A loading dock that has no route: a tile of the first outpost with none standing.
    const refused = await buy(l, { site: ONE, tile: 0 });
    expect([refused.status, (await jsonOf(refused))["code"], asked]).toEqual([
      409,
      "no_such_route",
      { opens: 0, changes: 0, tends: 0, most: 0, unbudgeted: 0 },
    ]);
  }, 120_000);
});

describe("the country's code", () => {
  it("brings no yard forward itself: no call of the rules' running on (`advance`, `tend`, `stepTo`, `runOn`, `step`) in any of its modules", async () => {
    const dir = new URL("../src/country/", import.meta.url);
    const glob = new Bun.Glob("*.ts");
    const runs = /\.(advance|tend)\(|\b(stepTo|runOn|step)\(/;
    const found: string[] = [];
    for await (const name of glob.scan(dir.pathname)) {
      const text = await Bun.file(new URL(name, dir)).text();
      if (runs.test(text)) found.push(name);
    }
    expect(found).toEqual([]);
  });
});

/** The page's room of alice's yard, heard: the frames it is sent. */
async function heardBy(l: Leaf): Promise<string[]> {
  const heard: string[] = [];
  const outbox = {
    send: (f: string | Uint8Array) => (typeof f === "string" && heard.push(f), true),
    connection: () => null,
  };
  await l.leaf.run(Watchers.use((w) => Effect.sync(() => w.hear(visitRoom("works", alice), outbox))));
  return heard;
}

/** A belt built by alice's page on the `k`th of `tiles`. */
const belt = (l: Leaf, tiles: number[], w: number, k: number): Promise<Response> =>
  l.call("alice", "POST", "/v1/game/play/works", {
    player: alice,
    commands: [
      {
        id: `b-${k}`,
        do: "build",
        kind: "belt",
        x: (tiles[k] ?? 0) % w,
        y: Math.floor((tiles[k] ?? 0) / w),
        dir: 0,
        tick: 0,
      },
    ],
  });

describe("a change of the country's beside a page", () => {
  it("lands with the page's commands, whichever is first: nothing of either lost, and the page told", async () => {
    for (const cartFirst of [true, false]) {
      const l = counted(leafWith, asked0());
      // oxlint-disable-next-line no-await-in-loop -- one Leaf after another
      await keepBig(l, bigPlayer(0));
      // oxlint-disable-next-line no-await-in-loop -- the page has the yard open
      expect((await open(l)).status).toBe(200);
      // oxlint-disable-next-line no-await-in-loop -- the page's room
      const heard = await heardBy(l);
      const home = bigPlayer(0);
      const tiles = freeTiles(home).slice(1, 3);
      const steps = cartFirst
        ? [() => buy(l, BIG_ROUTE(home)), () => belt(l, tiles, home.land.w, 0), () => belt(l, tiles, home.land.w, 1)]
        : [() => belt(l, tiles, home.land.w, 0), () => buy(l, BIG_ROUTE(home)), () => belt(l, tiles, home.land.w, 1)];
      for (const step of steps) {
        // oxlint-disable-next-line no-await-in-loop -- in the order said
        expect((await step()).status).toBe(200);
      }
      // oxlint-disable-next-line no-await-in-loop -- what was kept
      const y = await keptYard(l);
      const belts = tiles.map((t) => y?.kind[t] === F.BELT);
      expect([cartFirst, y?.routes[0]?.carts, belts]).toEqual([cartFirst, F.CARTS_FIRST + 1, [true, true]]);
      // The page was told the yard changed under it, as of a home moved.
      expect(heard.some((f) => JSON.parse(f)["t"] === "changed")).toBe(true);
    }
  }, 300_000);
});

describe("the try-again", () => {
  it("ends: a yard written on every attempt is tried three times, and the caller told it changed, nothing moved", async () => {
    const asked = asked0();
    const moving = { on: false };
    const l = counted(leafWith, asked, moving);
    const big = bigPlayer(0);
    await keepBig(l, big);
    const before = await balance(l, alice);
    // Written under it at every keep: each try (`throughNow` from its first step) a job of its own.
    moving.on = true;
    const bought = await buy(l, BIG_ROUTE(big));
    const said = await jsonOf(bought);
    expect([bought.status, said["code"], said["message"], asked.changes]).toEqual([
      409,
      "not_bought",
      "Your yard changed as the cart was bought. Try again",
      3,
    ]);
    moving.on = false;
    const y = await keptYard(l);
    expect([y?.routes[0]?.carts, await balance(l, alice)]).toEqual([F.CARTS_FIRST, before]);
  }, 120_000);
});

describe("two changes of the country's at once", () => {
  it("are two transactions: two carts bought at once at the price both were shown, one kept, the other refused at the price the first left, the Coins moved once", async () => {
    const l = counted(leafWith, asked0());
    const big = bigPlayer(0);
    await keepBig(l, big);
    expect((await open(l)).status).toBe(200);
    const [a, b] = await Promise.all([buy(l, BIG_ROUTE(big)), buy(l, BIG_ROUTE(big))]);
    const answers = [await jsonOf(a), await jsonOf(b)];
    const said = answers.map((j) => j["carts"] ?? j["message"]).toSorted((x, z) => String(x).localeCompare(String(z)));
    expect([[a.status, b.status].toSorted((x, z) => x - z), said]).toEqual([
      [200, 409],
      [F.CARTS_FIRST + 1, "The price is now 2,100 Coins"],
    ]);
    const y = await keptYard(l);
    expect(y?.routes[0]?.carts).toBe(F.CARTS_FIRST + 1);
    // The till paid once: the first cart's price, as the ledger's entries say.
    const entries = await l.leaf.query<{ amount: number }>(
      (sql) => sql`SELECT amount FROM coin_entries WHERE player_id = ${alice} AND reason = ${"A cart for the Works"}`,
    );
    expect(entries.map((e) => e.amount)).toEqual([-(F.cartPrice(F.CARTS_FIRST) ?? 0)]);
  }, 120_000);
});
