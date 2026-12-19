import { describe, expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { give, staged } from "@sequoia-leaf/factory/test/yards.ts";

import { readForPlay } from "./catch-up.ts";
import { gateOf, prepareGate, siteSolid, tellGate } from "./figure/gate.ts";
import { doorTile, type Gate, type Lane, laneFor, laneMoved, laneTd, makeLane } from "./lane.ts";
import { playCopy } from "./layout-revision.ts";
import { layout, layoutSteps } from "./layout.ts";
import { atOnce } from "./steps.ts";

const ownedOf = (y: F.Yard): boolean[] => y.land.plots.map((p) => y.plots.includes(p.plot));
const gateIn = (y: F.Yard): Gate => gateOf(y.land, ownedOf(y));

/** Pixels of the lane, well inside its edge, on the middle of tiles where something stands that is not a dock (its edge may graze a corner as it goes by). */
function underPieces(y: F.Yard, lane: Lane): number {
  let n = 0;
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i] ?? F.NONE;
    if (k === F.NONE || F.CARRIES[k] === 1 || k === F.LOADING || k === F.CARTDOCK) continue;
    const [tx, ty] = [i % y.land.w, Math.floor(i / y.land.w)];
    for (let py = 4; py < 12; py++)
      for (let px = 4; px < 12; px++) if (laneTd(lane, tx * 16 + px, ty * 16 + py) < -2.5) n++;
  }
  return n;
}

/** A tile the yard owns with nothing on it, its `away` tiles all round off the lane's tiles: none if there is none. */
function freeOff(y: F.Yard, lane: Lane, away: number): number {
  const { land } = y;
  const owned = ownedOf(y);
  for (let i = 0; i < y.kind.length; i++) {
    const [tx, ty] = [i % land.w, Math.floor(i / land.w)];
    if (y.kind[i] !== F.NONE || !(owned[land.plot[i] ?? F.NONE] ?? false) || land.water[i] === 1) continue;
    if (F.redwoodAt(y, i)) continue;
    let near = false;
    for (let dy = -away; dy <= away && !near; dy++)
      for (let dx = -away; dx <= away; dx++) if (lane.path[(ty + dy) * land.w + tx + dx] === 1) near = true;
    if (!near) return i;
  }
  return -1;
}

const at = (y: F.Yard, i: number): { x: number; y: number } => ({ x: i % y.land.w, y: Math.floor(i / y.land.w) });

describe("the yard's lane", () => {
  test("equally short detours keep their side of the lane until the other way is cheaper", () => {
    const land = bareLand(18, 9, [], [12, 4]);
    const y = F.create({ land, tier: 4, seed: 1 });
    const gate: Gate = { tile: [8, 6], x: 128, y: 104, out: [-1, 0], mouth: [120, 104] };
    const costs = new Float32Array(y.kind.length).fill(1);
    costs[6 * land.w + 10] = Infinity;
    const north = 5 * land.w + 10;
    const south = 7 * land.w + 10;
    const tied = makeLane(y, gate, costs);
    expect(tied.path[north]).toBe(1);
    expect(tied.path[south]).toBe(0);
    costs[north] = 1.01;
    const cheaper = makeLane(y, gate, costs);
    expect(cheaper.path[north]).toBe(0);
    expect(cheaper.path[south]).toBe(1);
  });

  test("runs from the gate to the depot's door, between what stands and never under it", () => {
    const y = staged("hall");
    const lane = makeLane(y, gateIn(y));
    expect(lane.reached).toBe(true);
    const trunk = lane.ways[0];
    expect(trunk).toBeDefined();
    const [dx, dy] = doorTile(y.land);
    const [ex, ey] = [trunk?.at.at(-2) ?? 0, trunk?.at.at(-1) ?? 0];
    expect(Math.abs(ex - (dx * 16 + 8))).toBeLessThan(3);
    expect(Math.abs(ey - dy * 16)).toBeLessThan(4);
    expect(underPieces(y, lane)).toBe(0);
  });

  test("a fresh copy on the same land keeps the lane only while the ways agree", () => {
    const y = staged("hall");
    const gate = gateIn(y);
    const before = laneFor(y, gate);
    const copy = () => {
      const now = F.decode(F.encode(y), y.land);
      if (!now) throw Error("The yard did not read back");
      return now;
    };
    expect(laneFor(copy(), gate)).toBe(before);
    // Two fresh reads can have the same local revision despite a new obstruction.
    const trunk = before.ways[0]?.at ?? new Float32Array(0);
    const k = Math.floor(trunk.length / 4);
    const i = Math.floor((trunk[2 * k + 1] ?? 0) / 16) * y.land.w + Math.floor((trunk[2 * k] ?? 0) / 16);
    expect("refused" in give(y, { do: "build", kind: "crate", ...at(y, i), dir: 0 })).toBe(false);
    const next = copy();
    const bent = laneFor(next, gate);
    expect(bent).not.toBe(before);
    expect(bent).toEqual(makeLane(next, gate));
    expect(underPieces(next, bent)).toBe(0);
  });

  test("a piece put down then lifted away from the lane leaves the very same lane", () => {
    const y = staged("hall");
    const gate = gateIn(y);
    const before = laneFor(y, gate);
    const i = freeOff(y, before, 3);
    expect(i).toBeGreaterThanOrEqual(0);
    const done = give(y, { do: "build", kind: "crate", ...at(y, i), dir: 0 });
    expect("refused" in done).toBe(false);
    expect(laneFor(y, gate)).toBe(before);
    expect("refused" in give(y, { do: "remove", ...at(y, i) })).toBe(false);
    expect(laneFor(y, gate)).toBe(before);
    expect(before).toEqual(makeLane(y, gate));
  });

  test("lifting an existing piece off the path keeps the picture when the new search found the same ways", () => {
    const y = staged("hall");
    const gate = gateIn(y);
    const i = freeOff(y, makeLane(y, gate), 4);
    expect(i).toBeGreaterThanOrEqual(0);
    expect("refused" in give(y, { do: "build", kind: "crate", ...at(y, i), dir: 0 })).toBe(false);
    // The yard is first drawn with the crate already there. Removing it makes a tile cheaper.
    const before = laneFor(y, gate);
    expect("refused" in give(y, { do: "remove", ...at(y, i) })).toBe(false);
    const after = laneFor(y, gate);
    expect(after).toEqual(makeLane(y, gate));
    expect(after === before).toBe(true);
  });

  test("a piece put down on it bends it round the piece, near the piece alone, and never under it", () => {
    const y = staged("hall");
    const gate = gateIn(y);
    const before = laneFor(y, gate);
    const trunk = before.ways[0]?.at ?? new Float32Array(0);
    const k = Math.floor(trunk.length / 4);
    const i = Math.floor((trunk[2 * k + 1] ?? 0) / 16) * y.land.w + Math.floor((trunk[2 * k] ?? 0) / 16);
    expect(before.path[i]).toBe(1);
    const done = give(y, { do: "build", kind: "crate", ...at(y, i), dir: 0 });
    expect("refused" in done).toBe(false);
    const after = laneFor(y, gate);
    expect(after).not.toBe(before);
    expect(after.reached).toBe(true);
    expect(underPieces(y, after)).toBe(0);
    const moved = laneMoved(before, after);
    expect(moved).not.toBeNull();
    // Within a dozen tiles of the piece each way: the rest of the lane is as it was.
    const [px, py] = [(i % y.land.w) * 16 + 8, Math.floor(i / y.land.w) * 16 + 8];
    expect(moved && moved.x).toBeGreaterThan(px - 12 * 16);
    expect(moved && moved.x + moved.w).toBeLessThan(px + 12 * 16);
    expect(moved && moved.y).toBeGreaterThan(py - 12 * 16);
    expect(moved && moved.y + moved.h).toBeLessThan(py + 12 * 16);
  });

  test("a dock put down grows a branch to it, and taken up, the branch goes and the rest is as it was", () => {
    const y = staged("hall");
    const gate = gateIn(y);
    const before = laneFor(y, gate);
    const i = freeOff(y, before, 6);
    // The rules open docks with an outpost: set straight on its tile, as the lane reads it.
    y.kind[i] = F.LOADING;
    y.dir[i] = 0;
    y.rev++;
    const docked = laneFor(y, gate);
    expect(docked.ways.length).toBe(before.ways.length + 1);
    expect(docked.ways[0]?.at).toEqual(before.ways[0]?.at ?? new Float32Array(0));
    // The branch ends at the dock.
    const branch = docked.ways.at(-1)?.at ?? new Float32Array(0);
    const [ex, ey] = [branch.at(-2) ?? 0, branch.at(-1) ?? 0];
    expect(Math.hypot(ex - ((i % y.land.w) * 16 + 8), ey - (Math.floor(i / y.land.w) * 16 + 8))).toBeLessThan(2);
    y.kind[i] = F.NONE;
    y.rev++;
    const gone = laneFor(y, gate);
    expect(gone.ways.length).toBe(before.ways.length);
    expect(laneMoved(before, gone)).toBeNull();
  });

  test("a dock with one isolated approach keeps its branch without searching the entire site", () => {
    const w = 192;
    const land = bareLand(w, w, [], [110, 91]);
    const y = F.create({ land, tier: 8, seed: 3 });
    const gate: Gate = { tile: [78, 93], x: 1248, y: 1496, out: [-1, 0], mouth: [1240, 1496] };
    const d = 100 * w + 90;
    y.kind[d] = F.LOADING;
    const costs = new Float32Array(w * w).fill(1);
    // The east side is open, but cut off on every side. The north side faces the lane.
    for (const t of [d, d + 1 - w, d + 1 + w, d + 2]) costs[t] = Infinity;
    const seen = new Set<PropertyKey>();
    const lane = makeLane(
      y,
      gate,
      new Proxy(costs, {
        get(target, key): unknown {
          if (key !== "length") seen.add(key);
          return Reflect.get(target, key);
        },
      }),
    );
    expect(lane.ways).toHaveLength(2);
    expect(lane.path[d - w]).toBe(1);
    expect(lane.path[d + 1]).toBe(0);
    expect(seen.size).toBeLessThan(costs.length / 2);
  });

  test("with no free way to the door, it stops at the free tile it reached nearest the door", () => {
    const y = staged("hall");
    const [dx, dy] = doorTile(y.land);
    // A ring of mills round the doorstep, closed against the depot.
    for (let x = dx - 2; x <= dx + 2; x++)
      for (let z = dy - 1; z <= dy + 2; z++) {
        if (Math.abs(x - dx) < 2 && z - dy < 2) continue;
        const i = z * y.land.w + x;
        if (y.kind[i] === F.NONE) y.kind[i] = F.MILL;
      }
    y.kind[dy * y.land.w + dx] = F.MILL;
    y.kind[dy * y.land.w + dx - 1] = F.MILL;
    y.kind[dy * y.land.w + dx + 1] = F.MILL;
    y.kind[(dy + 1) * y.land.w + dx] = F.MILL;
    y.kind[(dy + 1) * y.land.w + dx - 1] = F.MILL;
    y.kind[(dy + 1) * y.land.w + dx + 1] = F.MILL;
    const lane = makeLane(y, gateIn(y));
    expect(lane.reached).toBe(false);
    expect(underPieces(y, lane)).toBe(0);
    const trunk = lane.ways[0]?.at ?? new Float32Array(0);
    const [ex, ey] = [trunk.at(-2) ?? 0, trunk.at(-1) ?? 0];
    // Just outside the ring.
    expect(Math.hypot(ex - (dx * 16 + 8), ey - (dy * 16 + 8))).toBeLessThan(4 * 16);
  });

  test("goes over a line of belts square, in one tile, never along under it", () => {
    const y = staged("hall");
    const lane = makeLane(y, gateIn(y));
    let along = 0;
    for (let i = 0; i < y.kind.length; i++) {
      const k = y.kind[i] ?? F.NONE;
      if (k === F.NONE || F.CARRIES[k] !== 1 || lane.path[i] !== 1) continue;
      const tx = i % y.land.w;
      // A belt crossed has no belt on the lane's tiles before and after it along the lane.
      const next = [i - 1, i + 1, i - y.land.w, i + y.land.w].filter(
        (j) => lane.path[j] === 1 && F.CARRIES[y.kind[j] ?? F.NONE] === 1 && Math.abs((j % y.land.w) - tx) <= 1,
      );
      if (next.length > 0) along++;
    }
    expect(along).toBe(0);
  });

  test("starts at its site's gate, whichever side of the land that is, and leaves through it", () => {
    const y = staged("mid");
    // The land as a site's would be told it: a copy, so the guild land's own gate stays as it is.
    Object.assign(y, { land: { ...y.land } });
    const owned = ownedOf(y);
    // East of the depot, on the first tile the yard does not own.
    const [cx, cy] = y.land.depot;
    let gx = cx;
    while (gx < y.land.w - 1 && (owned[y.land.plot[cy * y.land.w + gx] ?? F.NONE] ?? false)) gx++;
    // The tile east of it off the land, as off a site's outline.
    const plot = Uint8Array.from(y.land.plot);
    plot[cy * y.land.w + gx + 1] = F.NONE;
    Object.assign(y.land, { plot });
    tellGate(y.land, gx, cy);
    const gate = gateOf(y.land, owned);
    expect(gate.out).toEqual([1, 0]);
    expect(gate.tile).toEqual([gx, cy]);
    expect(gate.x).toBe((gx + 1) * 16);
    const lane = makeLane(y, gate);
    expect(lane.reached).toBe(true);
    const trunk = lane.ways[0]?.at ?? new Float32Array(0);
    // Out past the sill first, then in.
    expect(trunk[0]).toBeGreaterThan(gate.x);
    expect(trunk[1]).toBe(cy * F.TILE_PX);
    expect(lane.ways[0]?.half[0]).toBe(F.TILE_PX);
  });

  test("is the same lane from the same yard, worked out again", () => {
    const y = staged("hall");
    const a = makeLane(y, gateIn(y));
    const b = makeLane(y, gateIn(y));
    expect(b.field).toEqual(a.field);
    expect(b.box).toEqual(a.box);
  });
});

/** The ways out a site's gate may face, as steps across and down. */
const SIDES = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] } as const;

/**
 * A yard whose site's gate faces `side`, on the last tile it owns that way from the depot (the gate's plot its own),
 * the tile past it off the site, as a site's outline leaves the world's lane: its own copy of the land, its gate told.
 */
function gatedTo(side: keyof typeof SIDES, tell = true): { y: F.Yard; tile: readonly [number, number] } {
  const y = staged("mid");
  Object.assign(y, { land: { ...y.land } });
  const owned = ownedOf(y);
  const [dx, dy] = SIDES[side];
  const mine = (tx: number, ty: number): boolean =>
    tx >= 0 && ty >= 0 && tx < y.land.w && ty < y.land.h && (owned[y.land.plot[ty * y.land.w + tx] ?? F.NONE] ?? false);
  let [gx, gy] = y.land.depot;
  while (mine(gx + dx, gy + dy)) [gx, gy] = [gx + dx, gy + dy];
  const plot = Uint8Array.from(y.land.plot);
  plot[(gy + dy) * y.land.w + gx + dx] = F.NONE;
  Object.assign(y.land, { plot });
  if (tell) tellGate(y.land, gx, gy);
  return { y, tile: [gx, gy] };
}

describe("the yard's gate", () => {
  test("the walk reaches beyond bought plots, around the same trees and water, without opening them to building", () => {
    const home = F.create({ tier: 0, seed: 3 });
    const onFoot = siteSolid(home);
    const building = F.yardSolid(home);
    const { land } = home;
    const cases = new Set<string>();
    for (const [i, plot] of land.plot.entries()) {
      if (plot === F.NONE) continue;
      const x = (i % land.w) * F.TILE_PX + 8;
      const y = Math.floor(i / land.w) * F.TILE_PX + 8;
      const reason = building.at(x, y);
      if (reason !== "outside") {
        if (onFoot.at(x, y) !== reason) throw Error("The property changed at " + i);
        continue;
      }
      const obstacle = land.water[i] === 1 && land.ford[i] !== 1 ? "water" : F.redwoodAt(home, i) ? "in-the-way" : null;
      if (cases.has(obstacle ?? "path")) continue;
      expect(onFoot.at(x, y)).toBe(obstacle);
      expect(building.at(x, y)).toBe("outside");
      cases.add(obstacle ?? "path");
    }
    expect(cases.size).toBe(3);
    expect(onFoot.at(-1, land.depot[1] * F.TILE_PX)).toBe("edge");
  });

  test("a live read catches up one tick per step before handing the yard to the next frame", () => {
    const home = F.create({ tier: 9, seed: 3 });
    const land = { ...F.LAND, id: "5".repeat(64) };
    F.addOutpost(home, land, 17);
    F.stepTo(home, 60);
    for (const order of home.board) order.filled.set(order.want);
    const encoded = F.encode(home);
    const lands = new Map([[land.id, land]]);
    const resume = (to: number) => {
      let steps = 0;
      const reading = readForPlay(encoded, lands, 17, () => {
        steps = 0;
        return to;
      });
      for (;;) {
        const part = reading.next();
        if (part.done) return { yard: part.value, steps };
        steps++;
      }
    };
    const start = resume(55);
    expect(start.yard?.tick).toBe(60);
    const caught = resume(83);
    if (!caught.yard) throw Error("The running yard did not read back");
    expect(caught.yard.tick).toBe(83);
    expect([start.steps, caught.steps]).toEqual([0, 23]);
    F.stepTo(home, 83);
    expect(F.check(caught.yard)).toBe(F.check(home));
    expect(F.drain(caught.yard)).toEqual(F.drain(home));
  });

  test("a read at an outpost has both the outpost and the home gate ready for filled orders", () => {
    const home = F.create({ tier: 9, seed: 3 });
    const land = { ...F.LAND, id: "7".repeat(64) };
    F.addOutpost(home, land, 7);
    F.stepTo(home, 60);
    for (const order of home.board) order.filled.set(order.want);
    const read = atOnce(readForPlay(F.encode(home), new Map([[land.id, land]]), 7));
    const post = read?.outposts[0];
    if (!read || !post) throw Error("The outpost did not read back");
    expect(F.check(read)).toBe(F.check(home));
    for (const y of [read, post]) {
      expect(layoutSteps(y).next().done).toBe(true);
      expect(layout(y).lane).toEqual(makeLane(y, gateIn(y)));
    }
  });

  test("editing the study queue keeps the lane ready and a new machine still changes the layout", () => {
    const y = F.create({ land: bareLand(32, 22, [], [28, 18]), tier: 5, seed: 3 });
    const research = F.ALL_GOALS.find((g) => F.studyRefusal(y, g) === null);
    if (research === undefined) throw Error("No study is ready");
    const before = layout(y);
    const rev = y.rev;
    const queue = (action: "study" | "unstudy") => playCopy(y, { do: action, research, tick: y.tick });
    expect("refused" in queue("study")).toBe(false);
    expect(y.line).toContain(research);
    expect(layoutSteps(y).next().done).toBe(true);
    expect("refused" in queue("study")).toBe(true);
    expect("refused" in queue("unstudy")).toBe(false);
    expect(y.line).not.toContain(research);
    expect(y.rev).toBe(rev + 2);
    expect(layoutSteps(y).next().done).toBe(true);
    const build = F.readCommand({ do: "build", kind: "bench", x: 8, y: 9, dir: 0, tick: y.tick });
    if (!build) throw Error("Missing build");
    expect("refused" in playCopy(y, build)).toBe(false);
    expect(layout(y).built).toBe(before.built + 1);
    expect(layout(y).lane).toEqual(makeLane(y, gateIn(y)));
  });

  test("a site supplied after opening leaves the same picture as a site known from the start", () => {
    const { y, tile } = gatedTo("east", false);
    const alone = layout(y);
    const lane = atOnce(prepareGate(y, ...tile));
    expect(layout(y)).toBe(alone);
    tellGate(y.land, ...tile);
    const sited = layout(y);
    expect(lane).toBe(sited.lane);
    const expected = layout(gatedTo("east").y);
    expect(sited.gate).not.toEqual(alone.gate);
    expect(sited.gate).toEqual(expected.gate);
    expect(sited.lane.field).toEqual(expected.lane.field);
    expect(sited.fences).toEqual(expected.fences);
    expect(sited.standTiles).toEqual(expected.standTiles);
    expect(sited.signs).toEqual(expected.signs);
  });

  test("a build while the gate is being prepared uses the edited yard", () => {
    const { y, tile } = gatedTo("west", false);
    const alone = layout(y);
    const steps = prepareGate(y, ...tile);
    expect(steps.next().done).toBe(false);
    const i = freeOff(y, alone.lane, 3);
    expect("refused" in give(y, { do: "build", kind: "crate", ...at(y, i), dir: 0 })).toBe(false);
    expect(atOnce(steps)).toBeUndefined();
    tellGate(y.land, ...tile);
    expect(layout(y).lane).toEqual(makeLane(y, gateIn(y)));
  });

  test.each(Object.keys(SIDES) as (keyof typeof SIDES)[])(
    "facing %s, on a plot the yard owns, has no fence across it",
    (side) => {
      const { y, tile } = gatedTo(side);
      const L = layout(y);
      expect(L.gate.out).toEqual(SIDES[side]);
      expect(L.gate.tile).toEqual(tile);
      // The edge of the gate's tile its sill is on: its corner, and whether it runs across.
      const [tx, ty] = tile;
      const [dx, dy] = SIDES[side];
      const edge = [(tx + Math.max(0, dx)) * 16, (ty + Math.max(0, dy)) * 16, dx === 0 ? 1 : 0];
      const fences: number[][] = [];
      for (let n = 0; n + 2 < L.fences.length; n += 3)
        fences.push([L.fences[n] ?? 0, L.fences[n + 1] ?? 0, L.fences[n + 2] ?? 0]);
      // The yard's fence does run along that side of its land, but not across the gate.
      expect(fences.some(([, , across]) => across === edge[2])).toBe(true);
      expect(fences).not.toContainEqual(edge);
    },
  );
});
