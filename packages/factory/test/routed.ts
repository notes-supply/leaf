/**
 * A player with an outpost and a route, for the tests of routes and carts (`routes.test.ts`,
 * `cart-stands.test.ts`): an outpost's land of one plot, a resin gatherer handing into a loading dock
 * there, and at home a cart dock handing on, the two joined.
 */
import { expect } from "bun:test";

import * as F from "../src/index.ts";
import { must } from "./yards.ts";

export const SITE = 52_001;

/** An outpost's land: one plot of 48 by 36, the depot's place in the middle, resin to its west. */
function land(): F.Land {
  const [w, h] = [48, 36];
  const deposit = new Uint8Array(w * h).fill(F.NONE);
  for (let y = 16; y < 21; y++) for (let x = 18; x < 20; x++) deposit[y * w + x] = F.item("resin");
  const plots = [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }];
  const parts = {
    w,
    h,
    deposit,
    water: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
    plot: new Uint8Array(w * h),
    plots,
    depot: [24, 18] as const,
  };
  const text = F.landText(parts);
  const made = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!made) throw new Error("no land");
  return made;
}
export const LAND = land();

/**
 * A player past tier 4's commission with an outpost: a resin gatherer handing into a loading dock
 * there, and at home a cart dock handing onto a belt into a crate, the two joined by a route of
 * `length` road tiles. Says the player and the docks' tiles.
 */
export function player(length = 160, intoDepot = false) {
  const y = F.create({ seed: 3, tier: 5 });
  const o = F.addOutpost(y, LAND, SITE);
  must(y, { do: "build", kind: "gatherer", x: 19, y: 18, dir: 0, site: SITE });
  must(y, { do: "build", kind: "loading", x: 20, y: 18, dir: 0, site: SITE });
  const [dx, dz] = y.land.depot;
  // The cart dock hands into a crate, or straight into the depot's west side, which takes all.
  const [hx, hz] = intoDepot ? [dx - 2, dz] : [dx - 4, dz + 4];
  must(y, { do: "build", kind: "cartdock", x: hx, y: hz, dir: 0 });
  if (!intoDepot) must(y, { do: "build", kind: "crate", x: hx + 1, y: hz, dir: 0 });
  const ends = { from: SITE, load: F.at(o, 20, 18), to: null, drop: F.at(y, hx, hz) };
  expect(F.joinDocks(y, ends, length)).toBeNull();
  return { y, o, crate: F.at(y, hx + 1, hz), ends };
}
/** A player's first route. */
export const route = (y: F.Yard): F.Route => {
  const r = y.routes[0];
  if (!r) throw new Error("no route");
  return r;
};
/** Runs a yard on by a number of ticks. */
export const run = (y: F.Yard, ticks: number): void => {
  for (let k = 0; k < ticks; k++) F.step(y);
};
