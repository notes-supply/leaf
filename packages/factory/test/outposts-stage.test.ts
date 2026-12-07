/**
 * The yard for trying outposts (`outposts-stage.ts`) is what it says: tier 7, so the first outpost may
 * be taken; Coins for two outposts, a few carts and a plot; a home short of star crystal but digging
 * a little; the goods for an outpost clearing in open crates, whose belt brings them into a loading
 * dock built at its end once an outpost is held, and joined to a cart dock there.
 */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";
import { near } from "./near.ts";
import { outpostsYard, STAGED_BELT, STAGED_COINS, STAGED_GOODS } from "./outposts-stage.ts";
import { LAND, SITE } from "./routed.ts";
import { must } from "./yards.ts";

const CRYSTAL = F.item("crystal");

/** How many of a thing the yard's crates hold, and whether every crate is open. */
function inCrates(y: F.Yard): { held: Record<string, number>; open: boolean } {
  const held: Record<string, number> = {};
  let open = true;
  for (let i = 0; i < y.kind.length; i++) {
    if (y.kind[i] !== F.CRATE || (y.part[i] ?? 0) !== 0) continue;
    const r = F.holderOf(y, i);
    open &&= y.holders.open[r] !== 0;
    for (const [name] of STAGED_GOODS) held[name] = (held[name] ?? 0) + F.held(y.holders, r, F.item(name));
  }
  return { held, open };
}

describe("the yard for trying outposts", () => {
  it("is at tier 7 with Coins for outposts, carts and a plot, and may take the first outpost but not yet a second", () => {
    const y = outpostsYard();
    expect([y.open.tier, Math.floor(y.till / F.MILLI) >= STAGED_COINS]).toEqual([7, true]);
    // The Coins counted are the purse's and the till's: this yard's are all in its till.
    const coins = Math.floor(y.till / F.MILLI);
    expect(F.outpostRefusal(y, coins)).toBeNull();
    // Taking it pays the till into the purse and the price out of it: what is left pays a second
    // outpost's 150,000 too, and tier 7's commission is what that waits for.
    expect(F.takeOutpost(y, LAND, SITE, 0, F.outpostPrice(0)).ok).toBe(true);
    const left = coins - F.outpostPrice(0);
    expect(left).toBeGreaterThanOrEqual(F.outpostPrice(1));
    expect(F.outpostRefusal(y, left)?.code).toBe("not_yet");
  });

  it("digs a little star crystal of its own, short of what tier 7 wants", () => {
    const y = outpostsYard();
    const w = F.worthOf(y, LAND, CRYSTAL);
    expect(w.dig).toBeGreaterThan(0);
    expect(w.dig).toBeLessThan((w.want ?? 0) / 4);
  });

  it("holds an outpost clearing's goods in open crates, which reach a loading dock at the belt's end once it is joined", () => {
    const y = outpostsYard();
    const { held, open } = inCrates(y);
    expect([held, open]).toEqual([Object.fromEntries(STAGED_GOODS), true]);
    expect(F.takeOutpost(y, LAND, SITE, 0, F.outpostPrice(0)).ok).toBe(true);
    const dock = near(STAGED_BELT.to + 1, STAGED_BELT.row);
    must(y, { do: "build", kind: "loading", ...dock, dir: 0 });
    must(y, { do: "build", kind: "cartdock", x: 30, y: 18, dir: 0, site: SITE });
    const o = F.yardAt(y, SITE);
    if (o === null) throw new Error("no outpost");
    const ends = { from: null, load: F.at(y, dock.x, dock.y), to: SITE, drop: F.at(o, 30, 18) };
    expect(F.joinDocks(y, ends, 9_300)).toBeNull();
    for (let k = 0; k < 600; k++) F.step(y);
    const route = y.routes[0];
    expect(route === undefined ? 0 : F.ringSize(route, F.WAITING)).toBeGreaterThan(0);
  });
});
