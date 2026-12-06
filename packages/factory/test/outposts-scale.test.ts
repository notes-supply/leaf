/**
 * What a state of several yards costs (`src/outposts.ts`): four large yards as one player's, a home
 * and three outposts ticked together, against the same four ticked each alone. A tick of the four is
 * the four yards' ticks and the clock's once, and what they hold is theirs, the player's once.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { staged } from "./yards.ts";

/**
 * The median time of a tick of each yard, over `rounds` runs of `ticks` ticks each, the yards taken in
 * turn every round so that what the machine is doing meanwhile falls on all of them alike; after one
 * round to warm up.
 */
function tickMs(yards: readonly F.Yard[], rounds = 21, ticks = 100): number[] {
  const times = yards.map((): number[] => []);
  for (let round = 0; round <= rounds; round++)
    yards.forEach((y, k) => {
      const began = performance.now();
      for (let t = 0; t < ticks; t++) F.step(y);
      if (round > 0) times[k]?.push((performance.now() - began) / ticks);
    });
  return times.map((t) => t.toSorted((a, b) => a - b)[Math.floor(t.length / 2)] ?? 0);
}

/** The large staged yard read back afresh: the same yard, its own arrays. */
const large = staged("large");
const fresh = (): F.Yard => {
  const y = F.decode(F.encode(large), large.land);
  if (!y) throw new Error("the large yard does not read back");
  return y;
};

/** Four large yards as one player's: a home and, as outposts, three more yards' places. */
function together(): F.Yard {
  const home = fresh();
  for (const site of [1, 2, 3]) {
    const own: Partial<F.Yard> = { ...fresh() };
    // An outpost holds only its place: what is the player's is the home's.
    for (const k of F.SHARED) Reflect.deleteProperty(own, k);
    F.outpostOf(home, { ...emptyOf(own), site });
  }
  return home;
}
/** A place as `outpostOf` takes it, from a yard's own fields with the player's taken out. */
const emptyOf = (own: Partial<F.Yard>): Omit<F.YardPlace, "home" | "outposts"> => ({
  ...F.emptyPlace(large.land),
  ...own,
});

describe("a state of four large yards", () => {
  test("ticks in about the time of the four alone, and holds what they hold but the player's things once", () => {
    const alone = [fresh(), fresh(), fresh(), fresh()];
    const four = together();
    const [both = 0, ...each] = tickMs([four, ...alone]);
    const sum = each.reduce((a, b) => a + b, 0);
    const held = { four: F.bytesHeld(four), alone: alone.reduce((n, y) => n + F.bytesHeld(y), 0) };
    console.log(
      `a tick: the four together ${both.toFixed(3)} ms, alone ${each.map((t) => t.toFixed(3)).join(" + ")} = ${sum.toFixed(3)} ms; ` +
        `held: together ${(held.four / 1024).toFixed(0)} KB, alone ${(held.alone / 1024).toFixed(0)} KB`,
    );
    // Loose: a shared machine's load falls unevenly even taken in turn. The numbers are printed.
    expect(both).toBeLessThan(sum * 1.5);
    expect(held.four).toBeLessThanOrEqual(held.alone);
    expect(four.outposts.map((o) => o.kind.filter((k) => k !== F.NONE).length)).toEqual(
      alone.slice(1).map((y) => y.kind.filter((k) => k !== F.NONE).length),
    );
  }, 120_000);

  test("with twelve routes and 240 carts between them ticks in about the same time, and is kept and stilled small", () => {
    const plain = together();
    const routed = withRoutes(together());
    const [without = 0, withThem = 0] = tickMs([plain, routed]);
    const kept = F.encode(routed);
    const still = JSON.stringify(F.FACTORY.still?.(routed) ?? null);
    console.log(
      `twelve routes: a tick ${withThem.toFixed(3)} ms against ${without.toFixed(3)} ms without; ` +
        `kept ${kept.length} B (${gz(kept)} B gzipped) against ${F.encode(plain).length} B; still ${still.length} B (${gz(still)} B gzipped)`,
    );
    expect(routed.routes.length).toBe(12);
    // Leaf's budget: the median tick under 2 ms, the kept text under 56 KB.
    expect(withThem).toBeLessThan(2);
    expect(kept.length).toBeLessThan(56 * 1024);
  }, 120_000);
});

/** A text's size gzipped. */
const gz = (t: string): number => Bun.gzipSync(new TextEncoder().encode(t)).length;

/** Free tiles of a yard's owned plots, nothing on or under them, three apart. */
const freeTiles = (y: F.Yard): number[] =>
  Array.from(y.kind.keys()).filter((i) => {
    const [x, z] = [i % y.land.w, Math.floor(i / y.land.w)];
    const plot = y.land.plot[i] ?? F.NONE;
    return (
      x % 3 === 0 &&
      z % 3 === 0 &&
      y.kind[i] === F.NONE &&
      y.land.deposit[i] === F.NONE &&
      y.land.water[i] === 0 &&
      y.plots.some((p) => p === plot)
    );
  });

/** A home and three outposts joined by twelve routes, four from each outpost home, each with 20 carts and a cartload waiting. */
function withRoutes(home: F.Yard): F.Yard {
  home.done = [...new Set([...home.done, ...F.create({ tier: 5 }).done])];
  F.reopen(home);
  const at = freeTiles(home);
  home.outposts.forEach((o, k) => {
    const theirs = freeTiles(o);
    for (let r = 0; r < 4; r++) {
      const [load, drop] = [theirs[r] ?? 0, at[k * 4 + r] ?? 0];
      const site = o.site;
      const [lx, lz, dx, dz] = [
        load % o.land.w,
        Math.floor(load / o.land.w),
        drop % home.land.w,
        Math.floor(drop / home.land.w),
      ];
      for (const c of [
        { do: "build", kind: "loading", x: lx, y: lz, dir: 0, site },
        { do: "build", kind: "cartdock", x: dx, y: dz, dir: 0 },
      ]) {
        const command = F.readCommand({ ...c, tick: home.tick });
        if (command === null || "refused" in F.play(home, command)) throw new Error("a dock is refused");
      }
      const why = F.joinDocks(home, { from: site, load, to: null, drop }, 9_000 + 10_000 * r);
      if (why !== null) throw new Error(why);
    }
  });
  for (const r of home.routes) {
    r.carts = 20;
    while (F.ringSize(r, F.WAITING) < F.CART_HOLDS) F.push(r, F.WAITING, F.item("plank"));
  }
  return home;
}
