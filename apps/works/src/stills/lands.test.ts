/**
 * The land records the neighbours' stills hold (`lands.ts`, `neighbours.ts`'s `stillsNet`): a still
 * takes the records its yard names, its home's and its outposts', and gives them back however it is let
 * go (past the bound, its claim gone, a read that fails part way, `clear`). Driven past thirty homes and
 * back, the page holds what it held before and what the twelve stills held now read, and no more.
 */
import { afterEach, expect, test } from "bun:test";

import { landPath } from "@sequoia-leaf/core";
import { addOutpost, create, encode } from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { pretend } from "@sequoia-leaf/kit/net.ts";

import { landsHeld } from "../lands.ts";
import { type SiteBox, STILL_EVERY, Stills, STILLS_HELD } from "./held.ts";
import { stillsNet } from "./neighbours.ts";

const undo = { now: (): void => {} };
afterEach(() => undo.now());

/** Lets every promise the store and Leaf are waiting on come: a few turns of the clock. */
const settled = (turns = 8): Promise<void> =>
  turns === 0 ? Promise.resolve() : new Promise<void>((done) => setTimeout(done, 0)).then(() => settled(turns - 1));

/** A site's box in the plan: each home 200 tiles east of the one before. */
const box = (n: number): SiteBox => ({ n, x: n * 200, y: 0, w: 40, h: 30 });

test("driven past thirty homes and back, a still's land records are held while it is and given back however it goes", async () => {
  // Thirty homes on records of their own; every fifth with an outpost on another; the outpost of home 7 has no record Leaf gives.
  const records = new Map<string, string>();
  const yards = new Map<number, string>();
  for (let n = 0; n < 30; n++) {
    const home = sitedLand({ w: 120, h: 100, ring: 1, at: [30, 30], seed: n + 1 });
    records.set(landPath(home.land.id ?? ""), home.text);
    const y = create({ land: home.land, seed: n + 1 });
    if (n % 5 === 2) {
      const out = sitedLand({ w: 120, h: 100, ring: 1, at: [30, 30], seed: 100 + n });
      if (n !== 7) records.set(landPath(out.land.id ?? ""), out.text);
      addOutpost(y, out.land, 1000 + n);
    }
    yards.set(n, encode(y));
  }
  undo.now = pretend({
    fetch: (path) => {
      const asked = new URL(path, "http://leaf").searchParams.get("sites");
      if (asked !== null) {
        const stills = asked.split(",").map((s) => ({
          site: Number(s),
          tag: `1.${s.padStart(12, "0")}`,
          state: { yard: yards.get(Number(s)), clock: 0 },
        }));
        return Promise.resolve(Response.json({ rules: "test", stills }));
      }
      const text = records.get(path);
      return Promise.resolve(text === undefined ? new Response(null, { status: 404 }) : new Response(text));
    },
  });
  const before = landsHeld();
  const stills = new Stills(stillsNet);
  /** What the stills held now read, each record once. */
  const read = (): number => new Set(stills.all().flatMap((s) => s.lands)).size;
  const claimed = new Set(Array.from({ length: 30 }, (_, n) => n));
  // There, three homes at a time, a minute apart; and back.
  const path = [...Array.from({ length: 28 }, (_, n) => n), ...Array.from({ length: 28 }, (_, n) => 27 - n)];
  /** A minute at each step of the way, three homes at a time wanted, and Leaf's answers come. */
  const drive = async (k: number): Promise<void> => {
    const n = path[k];
    if (n === undefined) return;
    stills.keep(claimed);
    stills.want([box(n), box(n + 1), box(n + 2)], k * STILL_EVERY);
    await settled();
    await drive(k + 1);
  };
  await drive(0);
  expect(stills.size).toBe(STILLS_HELD);
  // Home 7's read failed part way (its outpost's record did not come): none held for it, and its home's record given back.
  expect(stills.all().some((s) => s.site.n === 7)).toBe(false);
  expect(landsHeld()).toBe(before + read());
  // Some claims go: those stills, and their records, at once.
  for (const n of [0, 1, 2]) claimed.delete(n);
  stills.keep(claimed);
  expect(stills.all().some((s) => s.site.n < 3)).toBe(false);
  expect(landsHeld()).toBe(before + read());
  // All let go: back where it began.
  stills.clear();
  expect([stills.size, landsHeld()]).toEqual([0, before]);
});
