/** Measure what reaches the two sinks after filling the lines. A belt as the control is
 * measured against the grade's capacity too, so slowing both cannot turn a failure green. */
import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { crate, fill, put, pylons, run } from "./launch.ts";
import { must } from "./yards.ts";

const TAR = F.item("tar");
const PLANK = F.item("plank");
const row = 10;
const pieces = ["belt", "joiner", "splitter", "sorter", "tunnel", "crossing", "leapfrog"] as const;
type Piece = (typeof pieces)[number];
const sides = [[-1], [-1, 1]] as const;
type Feed = readonly [tile: number, item: F.Item];

function yard(width: number, sources: [number, number, "tar"][] = []): F.Yard {
  const land = bareLand(width, 21, sources, [width - 3, row]);
  const y = F.create({ land, tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  return y;
}

/** Fill first, then count whole periods. Even the slowest Arm can deliver
 * a fractional rate per minute, so never round a missed place away. */
function delivered(y: F.Yard, supply: Feed[], minutes = 2, good = TAR): number[] {
  const advance = () => {
    for (const [i, item] of supply) {
      const n = y.holders.count[F.holderOf(y, i)] ?? 0;
      fill(y, i, item, 3000 - n);
    }
    for (let t = 0; t < F.MINUTE; t++) F.step(y);
  };
  advance();
  const before = y.depot[good] ?? 0;
  const plank = y.depot[PLANK] ?? 0;
  for (let m = 0; m < minutes; m++) advance();
  return [((y.depot[good] ?? 0) - before) / minutes, ((y.depot[PLANK] ?? 0) - plank) / minutes];
}

function junction(y: F.Yard, piece: "joiner" | "splitter" | "belt", x: number, grade: number, both: boolean): void {
  put(y, piece, [x, row], 0, grade);
  if (piece === "splitter") {
    must(y, { do: "wayIn", x, y: row, way: 1, on: true });
    if (both) must(y, { do: "wayIn", x, y: row, way: 2, on: true });
    else must(y, { do: "way", x, y: row, way: 2, open: false });
  }
}

/** Tar from the north, or both north and south, to the depot on the right. Where
 * the piece only takes from behind, the two feeds meet on the belt behind it.
 * A second, loaded line crosses above a tunnel or hops over the tar.
 * The Arm and the line it crosses must both keep their full rate. */
function inline(
  piece: Piece,
  grade: number,
  from: readonly number[],
  via: number,
  hop: number,
  pickup: F.ArmDistance,
  reach: F.HopReach,
) {
  const y = yard(26);
  const supply: Feed[] = [];
  junction(y, piece === "splitter" || piece === "joiner" ? piece : "belt", 9, grade, from.length === 2);
  for (const sign of from) {
    const dir = sign < 0 ? 1 : 3;
    supply.push([crate(y, [9, row + sign * (via + 1)], dir, TAR, 0), TAR]);
    run(y, [9, row + sign * via], dir, via, grade);
  }
  let x = 10;
  if (piece === "sorter") {
    put(y, "sorter", [x, row], 0, grade);
    must(y, { do: "sort", x, y: row, item: "plank" });
    x++;
  }
  // Only 1 and 1 needs a tunnel. Every longer span can cross the tar itself.
  if (piece === "tunnel" || piece === "crossing" || (piece === "leapfrog" && pickup === 1 && reach === 0)) {
    const span = piece === "tunnel" ? 1 : 3;
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x, y: row, dir: 0, span, grade }] });
    x += span + 2;
  }
  run(y, [x, row], 0, 22 - x, grade);
  let across = 0;
  let minutes = 2;
  if (piece === "crossing" || piece === "leapfrog") {
    supply.push([crate(y, [12, 2], 1, PLANK, 0), PLANK]);
    if (piece === "leapfrog") {
      const base = reach === 0 && pickup > 1 ? row + 1 : row - 1;
      const to = base + reach + 1;
      run(y, [12, 3], 1, base - pickup - 2, grade);
      put(y, "leapfrog", [12, base], 1, hop);
      if (pickup !== 1 || reach !== 1) must(y, { do: "hop", x: 12, y: base, pickup, reach });
      run(y, [12, to], 1, 17 - to, grade);
      const work = F.hopWork(reach, pickup);
      const perMinute = F.MINUTE * (F.PACE[hop] ?? 0);
      while ((minutes * perMinute) % work) minutes += 2;
      across = perMinute / work;
    } else {
      run(y, [12, 3], 1, 14, grade);
      across = F.carried(grade);
    }
    put(y, "stop", [12, 17], 0);
    pylons(y);
  }
  return { got: delivered(y, supply, minutes), want: [F.carried(grade), across] };
}

/** A row of just enough grade IV gatherers, 100/min each. In particular six
 * pairs feed VII and nine feed VIII exactly, with no full crate to hide gaps. */
function rowRate(
  piece: "joiner" | "belt" | "splitter",
  grade: number,
  from: readonly number[],
  via: number,
  gap: number,
  feed: "gatherers" | "presses" | "fork" = "gatherers",
) {
  const count = Math.ceil(F.carried(grade) / (100 * from.length));
  const places = Array.from({ length: count }, (_, n) => 4 + gap * n);
  const fork = feed === "fork";
  const presses = feed === "presses";
  const width = gap * count + (fork ? 16 : 12);
  const sources: [number, number, "tar"][] = [];
  for (const x of places) for (const sign of from) sources.push([x, row + sign * (via + 1), "tar"]);
  const y = yard(width, presses ? [] : sources);
  for (let x = 4; x < width - 4; x++) {
    if (fork && x === width - 9) {
      // Both exits actually take the goods. A choice further down the row
      // must not cost a slot at a merge that feeds it.
      put(y, "splitter", [x, row], 0, grade);
      put(y, "stop", [x, row - 1], 3);
      continue;
    }
    if (!places.includes(x)) {
      put(y, "belt", [x, row], 0, grade);
      continue;
    }
    junction(y, piece, x, grade, from.length === 2);
    for (const sign of from) {
      const dir = sign < 0 ? 1 : 3;
      run(y, [x, row + sign * via], dir, via, grade);
      const at = row + sign * (via + 1);
      if (presses) {
        // A grade III oil press makes the same 100/min as a grade IV gatherer.
        put(y, "mill", [x, at], dir, 3);
        must(y, { do: "recipe", x, y: at, item: "oil" });
        crate(y, [x, at + sign], dir, F.item("resin"), 600);
      } else put(y, "gatherer", [x, at], dir, 4);
    }
  }
  pylons(y);
  return delivered(y, [], 2, presses ? F.item("oil") : TAR)[0];
}

// One crossing at a time for the straight pieces. In the collector rows also
// include goods handed straight into the line, with up to three belts between merges.
for (const piece of pieces) {
  for (let grade = 1; grade <= F.TOP; grade++) {
    test(`${piece} carries grade ${grade} from one or both sides over short and long feeds`, () => {
      const wrong: string[] = [];
      for (const from of sides) {
        for (const via of [1, 5]) {
          for (const pickup of piece === "leapfrog" ? F.ARM_DISTANCES : ([1] as const))
            for (const reach of piece === "leapfrog" ? F.HOP_REACHES : ([1] as const))
              for (const hop of piece === "leapfrog" ? [1, 2, 3] : [1]) {
                const { got, want } = inline(piece, grade, from, via, hop, pickup, reach);
                if (got.some((n, k) => n !== want[k]))
                  wrong.push(
                    `crate, ${from.length} sides via ${via}, Arm ${hop} at ${pickup}/${reach + 1}: ${got.join("/")} expected ${want.join("/")}`,
                  );
              }
        }
        if (piece === "joiner" || piece === "splitter" || piece === "belt") {
          for (const [via, gap] of [
            [0, 1],
            [0, 3],
            [0, 4],
            [1, 2],
            [5, 2],
          ] as const) {
            const got = rowRate(piece, grade, from, via, gap);
            if (got !== F.carried(grade))
              wrong.push(`row, ${from.length} sides via ${via}, gap ${gap}: ${got} expected ${F.carried(grade)}`);
          }
          if (grade >= 7) {
            const forked = rowRate(piece, grade, from, 1, 2, "fork");
            if (forked !== F.carried(grade))
              wrong.push(`two exits, ${from.length} sides: ${forked} expected ${F.carried(grade)}`);
          }
          if (grade === 2 || grade === 4) {
            const pressed = rowRate(piece, grade, from, 0, 2, "presses");
            if (pressed !== F.carried(grade))
              wrong.push(`oil presses, ${from.length} sides: ${pressed} expected ${F.carried(grade)}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    });
  }
}

/** The line behind the fork has its own turn order. The two joiners
 * beyond it can each use every place on their belts even when the
 * first joiner loses a feed, so count each good at both sinks. */
function forkRates(g: number, every: number): number[] {
  const y = yard(28);
  const clay = F.item("clay");
  const ore = F.item("ore");
  const source = crate(y, [7, row], 0, PLANK, 0);
  run(y, [8, row], 0, 2, g);
  crate(y, [10, row - 5], 1, clay, 2000);
  run(y, [10, row - 4], 1, 4, g);
  put(y, "joiner", [10, row], 0, g);
  put(y, "belt", [11, row], 0, g);
  put(y, "splitter", [12, row], 0, g);
  must(y, { do: "way", x: 12, y: row, way: 0, open: false });
  const sinks: number[] = [];
  for (const sign of [-1, 1]) {
    const dir = sign < 0 ? 3 : 1;
    const side = sign < 0 ? 2 : 0;
    put(y, "joiner", [12, row + sign], dir, g);
    crate(y, [12 - 5 * sign, row + sign], side, sign < 0 ? TAR : ore, 2000);
    run(y, [12 - 4 * sign, row + sign], side, 4, g);
    run(y, [12, row + 2 * sign], dir, 7, g);
    sinks.push(crate(y, [12, row + 9 * sign], dir, PLANK, 0, true));
  }
  const minute = () => {
    for (let t = 0; t < F.MINUTE; t++) {
      if (t % every === 0) fill(y, source, PLANK, 1);
      F.step(y);
    }
    return [PLANK, clay, TAR, ore].map((n) =>
      sinks.reduce((sum, i) => sum + F.held(y.holders, F.holderOf(y, i), n), 0),
    );
  };
  minute();
  const before = minute();
  minute();
  return minute().map((n, k) => (n - (before[k] ?? 0)) / 2);
}

test("the two outlets of a splitter cannot borrow turns from the joiner feeding it", () => {
  const full = F.carried(4);
  expect(forkRates(4, 6)).toEqual([100, full - 100, full / 2, full / 2]);
  const half = F.carried(2) / 2;
  expect(forkRates(2, 4)).toEqual([half, half, half, half]);
});

/** Face the exit in each direction. Both sides feed it at the same grade.
 * Distinct goods let us count what gets through from each side. The bends
 * bring bursts through two sorters before the last tile turns in. */
function mirrored(
  grade: number,
  dir: number,
  intake: "belt" | "joiner",
  approach: "short" | "long" | "bend",
): { y: F.Yard; supply: Feed[] } {
  const y = yard(25);
  const supply: Feed[] = [];
  const dx = F.DX[dir] ?? 0;
  const dy = F.DY[dir] ?? 0;
  const at = (out: number, side: number): [number, number] => [row + out * dx - side * dy, row + out * dy + side * dx];
  put(y, intake, at(0, 0), dir, grade);
  const long = approach === "long";
  if (long) run(y, at(1, 0), dir, 3, grade);
  put(y, "stop", at(long ? 4 : 1, 0), dir);
  for (const sign of [-1, 1]) {
    const good = sign < 0 ? TAR : PLANK;
    const inward = (dir + (sign < 0 ? 1 : 3)) & 3;
    if (approach === "bend") {
      put(y, "belt", at(0, sign), inward, grade);
      for (const back of [1, 2]) {
        const [x, z] = at(-back, sign);
        put(y, "sorter", [x, z], dir, grade);
        must(y, { do: "sort", x, y: z, item: F.itemName(good) });
        must(y, { do: "sortBut", x, y: z, but: true });
      }
      supply.push([crate(y, at(-3, sign), dir, good, 0), good]);
    } else {
      const tiles = long ? 4 : 1;
      run(y, at(0, sign * tiles), inward, tiles, grade);
      supply.push([crate(y, at(0, sign * (tiles + 1)), inward, good, 0), good]);
    }
  }
  pylons(y);
  return { y, supply };
}

for (const intake of ["belt", "joiner"] as const) {
  test(`mirrored feeds turning onto one ${intake} share the full rate in every direction`, () => {
    for (let grade = 1; grade <= F.TOP; grade++) {
      const half = F.carried(grade) / 2;
      for (const dir of [0, 1, 2, 3]) {
        for (const approach of ["short", "long", "bend"] as const) {
          const { y, supply } = mirrored(grade, dir, intake, approach);
          expect({ grade, dir, approach, rates: delivered(y, supply) }).toEqual({
            grade,
            dir,
            approach,
            rates: [half, half],
          });
        }
      }
    }
  });
}

test("opposing crates share the first places on an empty line", () => {
  for (const intake of ["belt", "joiner"] as const) {
    for (const grade of [8, 9]) {
      const { y, supply } = mirrored(grade, 3, intake, "short");
      for (const [i, good] of supply) fill(y, i, good, 24);
      for (let t = 0; t < 20; t++) {
        F.step(y);
        expect(Math.abs((y.depot[TAR] ?? 0) - (y.depot[PLANK] ?? 0))).toBeLessThanOrEqual(1);
      }
      expect([y.depot[TAR], y.depot[PLANK]]).toEqual([24, 24]);
    }
  }
});

test("either side can use every place on the belt when its mirror is empty", () => {
  for (const grade of [1, 6, 8, 9]) {
    const rate = F.carried(grade);
    for (const side of [0, 1]) {
      const { y, supply } = mirrored(grade, 3, "belt", "bend");
      expect(delivered(y, supply.slice(side, side + 1))).toEqual(side === 0 ? [rate, 0] : [0, rate]);
    }
  }
});

test("a full sorter with a blocked exit leaves all places to the other side", () => {
  for (const intake of ["belt", "joiner"] as const) {
    for (const grade of [6, 8, 9]) {
      const rate = F.carried(grade);
      for (const sign of [-1, 1]) {
        const { y, supply } = mirrored(grade, 3, intake, "bend");
        const x = row + sign;
        // The near sorter on this side now sends its load to a missing line.
        must(y, { do: "sortBut", x, y: row + 1, but: false });
        expect(delivered(y, supply)).toEqual(sign < 0 ? [0, rate] : [rate, 0]);
        expect(y.item[F.at(y, x, row + 1)]).toBe(sign < 0 ? TAR : PLANK);
      }
    }
  }
});

test("opposing belts keep their next side across a save, including an odd number of places", () => {
  const { y, supply } = mirrored(8, 3, "belt", "short");
  for (const [i, good] of supply) fill(y, i, good, 100);
  for (let t = 0; t < 16; t++) {
    const read = F.decode(F.encode(y), y.land);
    if (!read) throw new Error("the pair did not read back");
    F.step(y);
    F.step(read);
    expect(F.check(read)).toBe(F.check(y));
  }
});

// Two things from each side reach an empty turn together. At grade IX all
// four can get onto it this tick, even though neither elbow held anything.
for (const intake of ["belt", "joiner"] as const) {
  test(`two full sorters behind each empty bend fill one tick on a ${intake}`, () => {
    const { y } = mirrored(9, 3, intake, "bend");
    const centre = F.at(y, row, row);
    for (const distance of [1, 2]) {
      const i = centre + distance * y.land.w;
      y.item[i - 1] = TAR;
      y.item[i + 1] = PLANK;
    }
    F.step(y);
    expect(y.item[centre - 1]).toBe(F.NONE);
    expect(y.item[centre + 1]).toBe(F.NONE);
    expect((y.depot[TAR] ?? 0) + (y.depot[PLANK] ?? 0)).toBe(3);
    F.step(y);
    expect([y.depot[TAR], y.depot[PLANK]]).toEqual([2, 2]);
  });
}

test("a diverted load on the other line gives a lone arrival no extra movement", () => {
  const { y } = mirrored(8, 3, "belt", "bend");
  const centre = F.at(y, row, row);
  must(y, { do: "sortBut", x: row + 1, y: row + 1, but: false });
  y.item[centre - 1 + 2 * y.land.w] = TAR;
  y.item[centre + 1 + 2 * y.land.w] = PLANK;
  F.step(y);
  expect(y.item[centre]).toBe(TAR);
  expect(y.prog[centre]).toBe(0);
  expect(y.depot[TAR]).toBe(0);
});

const VARNISH = F.item("varnish");

/** Two Assembler IIIs facing south. A belt runs west from the right outlet
 * past the left one, then south. Measure each side by replacing the right
 * machine with a known flow of tar. Moving the supply north lets its line
 * step first, just as on a yard with a longer feeder. */
function sideFeed(grade: number, corner: boolean, load: number | "pair", up = grade, down = grade, high = true) {
  const turn = corner ? 6 : 5;
  let y = F.create({ land: bareLand(14, 15, [], [turn, 12]), tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  const assembler = (x: number, high: boolean) => {
    put(y, "assembler", [x, 5], 1, 3);
    must(y, { do: "recipe", x, y: 5, item: "varnish" });
    for (const [j, item] of [F.item("spirit"), F.item("oil")].entries()) {
      const feed = x - 1 + j * 2;
      if (high) run(y, [feed, 2], 1, 2, 5);
      crate(y, [feed, high ? 1 : 3], 1, item, 2400);
    }
  };
  assembler(6, false);
  if (load === "pair") assembler(9, true);
  else if (high) run(y, [9, 2], 1, 5, up);
  const supply = load === "pair" ? -1 : crate(y, [9, high ? 1 : 6], 1, TAR, 0);
  run(y, [9, 7], 2, 3, up);
  put(y, "belt", [6, 7], corner ? 1 : 2, grade);
  run(y, [turn, corner ? 8 : 7], 1, corner ? 3 : 4, down);
  pylons(y);
  const minute = (reload = false) => {
    let count = 0;
    for (let tick = 0; tick < F.MINUTE; tick++) {
      if (load !== "pair") {
        count += load;
        const n = Math.floor(count / F.MINUTE);
        count -= n * F.MINUTE;
        if (n && (y.holders.count[F.holderOf(y, supply)] ?? 0) < 100) fill(y, supply, TAR, n);
      }
      // Reload while both outlets are feeding. The belt taking first
      // must leave exactly the same stock as the machine handing over.
      if (reload && (tick === 17 || tick === 18)) {
        const read = F.decode(F.encode(y), y.land);
        if (!read) throw new Error("could not read back the Assembler line");
        F.step(y);
        F.step(read);
        expect(F.check(read)).toBe(F.check(y));
        y = read;
      } else F.step(y);
    }
  };
  minute();
  const before = y.depot[VARNISH] ?? 0;
  const tar = y.depot[TAR] ?? 0;
  minute(load === "pair");
  minute();
  return [((y.depot[VARNISH] ?? 0) - before) / 2, ((y.depot[TAR] ?? 0) - tar) / 2];
}

for (let grade = 1; grade <= F.TOP; grade++) {
  for (const corner of [false, true]) {
    test(`an Assembler feeds a grade ${grade} ${corner ? "bend" : "straight"} beside a passing load`, () => {
      const capacity = F.carried(grade);
      for (const load of new Set([
        0,
        Math.floor(capacity / 2),
        360,
        540,
        600,
        capacity - 540,
        capacity - 60,
        capacity,
      ])) {
        if (load < 0 || load > capacity) continue;
        expect(sideFeed(grade, corner, load), `${load} through`).toEqual([Math.min(540, capacity - load), load]);
        // A full belt keeps its existing priority. When the machine
        // stepped first, it already got every place it could use.
        const [made] = sideFeed(grade, corner, load, grade, grade, false);
        expect(made, `machine first, ${load} through`).toBe(Math.min(540, capacity));
      }
      expect(sideFeed(grade, corner, "pair")).toEqual([Math.min(1080, capacity), 0]);
    });
  }
}

test("a full grade VII line keeps the same priority in either order", () => {
  for (const corner of [false, true]) {
    expect(sideFeed(7, corner, 1200)).toEqual([0, 1200]);
    expect(sideFeed(7, corner, 1200, 7, 7, false)).toEqual([540, 660]);
  }
});

test("a change of belt speed still leaves the machine the spare places", () => {
  expect(sideFeed(9, false, "pair", 9, 7)).toEqual([1080, 0]);
  expect(sideFeed(6, false, 600, 5)).toEqual([300, 600]);
  expect(sideFeed(7, false, 900, 6)).toEqual([300, 900]);
  expect(sideFeed(7, false, 360, 6, 6)).toEqual([540, 360]);
  expect(sideFeed(7, false, 900, 7, 6)).toEqual([0, 900]);
});

test("the Unpacker shares a passing belt and spends the same four places when an Arm takes one", () => {
  for (const size of [20, 30, 40] as const) {
    for (const grade of [7, 8, 9]) {
      const y = F.create({ land: bareLand(18, 16, [], [13, 7]), tier: F.TIERS.length, seed: 1 });
      y.done = [...F.ALL_GOALS];
      F.reopen(y);
      F.addOutpost(y, bareLand(18, 16, [], [13, 7]), 1);
      const u = put(y, "unpacker", [6, 7], 0);
      const load = F.seamLoad(TAR, size);
      if (load === null) throw new Error("no load of tar for this test");
      const loads = crate(y, [5, 7], 0, load, 600);
      const through = crate(y, [8, 1], 1, PLANK, 0);
      run(y, [8, 2], 1, 5, grade);
      run(y, [8, 7], 0, 4, grade);
      if (grade === 9) {
        put(y, "leapfrog", [8, 8], 1, 3);
        put(y, "crate", [8, 10], 1);
      }
      pylons(y);
      const h = y.holders;
      const r = F.holderOf(y, u);
      const src = F.holderOf(y, loads);
      const remaining = () => {
        const closed = (h.count[src] ?? 0) + (h.out[src] === F.NONE ? 0 : 1) + (h.count[r] ?? 0);
        return closed * size + (h.out[r] === F.NONE ? 0 : 1 + (h.more[r] ?? 0));
      };
      let most = 0;
      const minute = () => {
        for (let t = 0; t < F.MINUTE; t++) {
          if (grade !== 9) fill(y, through, PLANK, 1);
          const n = remaining();
          F.step(y);
          most = Math.max(most, n - remaining());
        }
      };
      minute();
      const before = remaining();
      const plank = y.depot[PLANK] ?? 0;
      const tar = y.depot[TAR] ?? 0;
      minute();
      const passing = grade === 9 ? 0 : F.MINUTE;
      expect((y.depot[PLANK] ?? 0) - plank).toBe(passing);
      expect(before - remaining()).toBe(F.carried(grade) - passing);
      expect(most).toBeLessThanOrEqual(4);
      if (grade === 9) expect((y.depot[TAR] ?? 0) - tar).toBeLessThan(before - remaining());
    }
  }
});
