/**
 * Being somebody in the country, on the test country (`test/country.ts`: seed 15, its towns, three
 * roads laid by hand, one over the river on a bridge and one through shallows on a ford): what is
 * solid there, a way over the river by its bridge, a far tap by the roads, a search that names its
 * squares right across the country, and the trap driven at full pace never passing into what is
 * solid, kept on its road's line, and driven by itself round stops and to one behind it.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { PIXEL_UNITS } from "@sequoia-leaf/core";
import { type Place, type Solid, unsound } from "@sequoia-leaf/factory";
import type { CountryLive, Mode } from "@sequoia-leaf/kit/country.ts";
import type { Step } from "@sequoia-leaf/kit/realtime.ts";
import { EDGE, IN_THE_WAY, roadsOf, THINGS, WATER } from "@sequoia-leaf/land";

import { GROUNDS, testCountry } from "../../test/country.ts";
import { standingIn } from "../art/country/standing.ts";
import { fromCountry, runAt, toCountry } from "../origin.ts";
import { Abroad, CANNOT } from "./abroad.ts";
import { DRIVE } from "./feel.ts";
import { regionLines } from "./lines.ts";
import { COUNTRY_MOST } from "./route.ts";
import { CountrySolid } from "./solid.ts";
import { Trap } from "./trap.ts";
import { findWay } from "./way.ts";

const region = testCountry();
const { land } = region;
/** A tile's middle in the country's pixels. */
const tile = (tx: number, ty: number): Place => ({ x: tx * 16 + 8, y: ty * 16 + 8 });
/** The test country's bridge, laid along row 33,052 over the river, and the river's banks south of it. */
const BRIDGE_ROW = 33_052;
const WEST_BANK = tile(32_760, 33_062);
const EAST_BANK = tile(32_850, 33_062);

afterEach(() => runAt({ x: 0, y: 0 }));

/** Steps a frame at a time at 60 a second until `done` or `most` seconds; gives back the seconds taken. */
function run(step: (dt: number) => void, done: () => boolean, most: number): number {
  let t = 0;
  for (; t < most && !done(); t += 1 / 60) step(1 / 60);
  return t;
}

describe("what is solid in the country", () => {
  const solid = new CountrySolid(region);
  test("deep water and a rock face are; shallows, a ford and a bridge are walked on; off the country is the edge", () => {
    const water = { x: GROUNDS.water.x + 64, y: GROUNDS.water.y + 48 };
    expect(land.at(water.x >> 4, water.y >> 4)).toBe(land.parts.water);
    expect(solid.at(water.x, water.y)).toBe(WATER);
    const shallows = { x: GROUNDS.shallows.x + 8, y: GROUNDS.shallows.y + 8 };
    expect(land.at(shallows.x >> 4, shallows.y >> 4)).toBe(land.parts.shallows);
    expect(solid.at(shallows.x, shallows.y)).toBeNull();
    const ford = tile(29_880, 29_234);
    expect(solid.at(ford.x, ford.y)).toBeNull();
    const bridge = tile(32_800, BRIDGE_ROW);
    expect(solid.at(bridge.x, bridge.y)).toBeNull();
    expect(solid.at(bridge.x, bridge.y + 4 * 16)).toBe(WATER);
    const face = facesNear(GROUNDS.face);
    expect(solid.at(face.x, face.y)).toBe(IN_THE_WAY);
    expect(solid.at(-1, 100)).toBe(EDGE);
  });

  test("a trunk is solid at its foot, a house along its front, and a town's gnome, which the page does not draw, is not", () => {
    const box = { x: GROUNDS.trees.x, y: GROUNDS.trees.y, w: 128, h: 96 };
    const tree = standingIn(region, box).things.find((s) => s.list === "broad" || s.list === "pines");
    if (tree === undefined) throw new Error("no tree in the wood");
    expect(solid.at(tree.x, tree.y - 1)).toBe(IN_THE_WAY);
    expect(solid.at(tree.x + 6, tree.y - 1)).not.toBe(IN_THE_WAY);
    const house = region.layout.props.find((p) => p.is === "house");
    const gnome = region.layout.props.find((p) => p.is === "gnome");
    if (house === undefined || gnome === undefined) throw new Error("no house or gnome in the capital");
    expect(solid.at(house.x * 16 - 17, house.y * 16 - 1)).toBe(IN_THE_WAY);
    expect(solid.at(house.x * 16, house.y * 16 + 1)).toBeNull();
    expect(solid.at(gnome.x * 16, gnome.y * 16 - 1)).toBeNull();
  });

  test("every pixel of every town thing's foot is solid, where another's foot shares its tile too (the crates at 31,805.5, 18,611.5)", () => {
    const open: string[] = [];
    for (const p of region.layout.props) {
      if (p.is === "gnome") continue;
      const [wide, deep] = THINGS[p.is].foot;
      const [fx, fy] = [Math.round(p.x * 16), Math.round(p.y * 16)];
      for (let y = fy - deep; y < fy; y++)
        for (let x = Math.round(fx - wide / 2); x < Math.round(fx + wide / 2); x++)
          if (solid.at(x + 0.5, y + 0.5) === null) open.push(`${p.is} at ${p.x}, ${p.y}: ${x}, ${y}`);
    }
    expect(region.layout.props.some((p) => p.is === "crates" && p.x === 31_805.5 && p.y === 18_611.5)).toBe(true);
    expect(open.slice(0, 5)).toEqual([]);
  });

  test("is asked in the page's places: the running yard's corner moves, and so does what is solid under them", () => {
    const water = { x: GROUNDS.water.x + 64, y: GROUNDS.water.y + 48 };
    const v = solid.version();
    runAt({ x: water.x + 3000, y: water.y + 2000 });
    expect(solid.version()).toBeGreaterThan(v);
    const at = fromCountry(water.x, water.y);
    expect(at.x).toBeLessThan(0);
    expect(solid.at(at.x, at.y)).toBe(WATER);
  });
});

/** A rock face's tile near a place of the country, its middle in the country's pixels. */
function facesNear(at: Place): Place {
  for (let ty = at.y >> 4; ty < (at.y >> 4) + 6; ty++)
    for (let tx = at.x >> 4; tx < (at.x >> 4) + 8; tx++) if (land.at(tx, ty) === land.parts.face) return tile(tx, ty);
  throw new Error("no rock face there");
}

describe("a way in the country", () => {
  test("names its squares right across the country: a way round a wall far from the corner stays by it", () => {
    // A wall a tile thick across the way, with a gap at its south end, 65,536 squares and more from the corner.
    const [x0, y0] = [65_536 * 8 + 4000, 3 * 8];
    const wall: Solid = {
      version: () => 0,
      at: (x, y) => (x >= x0 + 64 && x < x0 + 80 && y < y0 + 200 ? IN_THE_WAY : null),
    };
    const way = findWay(wall, { x: x0, y: y0 + 40 }, { x: x0 + 160, y: y0 + 40 }, COUNTRY_MOST);
    expect(way.whole).toBe(true);
    for (const p of way.points) expect(Math.abs(p.x - x0) + Math.abs(p.y - y0)).toBeLessThan(600);
    expect(Math.max(...way.points.map((p) => p.y))).toBeGreaterThanOrEqual(y0 + 200);
  });

  test("a tap over the river is walked over its bridge, never through the water", () => {
    // The page's places are a yard's, its corner away to the north-west: the country's are turned through `origin.ts`.
    runAt({ x: WEST_BANK.x - 900, y: WEST_BANK.y - 700 });
    const solid = new CountrySolid(region);
    const me = new Abroad(region, solid, fromCountry(WEST_BANK.x, WEST_BANK.y));
    const to = fromCountry(EAST_BANK.x, EAST_BANK.y);
    expect(me.tap(to)).toBe(true);
    const rows = new Set<number>();
    const took = run(
      (dt) => {
        me.step(dt);
        const c = me.figure;
        expect(unsound(solid, c.x, c.y)).toBeNull();
        const at = toCountry(c.x, c.y);
        if (Math.floor(at.x / 16) === 32_800) rows.add(Math.floor(at.y / 16));
      },
      () => !me.figure.going,
      30,
    );
    expect(Math.hypot(me.place.x - to.x, me.place.y - to.y)).toBeLessThan(4);
    // Over the river's middle it was only ever on the bridge's road.
    expect(rows.size).toBeGreaterThan(0);
    for (const row of rows) expect(land.at(32_800, row)).toBe(land.parts.road);
    expect(rows.has(BRIDGE_ROW - 3) || rows.has(BRIDGE_ROW + 3)).toBe(false);
    expect(took).toBeLessThan(30);
  });

  test("a tap far over the river, past where a search reaches, goes by the roads and over the bridge", () => {
    const solid = new CountrySolid(region);
    const [from, to] = [tile(32_730, 33_120), tile(32_860, 33_110)];
    expect(findWay(solid, from, to, COUNTRY_MOST).whole).toBe(false);
    const me = new Abroad(region, solid, from);
    expect(me.tap(to)).toBe(true);
    let crossed = false;
    run(
      (dt) => {
        me.step(dt);
        const c = me.figure;
        expect(unsound(solid, c.x, c.y)).toBeNull();
        if (Math.floor(c.x / 16) === 32_800) crossed ||= Math.floor(c.y / 16) === BRIDGE_ROW;
      },
      () => !me.figure.going,
      120,
    );
    expect(crossed).toBe(true);
    expect(Math.hypot(me.place.x - to.x, me.place.y - to.y)).toBeLessThan(4);
  });
});

describe("the trap", () => {
  const solid = new CountrySolid(region);
  const road = roadsOf(region);
  const lines = regionLines(region);

  test("driven along a road by one key goes the road's pace, kept on its line, and never passes into what is solid", () => {
    const t = new Trap(tile(32_744, BRIDGE_ROW).x, tile(32_744, BRIDGE_ROW).y, 0, lines);
    t.steer(1, 0);
    let top = 0;
    run(
      (dt) => {
        t.step(dt, solid, road);
        top = Math.max(top, t.speed);
        expect(unsound(solid, t.x, t.y)).toBeNull();
      },
      () => t.x > 32_878 * 16,
      10,
    );
    expect(top).toBeGreaterThan(DRIVE.road * 0.97);
    expect(top).toBeLessThan(DRIVE.road * 1.01);
    expect(Math.floor(t.y / 16)).toBe(BRIDGE_ROW);
  });

  test("at full pace, steered off the bridge into the river, it stops at the water with a bump and never goes in", () => {
    const bumps = { n: 0 };
    const start = tile(32_744, BRIDGE_ROW);
    const t = new Trap(start.x, start.y, 0, lines, () => void bumps.n++);
    t.steer(1, 0);
    run(
      (dt) => t.step(dt, solid, road),
      () => t.speed >= DRIVE.road * 0.97 && t.x > 32_790 * 16,
      5,
    );
    t.steer(0, 1);
    run(
      (dt) => {
        t.step(dt, solid, road);
        expect(unsound(solid, t.x, t.y)).toBeNull();
      },
      () => false,
      3,
    );
    expect(bumps.n).toBe(1);
    expect(t.speed).toBe(0);
    expect(land.at(Math.floor(t.x / 16), Math.floor(t.y / 16))).toBe(land.parts.road);
  });

  test("driven by itself along stops that zigzag, it rounds each at speed, never circling one, and draws up at the last", () => {
    const at = { x: GROUNDS.grass.x + 8, y: GROUNDS.grass.y + 40 };
    const stops = [1, 2, 3, 4, 5, 6].map((k) => ({ x: at.x + k * 160, y: at.y + (k % 2) * 60 }));
    const t = new Trap(at.x, at.y, 0, lines);
    expect(t.driveAlong(solid, stops, COUNTRY_MOST)).not.toBeNull();
    const long = stops.reduce(
      (sum, p, k) => sum + Math.hypot(p.x - (stops[k - 1] ?? at).x, p.y - (stops[k - 1] ?? at).y),
      0,
    );
    const took = run(
      (dt) => t.step(dt, solid, () => true),
      () => t.bound === null && t.speed === 0,
      10,
    );
    const end = stops.at(-1) ?? at;
    expect(Math.hypot(t.x - end.x, t.y - end.y)).toBeLessThan(4);
    // Rounding the corners costs it a little time over the straight way at its pace, never a loop.
    expect(took).toBeLessThan((long / DRIVE.lane) * 2.5);
  });

  test("a stop just behind it is reached by turning where it stands, not circled for ever", () => {
    const at = { x: GROUNDS.grass.x + 64, y: GROUNDS.grass.y + 48 };
    const t = new Trap(at.x, at.y, Math.PI / 2, lines);
    t.driveAlong(solid, [{ x: at.x, y: at.y - 14 }], COUNTRY_MOST);
    const took = run(
      (dt) => t.step(dt, solid, () => true),
      () => t.bound === null && t.speed === 0,
      5,
    );
    expect(took).toBeLessThan(2);
    expect(Math.hypot(t.x - at.x, t.y - (at.y - 14))).toBeLessThan(4);
  });
});

describe("you, in the country's room", () => {
  test("the trap is called, you get up and drive, and the room hears where, how, and in whose units", () => {
    runAt({ x: 1000, y: 2000 });
    const solid = new CountrySolid(region);
    const start = tile(32_744, BRIDGE_ROW);
    const me = new Abroad(region, solid, fromCountry(start.x, start.y));
    const heard: { step: Step; mode: Mode; jumped: boolean }[] = [];
    const room: CountryLive = {
      people: () => new Map(),
      marks: () => new Map(),
      you: () => 1,
      move: (step, mode, jumped = false) => void heard.push({ step, mode, jumped }),
      act: () => {},
      watch: () => {},
      sample: () => null,
      state: () => ({ at: "in" }),
      close: () => {},
    };
    me.figure.way = 2;
    expect(me.call()).toBe(true);
    run(
      (dt) => me.step(dt),
      () => me.phase === "riding",
      2,
    );
    me.steer(1, 0);
    run(
      (dt) => {
        me.step(dt);
        me.tell(room, dt);
      },
      () => false,
      1,
    );
    const last = heard.at(-1);
    const trap = me.trap;
    if (last === undefined || trap === null) throw new Error("nothing heard");
    expect(heard[0]?.jumped).toBe(true);
    expect(last).toMatchObject({ mode: "trap", jumped: false });
    expect(last.step.x).toBe((trap.drawX + 1000) * PIXEL_UNITS);
    expect(last.step.vx).toBeGreaterThan(400 * PIXEL_UNITS);
    // Called again, it draws up, you get down beside it, and it goes.
    me.steer(0, 0);
    me.call();
    run(
      (dt) => me.step(dt),
      () => me.phase === "foot",
      3,
    );
    expect(me.trap).toBeNull();
    expect(me.mode).toBe("foot");
    expect(unsound(solid, me.figure.x, me.figure.y)).toBeNull();
  });
});

describe("a drive with no way", () => {
  test("from ground walled in, away from the lanes, says so at the press, and the trap never moves", () => {
    // Walled in a tile thick, 6 tiles out each way, with no lane inside: the far bank is no way from here.
    const start = tile(32_730, 33_120);
    const inside = (x: number, y: number): boolean => Math.max(Math.abs(x - start.x), Math.abs(y - start.y)) < 96;
    const near = new CountrySolid(region);
    const walled: Solid = {
      version: () => near.version(),
      at: (x, y) =>
        !inside(x, y) && Math.max(Math.abs(x - start.x), Math.abs(y - start.y)) < 112 ? IN_THE_WAY : near.at(x, y),
    };
    expect(
      regionLines(region)
        .near(start.x, start.y, 160)
        .some((n) => n.far <= n.line.half + 96),
    ).toBe(false);
    const me = new Abroad(region, walled, start);
    me.figure.way = 2;
    expect(me.call()).toBe(true);
    run(
      (dt) => me.step(dt),
      () => me.phase === "riding",
      3,
    );
    const trap = me.trap;
    if (trap === null) throw new Error("never up in the trap");
    const stood = { x: trap.x, y: trap.y };
    expect(me.tap(EAST_BANK)).toBe(true);
    // The press's search, a moment: said then, before a wheel turns.
    const took = run(
      (dt) => {
        me.step(dt);
        expect(Math.hypot(trap.x - stood.x, trap.y - stood.y)).toBeLessThan(1);
      },
      () => trap.why !== null,
      2,
    );
    expect(trap.why).toBe(CANNOT);
    expect(took).toBeLessThan(1);
    run(
      (dt) => me.step(dt),
      () => false,
      1,
    );
    expect([trap.x, trap.y, trap.why]).toEqual([stood.x, stood.y, CANNOT]);
  });
});
