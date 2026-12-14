/**
 * Cart routes between a member's own yards (`joinYards`, the command `join`): home to outpost, outpost
 * to home, outpost to outpost, each as long as the road Leaf told of between the two yards
 * (`Towns.between`), four for each outpost held, counted across them all. What a cart carries arrives
 * exactly, in the order it was taken, the far end free or blocked; a save read back mid-road runs on
 * as kept; a new length Leaf tells (a home moved) is taken at once, every cart as far round its round
 * as it was, nothing lost. Loads ride as any thing does, to an unpacker at home.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { LAND, SITE } from "./routed.ts";
import { give, must } from "./yards.ts";

const PLANK = F.item("plank");
const RESIN = F.item("resin");
/** Every land a player's yards stand on but the guild's, by id, for reading them back. */
const lands = (...more: F.Land[]): F.Lands => new Map([LAND, ...more].map((l) => [l.id ?? "", l]));

/** A player past tier 4 (with `every`, every goal done) with an outpost on `SITE` (on `land`), told roads of `length` between home and each outpost. */
function player(length = 500, land: F.Land = LAND, every = false): F.Yard {
  const y = F.create({ seed: 3, tier: every ? F.TIERS.length : 5 });
  if (every) {
    y.done = [...F.ALL_GOALS];
    F.reopen(y);
  }
  F.addOutpost(y, land, SITE);
  tell(y, length);
  return y;
}
/** Leaf tells the yard the roads between its home and each outpost, and between each two outposts, all `length` long. */
function tell(y: F.Yard, length: number): void {
  const sites = [null, ...y.outposts.map((o) => o.site)];
  const between = sites.flatMap((a, k) => sites.slice(k + 1).map((b) => ({ a, b, length })));
  y.towns = { ...y.towns, between };
}
/** Leaf tells the yard its roads are `length` long, and its routes take it. */
function retell(y: F.Yard, length: number): void {
  tell(y, length);
  F.relengthRoutes(y);
}
/** A route that is none, for reading one that may not be there. */
const NO_ROUTE = { id: -1, from: null, load: 0, to: null, drop: 0, length: 1, since: 0 };
/** What a ring of a route holds, in order. */
const ring = (r: F.Route, q: number): number[] =>
  Array.from(
    { length: F.ringSize(r, q) },
    (_, k) => r.rings[q * F.CART_HOLDS + (((r.heads[q] ?? 0) + k) % F.CART_HOLDS)] ?? 0,
  );
/** A route as its owner sees it at a tick: its name, length and carts, where each cart is, and what each ring holds in order (the order loads are given in too). */
const ridden =
  (tick: number) =>
  (r: F.Route): unknown[] => [
    r.id,
    r.length,
    r.carts,
    Array.from({ length: r.carts }, (_, c) => F.cartAt(r, c, tick)),
    // Every ring, and after the one arrived at the cart dock, the order loads are given in.
    Array.from({ length: F.ARRIVED + 2 }, (_, q) => ring(r, q)),
  ];
/** Ticks a route's round takes. */
const round = (q: F.Route): number => F.routeRound(q.length, q.carts);
/** Runs a yard on by a number of ticks. */
const run = (y: F.Yard, ticks: number): void => {
  for (let k = 0; k < ticks; k++) F.step(y);
};
/** Free tiles a piece of `kind` may stand on in a yard, reading it row by row from (`x0`, `z0`), `n` of them. */
function free(y: F.Yard, kind: F.Kind, n: number, x0 = 0, z0 = 0): [number, number][] {
  const out: [number, number][] = [];
  for (let z = z0; z < y.land.h && out.length < n; z += 2)
    for (let x = x0; x < y.land.w && out.length < n; x += 2)
      if (F.refusal(y, kind, x, z, Infinity) === null) out.push([x, z]);
  return out;
}
/** The yard of a site (null the home). */
const yardOf = (y: F.Yard, site: number | null): F.Yard => F.yardAt(y, site) ?? y;
/** A crate at (`x`, `z`) in the yard of `site`, facing east, holding `n` of `item`. */
function crate(y: F.Yard, site: number | null, x: number, z: number, item = PLANK, n = 0): number {
  must(y, { do: "build", kind: "crate", x, y: z, dir: 0, ...(site === null ? {} : { site }) });
  const at = yardOf(y, site);
  const r = F.holderOf(at, F.at(at, x, z));
  for (let k = 0; k < n; k++) F.put(at.holders, r, item);
  return r;
}
/** How many of `item` a holder has: held and finished. */
const holding = (y: F.Yard, r: number, item: number): number =>
  F.held(y.holders, r, item) + (y.holders.out[r] === item ? 1 + (y.holders.more[r] ?? 0) : 0);
/** Every `item` in a player's yards and on their routes, as the thing it is (a load as what it holds, where `item` is what it holds). */
function everywhere(y: F.Yard, item: number): number {
  const as = (n: number): number => (n === item ? 1 : F.loadHolds(n)?.thing === item ? (F.loadHolds(n)?.n ?? 0) : 0);
  let n = 0;
  for (const p of [y, ...y.outposts]) {
    for (let i = 0; i < p.kind.length; i++) n += as(p.item[i] ?? F.NONE);
    for (let r = 0; r < p.holders.size; r++) {
      for (const k of F.ALL_ITEMS) n += F.held(p.holders, r, k) * as(k);
      if (p.holders.out[r] !== F.NONE) n += (1 + (p.holders.more[r] ?? 0)) * as(p.holders.out[r] ?? F.NONE);
    }
  }
  for (const k of F.ALL_ITEMS) n += (y.depot[k] ?? 0) * as(k);
  for (const r of y.routes)
    for (let q = F.WAITING; q <= F.ARRIVED; q++)
      for (let k = 0; k < F.ringSize(r, q); k++)
        n += as(r.rings[q * F.CART_HOLDS + (((r.heads[q] ?? 0) + k) % F.CART_HOLDS)] ?? 0);
  return n;
}

/** The command that joins the loading dock at (`x`, `z`) in the yard of `from` to the cart dock at (`tx`, `ty`) in the yard of `to`. */
const join = (
  y: F.Yard,
  from: number | null,
  [x, z]: readonly [number, number],
  to: number | null,
  [tx, ty]: readonly [number, number],
) => {
  const before = [F.check(y), F.encode(y)];
  const did = give(y, { do: "join", x, y: z, to, tx, ty, ...(from === null ? {} : { site: from }) });
  if ("refused" in did) expect([F.check(y), F.encode(y)]).toEqual(before);
  return did;
};

describe("the command", () => {
  test("goes on the wire as it is read, and is refused, saying why, for anything it cannot join", () => {
    const y = player();
    const c = F.readCommand({ tick: y.tick, do: "join", x: 20, y: 10, to: null, tx: 5, ty: 6, site: SITE });
    expect(c).toMatchObject({ do: "join", x: 20, y: 10, to: null, drop: { x: 5, y: 6 }, site: SITE });
    expect(F.readCommand({ tick: 0, do: "join", x: 20, y: 10, to: "home", tx: 5, ty: 6 })).toBeNull();
    must(y, { do: "build", kind: "loading", x: 20, y: 10, dir: 0, site: SITE });
    const [dx, dz] = y.land.depot;
    must(y, { do: "build", kind: "cartdock", x: dx - 4, y: dz + 4, dir: 0 });
    const said = (r: ReturnType<typeof join>): string => ("refused" in r ? `${r.refused}: ${r.why}` : "joined");
    expect(said(join(y, SITE, [20, 10], 99, [dx - 4, dz + 4]))).toBe("cannot_join: You have no such yard");
    expect(said(join(y, SITE, [20, 10], SITE, [dx - 4, dz + 4]))).toBe("cannot_join: A route joins two of your yards");
    expect(said(join(y, SITE, [21, 10], null, [dx - 4, dz + 4]))).toBe("cannot_join: There is no loading dock there");
    expect(said(join(y, SITE, [20, 10], null, [dx - 5, dz + 4]))).toBe("cannot_join: There is no cart dock there");
    y.towns = { ...y.towns, between: [] };
    expect(said(join(y, SITE, [20, 10], null, [dx - 4, dz + 4]))).toBe("cannot_join: No road joins those two yards");
    tell(y, 500);
    expect(said(join(y, SITE, [20, 10], null, [dx - 4, dz + 4]))).toBe("joined");
    expect(y.routes.map((r) => [r.from, r.to, r.length])).toEqual([[SITE, null, 500]]);
    expect(said(join(y, SITE, [20, 10], null, [dx - 4, dz + 4]))).toBe("cannot_join: That dock has a route already");
  });

  test("eight routes for each outpost held, counted across all the player's yards: none at 0, 8 at 1, 24 at 3", () => {
    const home = F.create({ seed: 3, tier: 5 });
    expect(F.joinRefusal(home, { from: null, load: 0, to: SITE, drop: 0 })).toBe(
      "You may have 8 routes for each outpost you hold",
    );
    for (const outposts of [1, 3]) {
      const y = F.create({ seed: 3, tier: 5 });
      for (let k = 0; k < outposts; k++) F.addOutpost(y, LAND, SITE + k);
      tell(y, 500);
      const drops = free(y, F.CARTDOCK, 8 * outposts + 1, y.land.depot[0] - 12, y.land.depot[1] - 8);
      for (const [x, z] of drops) must(y, { do: "build", kind: "cartdock", x, y: z, dir: 0 });
      // Each outpost's loading docks, nine each: one more than its share.
      const loads = y.outposts.flatMap((o) =>
        free(o, F.LOADING, 9, 6, 6).map(([x, z]) => {
          must(y, { do: "build", kind: "loading", x, y: z, dir: 0, site: o.site ?? 0 });
          return [o.site, [x, z] as const] as const;
        }),
      );
      const said = loads.slice(0, drops.length).map(([site, at], k) => {
        const r = join(y, site, at, null, drops[k] ?? [0, 0]);
        return "refused" in r ? r.why : "joined";
      });
      expect(said.filter((w) => w === "joined").length).toBe(8 * outposts);
      expect(said.at(-1)).toBe("You may have 8 routes for each outpost you hold");
    }
  });
});

/**
 * A player with a crate of `n` of `item` handing into a loading dock in the yard of `from`, and in the
 * yard of `to` a cart dock handing into a crate (none with `blocked`), the two joined by the command.
 */
function joined(from: number | null, to: number | null, n: number, blocked = false, item = PLANK) {
  const y = player();
  const [dx, dz] = y.land.depot;
  const at = (site: number | null, tile: readonly [number, number]): readonly [number, number] =>
    site === null ? [dx - 8 + tile[0], dz - 6 + tile[1]] : [10 + tile[0], 8 + tile[1]];
  const [lx, lz] = at(from, [1, 0]);
  const [cx, cz] = at(to, [0, 4]);
  crate(y, from, lx - 1, lz, item, n);
  must(y, { do: "build", kind: "loading", x: lx, y: lz, dir: 0, ...(from === null ? {} : { site: from }) });
  must(y, { do: "build", kind: "cartdock", x: cx, y: cz, dir: 0, ...(to === null ? {} : { site: to }) });
  const sink = blocked ? -1 : crate(y, to, cx + 1, cz);
  const did = join(y, from, [lx, lz], to, [cx, cz]);
  if ("refused" in did) throw new Error(did.why);
  return { y, sink, drop: [cx, cz] as const };
}

describe("a route between two of the player's yards", () => {
  test.each([
    [SITE, null, "outpost to home"],
    [null, SITE, "home to outpost"],
  ] as const)("from %p to %p (%s): every plank taken arrives, exactly", (from, to) => {
    const { y, sink } = joined(from, to, 150);
    for (let t = 0; t < 6000; t++) {
      F.step(y);
      if (everywhere(y, PLANK) !== 150) throw new Error(`tick ${t}: ${everywhere(y, PLANK)} planks`);
    }
    expect(holding(yardOf(y, to), sink, PLANK)).toBe(150);
  });

  test("its far end blocked, carts keep their loads round trip after round trip; freed, all of it arrives", () => {
    const { y, drop } = joined(SITE, null, 150, true);
    for (let t = 0; t < 6000; t++) {
      F.step(y);
      if (everywhere(y, PLANK) !== 150) throw new Error(`tick ${t}: ${everywhere(y, PLANK)} planks`);
    }
    const r = y.routes[0];
    expect(r && F.ringSize(r, F.ARRIVED) > 0).toBe(true);
    const sink = crate(y, null, drop[0] + 1, drop[1]);
    run(y, 6000);
    expect([holding(y, sink, PLANK), everywhere(y, PLANK)]).toEqual([150, 150]);
  });

  test("kept and read back mid-road, it runs on as the one kept", () => {
    const { y } = joined(SITE, null, 150);
    const r = (): F.Route =>
      y.routes[0] ?? F.routeOf({ id: -1, from: null, load: 0, to: null, drop: 0, length: 1, since: 0 });
    for (let t = 0; t < 6000 && !(F.ringSize(r(), 1) > 0 && F.cartAt(r(), 0, y.tick).stand === null); t++) F.step(y);
    expect(F.ringSize(r(), 1)).toBeGreaterThan(0);
    const copy = F.decode(F.encode(y), lands());
    if (!copy) throw new Error("not read back");
    for (let t = 0; t < 3000; t++) {
      F.step(y);
      F.step(copy);
      if (F.check(y) !== F.check(copy)) throw new Error(`parted ${t} ticks after the read-back`);
    }
    expect(F.encode(copy)).toBe(F.encode(y));
  });

  test.each([1500, 120])(
    "Leaf tells a new length, %i, with carts on the road: each as far round its round, loads aboard, all of it arriving",
    (length) => {
      const { y, sink } = joined(SITE, null, 150);
      const r = (): F.Route =>
        y.routes[0] ?? F.routeOf({ id: -1, from: null, load: 0, to: null, drop: 0, length: 1, since: 0 });
      for (let t = 0; t < 6000 && !(F.ringSize(r(), 1) > 0 && F.cartAt(r(), 0, y.tick).stand === null); t++) F.step(y);
      const was = r();
      const at = (q: F.Route): number => ((((y.tick - q.since + q.phase) % round(q)) + round(q)) % round(q)) / round(q);
      const aboard = Array.from(was.rings);
      tell(y, length);
      F.relengthRoutes(y);
      const now = r();
      expect([now.id, now.length, Array.from(now.rings)]).toEqual([was.id, length, aboard]);
      expect(Math.abs(at(now) - at(was))).toBeLessThan(1 / round(now) + 1e-9);
      run(y, 12_000);
      expect([holding(y, sink, PLANK), everywhere(y, PLANK)]).toEqual([150, 150]);
    },
  );

  test.each([
    [500, 10_000],
    [10_000, 500],
  ])(
    "told %i, then %i 200 ticks after its carts begin: kept and read back mid-road, the same, it runs on as the one kept",
    (was, now) => {
      const { y } = joined(SITE, null, 150);
      retell(y, was);
      run(y, (y.routes[0]?.since ?? 0) + 200 - y.tick);
      expect(F.ringSize(y.routes[0] ?? F.routeOf(NO_ROUTE), 1)).toBeGreaterThan(0);
      retell(y, now);
      const copy = F.decode(F.encode(y), lands());
      if (!copy) throw new Error("not read back");
      expect(copy.routes.map(ridden(copy.tick))).toEqual(y.routes.map(ridden(y.tick)));
      for (let t = 0; t < 3000; t++) {
        F.step(y);
        F.step(copy);
        if (F.check(y) !== F.check(copy)) throw new Error(`parted ${t} ticks after the read-back`);
      }
      expect(F.encode(copy)).toBe(F.encode(y));
    },
  );

  test("told any length from 1 to 20,000, before, as or after its carts begin, it is kept and read back as it is", () => {
    const { y: joinedAt } = joined(SITE, null, 150);
    const since = joinedAt.routes[0]?.since ?? 0;
    const lengths = [...Array.from({ length: 200 }, (_, k) => 1 + k * 100), 99, 101, 19_999, 20_000];
    for (const after of [-1, 0, 1, 200, 2000]) {
      const y = F.decode(F.encode(joinedAt), lands());
      if (!y) throw new Error("not read back");
      run(y, since + after - y.tick);
      const text = F.encode(y);
      for (const length of lengths) {
        const told = F.decode(text, lands());
        if (!told) throw new Error("not read back");
        retell(told, length);
        const copy = F.decode(F.encode(told), lands());
        const kept = copy?.routes.map(ridden(copy.tick));
        if (JSON.stringify(kept) !== JSON.stringify(told.routes.map(ridden(told.tick))))
          throw new Error(`told ${length}, ${after} ticks after its carts begin: not kept as it is`);
      }
    }
  });

  test("a shortcut on opening leaves a route alone; a move before its carts begin changes only its length", () => {
    const { y } = joined(SITE, null, 150);
    const before = y.routes[0];
    const ctx = { now: y.at, player: { id: "p", guest: false }, seed: 1, room: 0, awards: [], postcards: {} };
    F.FACTORY.advance(y, { ...ctx, world: { names: [], ways: [], between: [{ a: SITE, b: null, length: 900 }] } });
    expect(y.routes[0]).toBe(before);
    expect(F.wayBetween(y, SITE, null)).toBe(900);
    F.relengthRoutes(y);
    expect([y.routes[0]?.length, y.routes[0]?.since]).toEqual([900, before?.since]);
    // Told nothing of the road, it keeps the length it has.
    F.FACTORY.advance(y, { ...ctx, world: { names: [], ways: [] } });
    expect(y.routes[0]?.length).toBe(900);
  });
});

describe("loads", () => {
  test("from a seam at an outpost, by cart to an unpacker at home: every resin of them reaches the depot", () => {
    const rich = new Uint8Array(LAND.w * LAND.h).fill(1);
    rich[18 * LAND.w + 19] = 20;
    const seam: F.Land = { ...LAND, rich };
    const y = player(400, seam, true);
    must(y, { do: "build", kind: "gatherer", x: 19, y: 18, dir: 0, site: SITE });
    must(y, { do: "build", kind: "loading", x: 20, y: 18, dir: 0, site: SITE });
    const [dx, dz] = y.land.depot;
    must(y, { do: "build", kind: "cartdock", x: dx - 6, y: dz, dir: 0 });
    must(y, { do: "build", kind: "unpacker", x: dx - 5, y: dz, dir: 0 });
    for (const x of [dx - 3, dx - 2]) must(y, { do: "build", kind: "belt", x, y: dz, dir: 0, grade: 9 });
    expect(F.litAt(y, F.at(y, dx - 5, dz))).toBe(true);
    const did = join(y, SITE, [20, 18], null, [dx - 6, dz]);
    if ("refused" in did) throw new Error(did.why);
    // A grade I gatherer finishes a load every 15 ticks, and nothing holds it up: every resin is in one, or unpacked.
    for (let t = 1; t <= 12_000; t++) {
      F.step(y);
      const owed = Math.floor(((F.PACE[1] ?? 0) * t) / (F.GATHER_WORK[RESIN] ?? 1)) * 20;
      if (everywhere(y, RESIN) !== owed) throw new Error(`tick ${t}: ${everywhere(y, RESIN)} resin, owed ${owed}`);
    }
    // Most of it has come home and been unpacked into the depot: all but what is on its way.
    expect(y.depot[RESIN] ?? 0).toBeGreaterThan(everywhere(y, RESIN) - 2 * F.CART_HOLDS * 20);
  });
});

describe("Undo and old saves", () => {
  test("joining keeps no entry and forgets none: Undo takes up the cart dock built before it, and its route ends", () => {
    const y = player();
    const [dx, dz] = y.land.depot;
    must(y, { id: "l1", do: "build", kind: "loading", x: 20, y: 10, dir: 0, site: SITE });
    must(y, { id: "c1", do: "build", kind: "cartdock", x: dx - 4, y: dz + 4, dir: 0 });
    const entries = y.history.length;
    must(y, { id: "j1", do: "join", x: 20, y: 10, site: SITE, to: null, tx: dx - 4, ty: dz + 4 });
    expect([y.history.length, y.routes.length]).toEqual([entries, 1]);
    must(y, { id: "u1", do: "undo", entry: "c1" });
    expect([y.kind[F.at(y, dx - 4, dz + 4)], y.routes.length]).toEqual([F.NONE, 0]);
  });

  test("a save that keeps no roads between yards reads as told none; roads told are shown a page and read back; any not whole read as none", () => {
    const y = player();
    const ctx = { now: y.at, player: { id: "p", guest: false }, seed: 1, room: 0, awards: [], postcards: {} };
    const text = F.FACTORY.view(y, ctx).yard;
    const shown: unknown = JSON.parse(text);
    const towns: unknown = typeof shown === "object" && shown !== null ? Reflect.get(shown, "towns") : null;
    expect(typeof towns === "object" && towns !== null ? Reflect.get(towns, "between") : null).toEqual([
      { a: null, b: SITE, length: 500 },
    ]);
    const kept = F.decode(text, lands());
    expect(kept?.towns.between).toEqual([{ a: null, b: SITE, length: 500 }]);
    const none = F.create({ seed: 3, tier: 5 });
    expect(F.decode(F.encode(none), lands())?.towns.between).toBeUndefined();
    const odd = text.replace(
      '"between":[{"a":null,"b":52001,"length":500}]',
      '"between":[{"a":null,"b":52001,"length":0.5}]',
    );
    expect(odd).not.toBe(text);
    expect(F.decode(odd, lands())?.towns.between).toBeUndefined();
    expect(F.wayBetween(y, SITE, null)).toBe(500);
  });
});
