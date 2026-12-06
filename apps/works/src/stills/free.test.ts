/**
 * A free site's land on the near view (`free.ts`): read from Leaf's list of its town's sites' lands
 * and the record that names, the list asked at most once a minute a town; held while wanted and bound
 * as the stills are, let go the moment somebody takes the site, every record it took given back
 * however it goes; and walked as its land alone says: wild land, no fence or inside for the trap.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { landPath } from "@sequoia-leaf/core";
import { create, NONE } from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { pretend } from "@sequoia-leaf/kit/net.ts";
import type { Parcel } from "@sequoia-leaf/land";

import { gameContract } from "../../../../contracts/game.ts";
import { FENCE, INSIDE, siteSolids } from "../figure/gate.ts";
import { landsHeld } from "../lands.ts";
import { FREE_HELD, FreeLands, fromLeaf, LIST_EVERY, townLandsPath } from "./free.ts";
import { freeNet } from "./neighbours.ts";

const undo = { now: (): void => {} };
/** A field of a JSON object, or undefined. */
const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
afterEach(() => undo.now());

/** A home site of the capital in the plan, each 200 tiles east of the one before. */
const parcel = (n: number): Parcel => ({
  n,
  kind: "home",
  town: 0,
  x: n * 200,
  y: 0,
  w: 40,
  h: 30,
  cut: { x: n * 200 + 20, y: 15 },
  gate: null,
  way: [],
  area: 1200,
  hash: n,
});

/** Lets every promise the store and Leaf are waiting on come: a few turns of the clock. */
const settled = (turns = 8): Promise<void> =>
  turns === 0 ? Promise.resolve() : new Promise<void>((done) => setTimeout(done, 0)).then(() => settled(turns - 1));

/**
 * Leaf as the contract has it: the capital's list (`sites`: each site's record, null until made, or
 * taken) and the records it names; says how many times each path was asked.
 */
function leafWith(
  sites: readonly { site: number; land: string | null; taken?: boolean }[],
  records: Map<string, string>,
) {
  const asked = new Map<string, number>();
  undo.now = pretend({
    fetch: (path) => {
      asked.set(path, (asked.get(path) ?? 0) + 1);
      if (path === townLandsPath(0))
        return Promise.resolve(Response.json({ sites: sites.map((s) => ({ taken: false, ...s })) }));
      const text = records.get(path);
      return Promise.resolve(text === undefined ? new Response(null, { status: 404 }) : new Response(text));
    },
  });
  return asked;
}

/** A natural land's record for site `n`: its id and text. */
function natural(n: number): { id: string; text: string } {
  const made = sitedLand({ w: 120, h: 100, ring: 1, at: [30, 30], seed: n + 1 });
  return { id: made.land.id ?? "", text: made.text };
}

describe("a free site's land", () => {
  test("is read from its town's list and the record it names, the list asked once a minute at most", async () => {
    const one = natural(1);
    const asked = leafWith(
      [
        { site: 1, land: one.id },
        { site: 2, land: null },
        { site: 3, land: natural(3).id, taken: true },
      ],
      new Map([[landPath(one.id), one.text]]),
    );
    const clock = { t: 0 };
    const leaf = fromLeaf(freeNet, () => clock.t);
    const got = await Promise.all([1, 2, 3, 4].map((n) => leaf.landOf(parcel(n))));
    // Its record for site 1; nothing for one not made yet, one taken (a still), or one not on the list.
    expect(got.map((g) => (g !== null && "ids" in g ? g.ids : null))).toEqual([[one.id], null, null, null]);
    expect(asked.get(townLandsPath(0))).toBe(1);
    clock.t += LIST_EVERY - 1;
    await leaf.landOf(parcel(2));
    expect(asked.get(townLandsPath(0))).toBe(1);
    clock.t += 1;
    await leaf.landOf(parcel(2));
    expect(asked.get(townLandsPath(0))).toBe(2);
    leaf.give(got.flatMap((g) => (g !== null && "ids" in g ? g.ids : [])));
  });

  test("reads what Leaf really answers: while the town's sites are worked out it asks again when Leaf says, not a minute on, then each site's land", async () => {
    const contract = gameContract();
    const answers = [
      contract["GET /v1/game/country/towns/{town}/lands, coming"],
      contract["GET /v1/game/country/towns/{town}/lands"],
    ];
    const asked: string[] = [];
    undo.now = pretend({
      fetch: (path) => {
        asked.push(path);
        if (path !== townLandsPath(0)) return Promise.resolve(new Response(null, { status: 404 }));
        const next = answers.length > 1 ? answers.shift() : answers[0];
        return Promise.resolve(Response.json(field(next, "body"), { status: Number(field(next, "status")) }));
      },
    });
    const sites = field(field(answers[1], "body"), "sites");
    const first = Array.isArray(sites) ? sites[0] : undefined;
    const [n, land] = [Number(field(first, "site")), String(field(first, "land"))];
    const seconds = Number(field(field(answers[0], "body"), "seconds"));
    expect(seconds).toBeGreaterThan(0);
    const clock = { t: 0 };
    const leaf = fromLeaf(freeNet, () => clock.t);
    // Coming: no land yet, to be asked for again when Leaf said, and the list not asked again before then.
    expect(await leaf.landOf(parcel(n))).toEqual({ comingIn: seconds * 1000 });
    clock.t += seconds * 1000 - 1;
    await leaf.landOf(parcel(n));
    expect(asked.filter((p) => p === townLandsPath(0)).length).toBe(1);
    // Then, as Leaf said, asked again: its list names the site's land, whose record is asked for.
    clock.t += 1;
    await leaf.landOf(parcel(n));
    expect([asked.filter((p) => p === townLandsPath(0)).length, asked.includes(landPath(land))]).toEqual([2, true]);
  });

  test("held as Leaf says: while Leaf works the town's sites out, the site is asked for again when Leaf said, not a minute on", async () => {
    const one = natural(1);
    const answers: { status: number; body: unknown }[] = [
      {
        status: 202,
        body: { code: "coming", message: "This is being worked out. Ask again in 2 seconds.", seconds: 2 },
      },
      { status: 200, body: { sites: [{ site: 1, land: one.id, taken: false }] } },
    ];
    const asked: number[] = [];
    const clock = { t: 0 };
    undo.now = pretend({
      fetch: (path) => {
        if (path === townLandsPath(0)) {
          asked.push(clock.t);
          const next = answers.length > 1 ? answers.shift() : answers[0];
          return Promise.resolve(Response.json(next?.body, { status: next?.status ?? 404 }));
        }
        return Promise.resolve(
          path === landPath(one.id) ? new Response(one.text) : new Response(null, { status: 404 }),
        );
      },
    });
    const frees = new FreeLands(fromLeaf(freeNet, () => clock.t));
    frees.want([parcel(1)], clock.t);
    await settled();
    clock.t = 1999;
    frees.want([parcel(1)], clock.t);
    await settled();
    expect(asked).toEqual([0]);
    clock.t = 2000;
    frees.want([parcel(1)], clock.t);
    await settled();
    expect([asked, frees.all().map((f) => f.site.n)]).toEqual([[0, 2000], [1]]);
    frees.clear();
  });

  test("driven past thirty free sites and back, its record is held while it is and given back however it goes", async () => {
    // Thirty free sites, each on a record of its own; Leaf gives no record for site 7.
    const records = new Map<string, string>();
    const sites = Array.from({ length: 30 }, (_, n) => {
      const r = natural(n);
      if (n !== 7) records.set(landPath(r.id), r.text);
      return { site: n, land: r.id };
    });
    leafWith(sites, records);
    const before = landsHeld();
    const frees = new FreeLands(fromLeaf(freeNet, () => 0));
    const read = (): number => new Set(frees.all().flatMap((f) => f.ids)).size;
    const path = [...Array.from({ length: 28 }, (_, n) => n), ...Array.from({ length: 28 }, (_, n) => 27 - n)];
    /** A minute at each step of the way, three sites at a time wanted, and Leaf's answers come. */
    const drive = async (k: number): Promise<void> => {
      const n = path[k];
      if (n === undefined) return;
      frees.want([parcel(n), parcel(n + 1), parcel(n + 2)], k * LIST_EVERY);
      await settled();
      await drive(k + 1);
    };
    await drive(0);
    expect(frees.all().length).toBe(FREE_HELD);
    // Site 7's record did not come: nothing held for it, and the record it took given back.
    expect(frees.all().some((f) => f.site.n === 7)).toBe(false);
    expect(landsHeld()).toBe(before + read());
    // Somebody takes sites 0 to 2: let go at once, with their records.
    frees.keep(new Set([0, 1, 2]));
    expect(frees.all().some((f) => f.site.n < 3)).toBe(false);
    expect(landsHeld()).toBe(before + read());
    // An answer that comes after its site was let go is given back.
    frees.clear();
    frees.want([parcel(20)], path.length * LIST_EVERY);
    frees.clear();
    await settled();
    expect([frees.all().length, landsHeld()]).toEqual([0, before]);
  });

  test("a site Leaf has made no land for yet is asked again a minute on, and not before", async () => {
    const asked = leafWith([{ site: 1, land: null }], new Map());
    const clock = { t: 0 };
    const frees = new FreeLands(fromLeaf(freeNet, () => clock.t));
    const step = async (now: number): Promise<void> => {
      clock.t = now;
      frees.want([parcel(1)], now);
      await settled();
    };
    await step(0);
    await step(1000);
    await step(LIST_EVERY - 1);
    expect([asked.get(townLandsPath(0)), frees.all().length]).toEqual([1, 0]);
    await step(LIST_EVERY);
    expect(asked.get(townLandsPath(0))).toBe(2);
  });

  test("is its land alone, walked as wild land: no fence or inside for the trap, its clearing walked, its redwoods and water solid", () => {
    const { land } = create({ seed: 4 });
    const OPEN = { version: () => 0, at: () => null };
    const s = siteSolids(
      () => create({ seed: 9 }),
      OPEN,
      () => [{ land, at: { x: 100_000, y: 0 } }],
    );
    // The plot a new yard would own there: a clearing, walked by you and driven over by the trap.
    const [dx, dy] = land.depot;
    const at = { x: 100_000 + dx * 16 + 8, y: dy * 16 + 8 };
    expect([s.you.at(at.x, at.y), s.trap.at(at.x, at.y)]).toEqual([null, null]);
    for (let x = 0; x < land.w; x += 7)
      for (let z = 0; z < land.h; z += 7) {
        const why = s.trap.at(100_000 + x * 16 + 8, z * 16 + 8);
        expect(why === INSIDE || why === FENCE).toBe(false);
      }
    // Solid as its own land says: a redwood and open water, to you and to the trap.
    const tree = Array.from(land.plot.keys()).find((i) => land.plot[i] !== NONE && (land.tree[i] ?? -1) >= 0) ?? -1;
    const pool =
      Array.from(land.plot.keys()).find((i) => land.plot[i] !== NONE && land.water[i] === 1 && land.ford[i] !== 1) ??
      -1;
    for (const i of [tree, pool]) {
      expect(i).toBeGreaterThanOrEqual(0);
      const p = { x: 100_000 + (i % land.w) * 16 + 8, y: Math.floor(i / land.w) * 16 + 8 };
      expect([s.you.at(p.x, p.y), s.trap.at(p.x, p.y)].every((why) => typeof why === "string")).toBe(true);
    }
  });
});
