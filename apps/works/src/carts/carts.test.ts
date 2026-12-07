/**
 * The carts on the roads (`carts.ts`): each where the rules say at Leaf's clock, to the right of its
 * way going its way, loaded out and empty back; two passing a cart's width apart; stepping by the
 * frames' own lengths, set to Leaf's clock again only once it has slipped; the nearest drawn first,
 * at most so many; a route's way held while a route needs it and given back after; placed leg by leg
 * (#465's table), within two tiles of the whole walk; on the legs the page holds alone, and on the
 * rest once their parts have come; none for a route whose legs Leaf has not sent.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { legsOf, pointAlong, routeLegs, routeWay } from "@sequoia-leaf/country";
import { CART_PACE, cartAtTime, oneWay, TICK_MS } from "@sequoia-leaf/factory";
import { readParcelId } from "@sequoia-leaf/land";

import { detourCountry, routeCountry } from "../../test/route-country.ts";
import { type Cart, Carts, CARTS_DRAWN, KEEP_RIGHT, SLIP_MS, WAYS_A_FRAME } from "./carts.ts";
import type { KnownRoute } from "./heard.ts";
import { forgetWays, waysHeld } from "./kept.ts";

afterEach(forgetWays);

const RC = routeCountry();
const PLAN = RC.region.layout;
/** The far town's site's route: its legs worked out on a plan holding every town's part, as Leaf does (the same country again, its far part added). */
const FAR = (() => {
  const whole = routeCountry();
  whole.addFar();
  return { legs: legsOf(whole.region.layout, RC.home, RC.far), ways: routeLegs(whole.region.layout, RC.home, RC.far) };
})();
/** Each route made here its own number, as Leaf numbers a player's routes. */
const made = { routes: 0 };
/** A route from the capital's site to the other town's (or `to`), of `carts` carts begun at Leaf's moment `since`, as Leaf's list says it. */
function route(carts: number, since = 1_000_000, to = RC.away): KnownRoute {
  const said = to === RC.far ? FAR.legs : legsOf(PLAN, RC.home, to);
  if (said === null) throw new Error("no legs");
  const length = said.legs[0] + said.legs[1] + said.legs[2];
  const n = made.routes++;
  return {
    owner: "Quillon",
    player: "q",
    dock: { site: RC.home, tile: n },
    route: n,
    from: RC.home,
    to,
    length,
    carts,
    since,
    legs: said.legs,
    towns: said.towns,
  };
}
/** A route between any two sites (`from`, `to`) of `carts` carts begun at Leaf's 0, its legs and towns worked out on `plan` (the whole country's where a part is not held here), as Leaf's list says it. */
function between(from: number, to: number, carts: number, plan = PLAN): KnownRoute {
  const said = legsOf(plan, from, to);
  if (said === null) throw new Error("no legs");
  const n = made.routes++;
  const length = said.legs[0] + said.legs[1] + said.legs[2];
  return { ...route(1), dock: { site: null, tile: n }, route: n, from, to, length, carts, since: 0, ...said };
}
/** A view of `tiles` tiles each way round a place of the country (in tiles), in the page's pixels. */
const round = (at: { readonly x: number; readonly y: number }, tiles: number) => ({
  x: (at.x - tiles) * 16,
  y: (at.y - tiles) * 16,
  w: 2 * tiles * 16,
  h: 2 * tiles * 16,
});

/** A view of the page over the whole country. */
const ALL = { x: 0, y: 0, w: 65_536 * 16, h: 65_536 * 16 };
const ME = { x: 0, y: 0 };

/** Where #465's table puts cart `c` at Leaf's moment `t`, on its leg's line, in the page's pixels (the origin's at the country's corner here). */
function onLine(r: KnownRoute, c: number, t: number): { x: number; y: number } {
  const ways = r.to === RC.far ? FAR.ways : routeLegs(PLAN, r.from, r.to);
  const [o, m, i] = r.legs ?? [0, 0, 0];
  const d = cartAtTime(r, c, t).along * r.length;
  const p =
    d < o
      ? pointAlong(ways?.out ?? [], d / o)
      : d <= o + m
        ? pointAlong(ways?.roads ?? [], (d - o) / m)
        : pointAlong(ways?.in ?? [], (d - o - m) / i);
  return { x: p.x * 16 + 8, y: p.y * 16 + 8 };
}

/** Where a cart stands and how: its place, whether it is loaded, and its wheels' moment. */
const sum = (k: Cart | undefined) => [k?.x, k?.y, k?.loaded, k?.moment];

const placed = (carts: Carts, r: KnownRoute, c: number): Cart => {
  const found = carts.shown.find((k) => k.route === r && k.c === c);
  if (found === undefined) throw new Error(`cart ${c} not placed`);
  return found;
};

describe("carts on the roads", () => {
  test("each where the rules say at Leaf's clock, to the right of its way going its way, loaded out and empty back", () => {
    const carts = new Carts(RC.region);
    const r = route(5);
    const t = 1_000_000 + 377_000;
    carts.step(1 / 60, [r], ALL, ME, t);
    expect(carts.shown).toHaveLength(5);
    for (let c = 0; c < 5; c++) {
      const k = placed(carts, r, c);
      const line = onLine(r, c, t);
      const [dx, dy] = [k.x - line.x, k.y - line.y];
      expect(Math.hypot(dx, dy)).toBeCloseTo(KEEP_RIGHT, 6);
      // To the right going its way: its heading turned a quarter clockwise on the page, where y grows down.
      const [hx, hy] = [Math.cos(k.head), Math.sin(k.head)];
      expect(-hy * dx + hx * dy).toBeCloseTo(KEEP_RIGHT, 6);
      expect(k.loaded).toBe(!cartAtTime(r, c, t).back);
    }
    expect(new Set(carts.shown.map((k) => k.loaded))).toEqual(new Set([true, false]));
  });

  test("before its carts begin (a route joined a moment ago) each stands where the rules put it as they begin, and at an end while it stands, its wheels still; from then they go", () => {
    const since = 1_000_000;
    const r = route(2, since);
    const at = (t: number): readonly Cart[] => {
      const carts = new Carts(RC.region);
      carts.step(1 / 60, [r], ALL, ME, t);
      return [placed(carts, r, 0), placed(carts, r, 1)];
    };
    const start = at(since);
    for (const t of [since - 170_000, since - 60_000, since - 1_000])
      for (const c of [0, 1]) expect(sum(at(t)[c])).toEqual(sum(start[c]));
    // The first at the loading dock, about to leave loaded; the second at the far end, about to come back.
    expect([start[0]?.loaded, start[1]?.loaded]).toEqual([true, false]);
    // From the start they go.
    const later = at(since + 30_000);
    expect(sum(later[0])).not.toEqual(sum(start[0]));
    // Standing at the far end (the rules' stand, 5 s), it stays put, its wheels still.
    const way = oneWay(r.length) * TICK_MS;
    const stood = [0, 1_000, 4_000].map((ms) => JSON.stringify(sum(at(since + way + ms)[0])));
    expect(new Set(stood).size).toBe(1);
  });

  test("at a rung that draws no cart (the Country rung) none is placed, and they are placed again where one is", () => {
    const carts = new Carts(RC.region);
    const r = route(5);
    const t = 1_000_000 + 377_000;
    // Placed at a rung that draws them; then at one that draws none, none placed or looked at, those of before let go.
    carts.step(1 / 60, [r], ALL, ME, t);
    expect([carts.shown.length, carts.looked]).toEqual([5, 5]);
    carts.step(1 / 60, [r], ALL, ME, t, false);
    expect([carts.shown.length, carts.looked]).toEqual([0, 0]);
    carts.step(1 / 60, [r], ALL, ME, t);
    expect(carts.shown).toHaveLength(5);
  });

  test("a route whose roads go out of its towns' reach (by a third town far off) has its carts placed where its roads are in view", () => {
    const D = detourCountry();
    const said = legsOf(D.region.layout, D.from, D.to);
    if (said === null) throw new Error("no legs");
    const length = said.legs[0] + said.legs[1] + said.legs[2];
    const r: KnownRoute = {
      owner: "Quillon",
      player: "q",
      dock: { site: D.from, tile: 0 },
      route: 0,
      from: D.from,
      to: D.to,
      length,
      carts: 400,
      since: 0,
      legs: said.legs,
      towns: said.towns,
    };
    // A view round the far town's square, well out of both ends' reach (a road leg of 75,000 tiles: 400 carts, a few in 4,000 tiles).
    const [ends, at] = [D.region.layout.towns[said.towns[0]], D.via];
    if (ends === undefined) throw new Error("no town");
    expect(Math.hypot(at.x - ends.x, at.y - ends.y)).toBeGreaterThan(ends.home + 2 * 200);
    const view = { x: (at.x - 2000) * 16, y: (at.y - 2000) * 16, w: 4000 * 16, h: 4000 * 16 };
    const carts = new Carts(D.region);
    for (let k = 0; k < 4; k++) carts.step(1 / 60, [r], view, { x: at.x * 16, y: at.y * 16 }, 3_600_000);
    expect(carts.shown.length).toBeGreaterThan(0);
  });

  test("two passing on a road are a cart's width apart, one loaded and one empty", () => {
    const carts = new Carts(RC.region);
    const r = route(2);
    // Cart 1 is half a round behind cart 0: as cart 0 is half way out, cart 1 is half way back.
    const halfWay = Math.ceil((r.length * 10) / CART_PACE) / 2;
    const t = 1_000_000 + halfWay * 100;
    carts.step(1 / 60, [r], ALL, ME, t);
    const [out, back] = [placed(carts, r, 0), placed(carts, r, 1)];
    expect([out.loaded, back.loaded]).toEqual([true, false]);
    expect(Math.hypot(out.x - back.x, out.y - back.y)).toBeCloseTo(2 * KEEP_RIGHT, 3);
    expect(2 * KEEP_RIGHT).toBeGreaterThanOrEqual(24);
  });

  test("steps as evenly as the frames, whatever Leaf's clock jitters; set to it again once it has slipped", () => {
    const carts = new Carts(RC.region);
    const r = route(1);
    const start = 1_000_000 + 60_000;
    const steps: number[] = [];
    let last: { x: number; y: number } | null = null;
    for (let f = 0; f < 120; f++) {
      const jitter = ((f * 7919) % 41) - 20;
      carts.step(1 / 60, [r], ALL, ME, start + (f * 1000) / 60 + jitter);
      const k = placed(carts, r, 0);
      if (last !== null) steps.push(Math.hypot(k.x - last.x, k.y - last.y));
      last = { x: k.x, y: k.y };
    }
    const pace = (CART_PACE * 16) / 60;
    for (const s of steps.slice(1)) expect(Math.abs(s - pace)).toBeLessThan(0.05);
    // A page asleep for a minute: its clock is Leaf's again, and the cart where the rules say.
    const woke = start + 120_000;
    carts.step(1 / 60, [r], ALL, ME, woke);
    expect(carts.clock).toBe(woke);
    expect(Math.abs((carts.clock ?? 0) - woke)).toBeLessThanOrEqual(SLIP_MS);
  });

  test("the nearest you are drawn first, at most so many; the furthest are dropped", () => {
    const carts = new Carts(RC.region);
    const r = route(60);
    const me = onLine(r, 17, 1_500_000);
    carts.step(1 / 60, [r], ALL, me, 1_500_000);
    expect(carts.shown).toHaveLength(60);
    const fars = carts.shown.map((k) => k.far);
    expect(fars).toEqual(fars.toSorted((a, b) => a - b));
    expect(carts.shown[0]?.c).toBe(17);
    expect(carts.drawnNow()).toHaveLength(CARTS_DRAWN);
  });

  test("only the carts near the view are placed", () => {
    const carts = new Carts(RC.region);
    const r = route(60);
    const at = onLine(r, 9, 1_500_000);
    carts.step(1 / 60, [r], { x: at.x - 400, y: at.y - 300, w: 800, h: 600 }, at, 1_500_000);
    expect(carts.shown.map((k) => k.c)).toContain(9);
    expect(carts.shown.length).toBeLessThan(5);
  });

  test("a route's way is held while a route needs it, once for two over the same sites, and given back after", () => {
    const carts = new Carts(RC.region);
    const [a, b] = [route(3), route(4, 2_000_000)];
    carts.step(1 / 60, [a, b], ALL, ME, 2_500_000);
    expect(waysHeld()).toEqual({ held: 1, ways: 1 });
    carts.step(1 / 60, [b], ALL, ME, 2_500_000);
    expect(waysHeld()).toEqual({ held: 1, ways: 1 });
    expect(carts.shown).toHaveLength(4);
    carts.step(1 / 60, [], ALL, ME, 2_500_000);
    expect(waysHeld()).toEqual({ held: 0, ways: 0 });
  });

  test("placed leg by leg, a cart is within two tiles of the whole walk", () => {
    const carts = new Carts(RC.region);
    const r = route(60);
    const whole = routeWay(PLAN, r.from, r.to) ?? [];
    for (const t of [1_000_000, 1_090_000, 1_333_000, 1_500_000]) {
      carts.step(1 / 60, [r], ALL, ME, t);
      for (const k of carts.shown) {
        const p = pointAlong(whole, cartAtTime(r, k.c, t).along);
        expect(Math.hypot(k.x - (p.x * 16 + 8), k.y - (p.y * 16 + 8))).toBeLessThan(2 * 16 + KEEP_RIGHT);
      }
    }
  });

  test("many routes heard at once are worked out a few a frame, not all in one", () => {
    const carts = new Carts(RC.region);
    const there = route(5);
    const back = {
      ...there,
      from: there.to,
      to: there.from,
      towns: [there.towns?.[1] ?? 0, there.towns?.[0] ?? 0] as const,
    };
    const far = route(5, 1_000_000, RC.far);
    carts.step(1 / 60, [there, back, far], ALL, ME, 1_200_000);
    expect(waysHeld()).toEqual({ held: 3, ways: WAYS_A_FRAME });
    carts.step(1 / 60, [there, back, far], ALL, ME, 1_200_000);
    expect(waysHeld()).toEqual({ held: 3, ways: 3 });
  });

  test("a route Leaf has sent no legs for yet (yours, made this frame) is worked out from the plan, as Leaf does; one the plan cannot give has none drawn", () => {
    const carts = new Carts(RC.region);
    const sent = route(5);
    const yours = { ...sent, legs: null, towns: null };
    carts.step(1 / 60, [yours], ALL, ME, 1_200_000);
    carts.step(1 / 60, [yours], ALL, ME, 1_200_000);
    expect(carts.shown.length).toBeGreaterThan(0);
    const worked = carts.shown[0]?.route;
    expect([worked?.legs, worked?.towns]).toEqual([sent.legs, sent.towns]);
    // To the far town, whose part the page does not hold: the plan cannot give its legs yet.
    const far = new Carts(RC.region);
    far.step(1 / 60, [{ ...route(5, 1_000_000, RC.far), legs: null, towns: null }], ALL, ME, 1_200_000);
    expect(far.shown).toHaveLength(0);
  });

  test("a leg toward a town the page does not hold, its town's reach in view, has that town's part asked for; out of view, not", () => {
    const asked: number[] = [];
    // A country of its own: its far town's part comes in this test.
    const rc = routeCountry();
    const carts = new Carts(rc.region);
    carts.wantTown = (t) => void asked.push(t);
    const r = route(5, 1_000_000, RC.far);
    const farTown = r.towns?.[1] ?? -1;
    // A view far from both towns: nothing worked out, nothing asked.
    carts.step(1 / 60, [r], { x: 0, y: 0, w: 1600, h: 900 }, ME, 1_200_000);
    expect([asked, waysHeld().ways]).toEqual([[], 0]);
    // The whole country in view: its in leg's town asked for, once a frame it is missing.
    carts.step(1 / 60, [r], ALL, ME, 1_200_000);
    expect(asked).toContain(farTown);
    // Once it has come, nothing more is asked.
    rc.addFar();
    carts.came();
    const before = asked.length;
    carts.step(1 / 60, [r], ALL, ME, 1_200_000);
    carts.step(1 / 60, [r], ALL, ME, 1_200_000);
    expect(asked.length).toBe(before);
  });

  test("a home on a second-kind site beyond its town's home sites' reach, a view at its door: its carts are placed there", () => {
    // The capital's second-kind sites meeting the capital and the other town, each further from its town's square than its home sites reach.
    for (const second of [RC.seconds.capital, RC.seconds.away]) {
      const door = readParcelId(second);
      const town = PLAN.towns[legsOf(PLAN, second, RC.home)?.towns[0] ?? -1];
      if (town === undefined) throw new Error("no town");
      expect(Math.max(Math.abs(door.x - town.x), Math.abs(door.y - town.y))).toBeGreaterThan(town.home + 1_000);
      const r = between(second, RC.home, 600);
      const carts = new Carts(RC.region);
      for (let f = 0; f < 3; f++)
        carts.step(1 / 60, [r], round(door, 100), { x: door.x * 16, y: door.y * 16 }, 3_600_000);
      expect(carts.shown.length).toBeGreaterThan(0);
    }
  });

  test("a leg toward a town the page does not hold, into a second-kind site beyond that town's home sites' reach, in view: that town's part is asked for", () => {
    const asked: number[] = [];
    // The second-kind site meeting the third town, whose part this page does not hold: its legs as Leaf sends them, from the whole country.
    const whole = routeCountry();
    whole.addFar();
    const r = between(RC.seconds.far, RC.home, 600, whole.region.layout);
    const carts = new Carts(routeCountry().region);
    carts.wantTown = (t) => void asked.push(t);
    const door = readParcelId(RC.seconds.far);
    carts.step(1 / 60, [r], round(door, 100), ME, 3_600_000);
    expect(asked).toContain(r.towns?.[0] ?? -1);
  });

  test("a press on a cart finds it", () => {
    const carts = new Carts(RC.region);
    const r = route(5);
    carts.step(1 / 60, [r], ALL, ME, 1_400_000);
    const k = placed(carts, r, 2);
    expect(carts.at({ x: k.x + 3, y: k.y - 10 })?.c).toBe(2);
    expect(carts.at({ x: k.x + 200, y: k.y + 200 })).toBeNull();
  });
  test("to a far town whose part has not come: carts out of town and on the roads, none in its lanes; all once it has come", () => {
    const carts = new Carts(RC.region);
    const r = route(60, 1_000_000, RC.far);
    const [o, m] = r.legs ?? [0, 0, 0];
    const inFarAt = (c: number, at: number): boolean => cartAtTime(r, c, at).along * r.length > o + m;
    // A moment with a cart in the far town's lanes: the in leg is a short end of a long route.
    let t = 1_000_000;
    while (!Array.from({ length: 60 }, (_, c) => inFarAt(c, t)).some(Boolean)) t += 500;
    const inFar = (c: number): boolean => inFarAt(c, t);
    carts.step(1 / 60, [r], ALL, ME, t);
    const lanes = Array.from({ length: 60 }, (_, c) => c).filter(inFar);
    expect(lanes.length).toBeGreaterThan(0);
    expect(carts.shown).toHaveLength(60 - lanes.length);
    for (const k of carts.shown) {
      expect(inFar(k.c)).toBe(false);
      const line = onLine(r, k.c, t);
      expect(Math.hypot(k.x - line.x, k.y - line.y)).toBeCloseTo(KEEP_RIGHT, 6);
    }
    RC.addFar();
    carts.step(1 / 60, [r], ALL, ME, t);
    expect(carts.shown).toHaveLength(60 - lanes.length);
    carts.came();
    carts.step(1 / 60, [r], ALL, ME, t);
    expect(carts.shown).toHaveLength(60);
  });
});
