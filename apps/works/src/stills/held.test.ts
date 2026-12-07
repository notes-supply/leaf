/**
 * Neighbours' yards held still (`held.ts`), on a stand-in Leaf: the sites wanted are asked for in one
 * call with the tags held; asked again a minute on, a still that has not moved on is kept as it is and
 * one that has is taken in its place; a site with no yard is held as none; past the bound the least
 * recently wanted are let go with their land; and the sites wanted are the claimed ones round the view,
 * nearest first, never your own.
 */
import { describe, expect, test } from "bun:test";

import { create, type Yard } from "@sequoia-leaf/factory";

import { inSight } from "./drawn.ts";
import {
  homesOf,
  type SiteBox,
  STILL_EVERY,
  STILL_REACH,
  Stills,
  STILLS_AT_ONCE,
  STILLS_HELD,
  wantedSites,
} from "./held.ts";

/** A still's tag as the stand-in writes it: the revision, then the site in twelve digits. */
const tagOf = (site: number, rev: number): string => `${rev}.${String(site).padStart(12, "0")}`;

/** A stand-in Leaf: each site's yard at a revision (none where unset), the calls made, the yards read and let go. */
function aLeaf() {
  const revs = new Map<number, number>();
  const asked: string[] = [];
  const read: Yard[] = [];
  const dropped: Yard[] = [];
  /** The yards that run with the pieces Leaf's next still has: kept as they are (`run.ts`'s `keepsRunning`). */
  const running = new Set<Yard>();
  const net = {
    ask: (path: string) => {
      asked.push(path);
      const q = new URL(path, "http://leaf").searchParams;
      const sites = (q.get("sites") ?? "").split(",").map(Number);
      const held = (q.get("held") ?? "").split(",");
      const stills = sites.map((site, k) => {
        const rev = revs.get(site);
        if (rev === undefined) return { site, none: true };
        const tag = tagOf(site, rev);
        return held[k] === tag ? { site, tag, same: true } : { site, tag, state: { yard: `${site}@${rev}`, clock: 0 } };
      });
      return Promise.resolve({ status: 200, body: { rules: "test", stills } });
    },
    read: (_state: unknown) => {
      const y = create({ seed: 4, tier: 1 });
      read.push(y);
      return Promise.resolve({ yard: y, lands: [] });
    },
    drop: (s: { readonly lands: readonly string[]; readonly yard: Yard }) => void dropped.push(s.yard),
    keeps: (held: Yard) => running.has(held),
  };
  return { revs, asked, read, dropped, running, net };
}

const box = (n: number, x = n * 200): SiteBox => ({ n, x, y: 0, w: 100, h: 80 });
/** Lets every promise the store is waiting on come. */
const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

describe("a held site's yard, before it is drawn", () => {
  test("is coming until Leaf says the site holds no yard; a still, or none asked yet, is not none", async () => {
    const leaf = aLeaf();
    leaf.revs.set(1, 5);
    const stills = new Stills(leaf.net);
    // Wanted, not yet asked: coming.
    expect([stills.noYard(1), stills.noYard(2)]).toEqual([false, false]);
    stills.want([box(1), box(2)], 0);
    await settled();
    // Leaf: site 1 holds a yard (its still has come), site 2 none.
    expect([stills.noYard(1), stills.noYard(2)]).toEqual([false, true]);
    // A yard comes to site 2 by the next asking: no longer none.
    leaf.revs.set(2, 1);
    stills.want([box(1), box(2)], STILL_EVERY);
    await settled();
    expect(stills.noYard(2)).toBe(false);
  });
});

describe("neighbours' yards held still", () => {
  test("the sites wanted are asked for in one call; each still is held and found by its box", async () => {
    const leaf = aLeaf();
    leaf.revs.set(1, 5).set(2, 7);
    const stills = new Stills(leaf.net);
    stills.want([box(1), box(2), box(3)], 0);
    await settled();
    expect(leaf.asked).toEqual(["/v1/game/country/stills?sites=1,2,3&held=,,"]);
    expect(stills.all().map((s) => [s.site.n, s.tag])).toEqual([
      [1, "5.000000000001"],
      [2, "7.000000000002"],
    ]);
    // Site 3 holds no yard: held as none, found by no box.
    expect([stills.size, stills.in({ x: 600, y: 0, w: 100, h: 80 }).length]).toEqual([3, 0]);
    expect(stills.in({ x: 250, y: 10, w: 200, h: 10 }).map((s) => s.site.n)).toEqual([1, 2]);
  });

  test("asked again a minute on with the tags held: a still that has not moved on is kept as it is, one that has is taken in its place", async () => {
    const leaf = aLeaf();
    leaf.revs.set(1, 5).set(2, 7);
    const stills = new Stills(leaf.net);
    stills.want([box(1), box(2)], 0);
    await settled();
    const [one, two] = stills.all();
    // Within the minute, nothing is asked.
    stills.want([box(1), box(2)], STILL_EVERY - 1);
    await settled();
    expect(leaf.asked).toHaveLength(1);
    leaf.revs.set(2, 8);
    stills.want([box(1), box(2)], STILL_EVERY);
    await settled();
    expect(leaf.asked.at(-1)).toBe("/v1/game/country/stills?sites=1,2&held=5.000000000001,7.000000000002");
    const [again, moved] = stills.all();
    expect(again?.yard).toBe(one?.yard);
    expect(moved?.yard).not.toBe(two?.yard);
    expect(moved?.tag).toBe("8.000000000002");
    // Only what changed was read, and the yard it replaced let go.
    expect(leaf.read).toHaveLength(3);
    expect(leaf.dropped).toEqual(two ? [two.yard] : []);
    expect(leaf.dropped).toHaveLength(1);
  });

  test("a yard that runs, asked again with the same pieces, runs on: the new still is let go, and Leaf's tag held", async () => {
    const leaf = aLeaf();
    leaf.revs.set(1, 5);
    const stills = new Stills(leaf.net);
    stills.want([box(1)], 0);
    await settled();
    const [one] = stills.all();
    if (!one) throw new Error("no still");
    leaf.running.add(one.yard);
    leaf.revs.set(1, 6);
    stills.want([box(1)], STILL_EVERY);
    await settled();
    // Read, found the same as the running copy, and let go; the running copy stays.
    expect(stills.all().map((s) => s.yard)).toEqual([one.yard]);
    expect(leaf.dropped).toEqual(leaf.read.slice(1));
    // Asked with the new tag: Leaf says the same, and nothing more is read.
    stills.want([box(1)], 2 * STILL_EVERY);
    await settled();
    expect(leaf.asked.at(-1)).toBe("/v1/game/country/stills?sites=1&held=6.000000000001");
    expect(leaf.read).toHaveLength(2);
  });

  test("past the bound, the least recently wanted are let go, with their land; sixteen at most in a call, one call at a time", async () => {
    const leaf = aLeaf();
    for (let n = 0; n < 20; n++) leaf.revs.set(n, 1);
    const stills = new Stills(leaf.net);
    const first = Array.from({ length: STILLS_HELD }, (_, n) => box(n));
    stills.want(first, 0);
    // A call on its way: none other is made.
    stills.want(first, 1);
    await settled();
    expect(leaf.asked).toHaveLength(1);
    expect(stills.all()).toHaveLength(STILLS_HELD);
    const held = stills.all();
    // Two more wanted later, the first two no longer: those two go.
    const later = [...first.slice(2), box(12), box(13)];
    stills.want(later, 1000);
    await settled();
    expect(stills.size).toBe(STILLS_HELD);
    expect(
      stills
        .all()
        .map((s) => s.site.n)
        .toSorted((a, b) => a - b),
    ).toEqual(later.map((s) => s.n));
    expect(leaf.dropped).toEqual(held.slice(0, 2).map((s) => s.yard));
    // Twenty wanted at once: the nearest twelve held, and asked in one call.
    const many = new Stills(leaf.net);
    many.want(
      Array.from({ length: 20 }, (_, n) => box(n)),
      0,
    );
    await settled();
    expect(STILLS_HELD).toBeLessThanOrEqual(STILLS_AT_ONCE);
    expect(leaf.asked.at(-1)).toStartWith("/v1/game/country/stills?sites=0,1,2,3,4,5,6,7,8,9,10,11&");
    expect(many.all().map((s) => s.site.n)).toEqual(Array.from({ length: STILLS_HELD }, (_, n) => n));
  });

  test("a still's frame is drawn while its lamps can reach the view, not only while its land is three tiles off it", () => {
    const land = { w: 100, h: 80 };
    // The view's right edge four tiles west of the land: a pylon's light (88 pixels) reaches into it.
    expect(inSight(-64 - 400, 0, 400, 300, land, 88)).toBe(true);
    expect(inSight(-64 - 400, 0, 400, 300, land, 0)).toBe(false);
    // Past the reach of every lamp, nothing of it is drawn.
    expect(inSight(-200 - 400, 0, 400, 300, land, 88)).toBe(false);
  });

  test("only a home's site is asked for: an outpost holds its house, not a yard", () => {
    const claims = [
      { site: 1, kind: "home" },
      { site: 2, kind: "outpost" },
      { site: 3, kind: "estate" },
      { site: 4, kind: "home" },
    ];
    expect([...homesOf(claims)]).toEqual([1, 4]);
  });

  test("the sites wanted: claimed, within reach of the view, never those skipped (your own, the running yard's), nearest first", () => {
    const parcels = [
      { n: 1, x: 0, y: 0, w: 50, h: 50 },
      { n: 2, x: 300, y: 0, w: 50, h: 50 },
      { n: 3, x: 120, y: 0, w: 50, h: 50 },
      { n: 4, x: 60, y: 0, w: 50, h: 50 },
      { n: 5, x: 180, y: 0, w: 50, h: 50 },
    ];
    const sitesIn = (x0: number, y0: number, x1: number, y1: number): SiteBox[] =>
      parcels.filter((p) => p.x < x1 && p.y < y1 && p.x + p.w > x0 && p.y + p.h > y0);
    const view = { x: 60, y: 0, w: 40, h: 30 };
    // Site 2 lies past reach: it is 200 tiles from the view's edge.
    expect(300 - (view.x + view.w)).toBeGreaterThan(STILL_REACH);
    const wanted = wantedSites(sitesIn, new Set([1, 2, 3, 4]), view, new Set([4]));
    expect(wanted.map((s) => s.n)).toEqual([1, 3]);
  });
});
