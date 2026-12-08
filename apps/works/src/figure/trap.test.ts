/**
 * The pony trap by the new model (`trap.ts`, `reins.ts`), over plain solids and roads laid here: a
 * steady pace on a road; a key held down a winding road for a minute never leaving it; a fork taken by
 * the key held, and a road left when asked across it; the same distance at every frame rate; turns that
 * cost no speed, and a turn back on the spot; a touch on a trunk that never stops it; and a way driven
 * by itself that is planned again when something stops it, then given up, said.
 */
import { describe, expect, test } from "bun:test";

import { blocked, type Place, type Solid, unsound } from "@sequoia-leaf/factory";
import { IN_THE_WAY } from "@sequoia-leaf/land";

import { ALL_LAND, answering, type Search, sliceBegins } from "./asking.ts";
import { Course } from "./course.ts";
import { DRIVE } from "./feel.ts";
import { HALVES, type Line, linesOf } from "./lines.ts";
import { CUT } from "./trap-rail.ts";
import { type Found, planTrapWay, trapWayTo } from "./trap-way.ts";
import { NEAREST, STUCK, Trap } from "./trap.ts";

const OPEN: Solid = { version: () => 0, at: () => null };
const NOWHERE = (): boolean => false;
const NO_LINES = linesOf([]);
/** A trunk's foot, 4 by 3 pixels, at x = 398 to 402, y = 97 to 100. */
const POST: Solid = { version: () => 0, at: (x, y) => (x >= 398 && x < 402 && y >= 97 && y < 100 ? IN_THE_WAY : null) };

/** Lines made in a test, each a road of its own. */
const made = { n: 0 };
const road = (points: Place[], kind: Line["kind"] = "road"): Line => ({
  id: `${kind}:${made.n++}`,
  kind,
  points,
  half: HALVES[kind],
});

/** A road from the west eastward that wanders 30 degrees either side of east, a bend every 20 tiles, for `long` pixels. */
function winding(long: number): Line {
  const points: Place[] = [{ x: 0, y: 0 }];
  for (let k = 1, at = { x: 0, y: 0 }; at.x < long; k++) {
    const a = (Math.PI / 6) * Math.sin(k * 0.9) * (k % 3 === 0 ? 1 : 0.6);
    at = { x: at.x + Math.cos(a) * 320, y: at.y + Math.sin(a) * 320 };
    points.push(at);
  }
  return road(points);
}

/** A way to a place found as a trap's is, over open ground, from wherever it is asked from. */
const found =
  (to: Place) =>
  (from: Place): Search<Found | null> =>
    (function* (): Search<Found | null> {
      const plan = yield* trapWayTo(OPEN, ALL_LAND, from, [to], 20_000);
      return plan === null ? null : { plan, stops: [to] };
    })();

/** How far a place is from a line's nearest stretch. */
const fromLine = (line: Line, p: Place): number =>
  linesOf([line]).near(p.x, p.y, Number.POSITIVE_INFINITY)[0]?.far ?? Infinity;

/** Frames' lengths for so many seconds: steady at a rate, or jittering between 8 and 33 ms from a seed. */
function frames(rate: number | "jitter", seconds: number): number[] {
  const out: number[] = [];
  let s = 5;
  for (let t = 0; t < seconds - 1e-9;) {
    s = (s * 16807) % 2147483647;
    const dt = rate === "jitter" ? (8 + ((s % 1000) / 1000) * 25) / 1000 : 1 / rate;
    out.push(dt);
    t += dt;
  }
  return out;
}

/** Steps a trap over frames, holding keys from moments (`keys`: seconds and the way), told with the moment they changed; `each` sees it after every frame. */
function drive(
  t: Trap,
  solid: Solid,
  keys: readonly [number, number, number][],
  dts: readonly number[],
  each: (t: Trap, at: number) => void = () => {},
  paved: (x: number, y: number) => boolean = NOWHERE,
): void {
  let [at, next] = [0, 0];
  for (const dt of dts) {
    for (let k = keys[next]; k !== undefined && k[0] < at + dt; k = keys[++next]) t.steer(k[1], k[2], at + dt - k[0]);
    t.step(dt, solid, paved);
    at += dt;
    each(t, at);
  }
}

describe("the trap's pace and the road's help", () => {
  test("its pace is steady: within 2% while one key is held on a road, after it has settled", () => {
    const line = road([
      { x: -100, y: 0 },
      { x: 20_000, y: 0 },
    ]);
    const t = new Trap(0, 0, 0, linesOf([line]));
    const speeds: number[] = [];
    drive(t, OPEN, [[0, 1, 0]], frames(60, 6), (tr, at) => {
      if (at > 2) speeds.push(tr.speed);
    });
    expect(Math.min(...speeds)).toBeGreaterThan(DRIVE.road * 0.98);
    expect(Math.max(...speeds)).toBeLessThan(DRIVE.road * 1.02);
  });

  test("one key held down a winding road for 60 seconds never leaves it", () => {
    const line = winding(60 * DRIVE.road + 2000);
    const t = new Trap(0, 0, 0, linesOf([line]));
    let worst = 0;
    drive(t, OPEN, [[0, 1, 0]], frames(60, 60), (tr) => {
      worst = Math.max(worst, fromLine(line, tr));
    });
    expect(worst).toBeLessThan(line.half);
    expect(t.x).toBeGreaterThan(60 * DRIVE.road * 0.85);
  });

  test("one key held round a road's corners of 68 and 90 degrees keeps it inside the road's breadth, slowing only for the right angle", () => {
    // South-east held: the road runs at 68 degrees, turns to east (a corner of 68), then to south (a right angle).
    const a = { x: 400 * Math.cos(1.19), y: 400 * Math.sin(1.19) };
    const b = { x: a.x + 900, y: a.y };
    const line = road([{ x: -2400 * Math.cos(1.19), y: -2400 * Math.sin(1.19) }, a, b, { x: b.x, y: b.y + 6000 }]);
    const t = new Trap(-2000 * Math.cos(1.19), -2000 * Math.sin(1.19), 1.19, linesOf([line]));
    let worst = 0;
    const slow: number[] = [];
    drive(t, OPEN, [[0, 1, 1]], frames(60, 6), (tr, at) => {
      worst = Math.max(worst, fromLine(line, tr));
      // At its pace, through the corner of 68, up to where it slows for the right angle (its braking distance at a road's pace, and some).
      if (at > 1.5 && tr.x < b.x - (DRIVE.road * DRIVE.road) / (2 * DRIVE.bend) - 100) slow.push(tr.speed);
    });
    expect(worst).toBeLessThan(line.half + DRIVE.beside / 2);
    // Through the 68-degree corner at a road's pace; only the right angle costs it pace.
    expect(Math.min(...slow)).toBeGreaterThan(DRIVE.road * 0.98);
    expect(t.y).toBeGreaterThan(b.y + 400);
  });

  test("setting off up a lane from its mouth on a road, it goes a lane's pace, never a road's", () => {
    const main = road([
      { x: -400, y: 0 },
      { x: 2000, y: 0 },
    ]);
    const lane = road(
      [
        { x: 0, y: 0 },
        { x: 0, y: 2000 },
      ],
      "lane",
    );
    const t = new Trap(0, 0, Math.PI / 2, linesOf([main, lane]));
    let most = 0;
    drive(t, OPEN, [[0, 0, 1]], frames(60, 4), (tr) => {
      most = Math.max(most, tr.speed);
    });
    expect(most).toBeLessThan(DRIVE.lane * 1.01);
    expect(t.y).toBeGreaterThan(800);
  });

  test("at a fork the key held picks the branch nearer it, and the road straight on otherwise", () => {
    const main = road([
      { x: -200, y: 0 },
      { x: 3000, y: 0 },
    ]);
    const branch = road(
      [
        { x: 400, y: 0 },
        { x: 400 + 2000 * Math.cos(0.75), y: 2000 * Math.sin(0.75) },
      ],
      "lane",
    );
    const lines = linesOf([main, branch]);
    for (const [key, on] of [
      [[1, 1], branch],
      [[1, 0], main],
    ] as const) {
      const t = new Trap(0, 0, 0, lines);
      // Along the road, and the key for the way on held as the fork comes.
      drive(
        t,
        OPEN,
        [
          [0, 1, 0],
          [0.4, key[0], key[1]],
        ],
        frames(60, 2.5),
      );
      expect(fromLine(on, t)).toBeLessThan(on.half);
      expect(t.x).toBeGreaterThan(700);
    }
  });

  test("asked clearly across the road, it leaves it", () => {
    const line = road([
      { x: -200, y: 0 },
      { x: 5000, y: 0 },
    ]);
    const t = new Trap(0, 0, 0, linesOf([line]));
    drive(
      t,
      OPEN,
      [
        [0, 1, 0],
        [1.5, 0, 1],
      ],
      frames(60, 3),
    );
    expect(t.y).toBeGreaterThan(200);
  });

  test("its pace eases from the road's to the open ground's over about a second when it leaves the road, after a breath", () => {
    const line = road([
      { x: -200, y: 0 },
      { x: 2000, y: 0 },
    ]);
    const t = new Trap(0, 0, 0, linesOf([line]));
    const after: [number, number][] = [];
    drive(t, OPEN, [[0, 1, 0]], frames(60, 5), (tr, at) => {
      if (tr.x > 2000 + line.half + DRIVE.beside) after.push([at, tr.speed]);
    });
    const left = after[0]?.[0] ?? 0;
    const at = (s: number): number => after.find(([a]) => a >= left + s)?.[1] ?? 0;
    expect(at(DRIVE.breath * 0.8)).toBeGreaterThan(DRIVE.road * 0.97);
    expect(at(DRIVE.breath + 1.2)).toBeLessThan(DRIVE.off * 1.1);
    // Never a jolt: it sheds pace no faster than the whole change over half a second, frame to frame.
    const drops = after.slice(1).map(([, v], k) => (after[k]?.[1] ?? v) - v);
    expect(Math.max(...drops)).toBeLessThan(((DRIVE.road - DRIVE.off) * 2) / 60);
  });
});

describe("the trap's steering", () => {
  test("the same keys held for the same time take it the same distance at 30, 60 and 144 frames a second and on jittering frames", () => {
    const ends: Place[] = [];
    for (const dts of [frames(30, 4), frames(60, 4), frames(144, 4), frames("jitter", 4)]) {
      const t = new Trap(0, 0, 0, NO_LINES);
      drive(
        t,
        OPEN,
        [
          [0.11, 1, 0],
          [1.31, 1, 1],
          [2.21, 0, 0],
        ],
        dts,
      );
      ends.push({ x: t.x, y: t.y });
    }
    const spread = (f: (p: Place) => number): number => Math.max(...ends.map(f)) - Math.min(...ends.map(f));
    expect(
      Math.max(
        spread((p) => p.x),
        spread((p) => p.y),
      ),
    ).toBeLessThan(0.5);
  });

  test("a turn of less than a right angle costs it no speed", () => {
    const t = new Trap(0, 0, 0, NO_LINES);
    const speeds: number[] = [];
    drive(
      t,
      OPEN,
      [
        [0, 1, 0],
        [2, 1, 1],
      ],
      frames(60, 3),
      (tr, at) => {
        if (at > 1.9) speeds.push(tr.speed);
      },
    );
    expect(Math.min(...speeds)).toBeGreaterThan(DRIVE.off * 0.98);
  });

  test("asked back the way it came, it slows, turns where it stands and sets off, in a second", () => {
    const t = new Trap(0, 0, 0, NO_LINES);
    let back = Infinity;
    drive(
      t,
      OPEN,
      [
        [0, 1, 0],
        [2, -1, 0],
      ],
      frames(60, 4),
      (tr, at) => {
        if (at > 2 && back === Infinity && Math.cos(tr.head) < -0.95 && tr.speed > DRIVE.off / 2) back = at - 2;
      },
    );
    expect(back).toBeLessThan(1);
  });

  test("let go, it draws up and stands on a whole pixel", () => {
    const t = new Trap(0.4, 0.7, 0.3, NO_LINES);
    drive(
      t,
      OPEN,
      [
        [0, 1, 1],
        [1.5, 0, 0],
      ],
      frames(144, 3.5),
    );
    expect(t.speed).toBe(0);
    expect([Number.isInteger(t.x), Number.isInteger(t.y), t.drawX, t.drawY]).toEqual([true, true, t.x, t.y]);
  });

  test("met head on a pixel and a half off its middle, a trunk never stops it: it rounds it and goes on", () => {
    const t = new Trap(300, 100, 0, NO_LINES);
    let stood = 0;
    drive(t, POST, [[0, 1, 0]], frames(60, 3), (tr, at) => {
      if (at > 0.3 && tr.speed < DRIVE.off / 10) stood += 1 / 60;
      expect(unsound(POST, tr.x, tr.y)).toBeNull();
    });
    expect(t.x).toBeGreaterThan(450);
    expect(stood).toBeLessThan(0.25);
  });
});

/** A wall from x = 200 to 216, with a gap from y = 300 to 360 when `gap`. */
const wall = (gap: boolean): Solid => ({
  version: () => 0,
  at: (x, y) => (x >= 200 && x < 216 && !(gap && y >= 300 && y < 360) ? IN_THE_WAY : null),
});

/** Walls a tile thick at x = 200, 400, 600 and 800, their gaps at the bottom and the top in turn: a search of 1,200 squares gets through one at a time. */
const COMB: Solid = {
  version: () => 0,
  at: (x, y) => {
    const k = Math.round(x / 200);
    if (k < 1 || k > 4 || Math.abs(x - k * 200) >= 8) return null;
    const gap = k % 2 === 1 ? y >= 260 && y < 320 : y >= -120 && y < -60;
    return gap ? null : IN_THE_WAY;
  },
};

describe("the trap driven by itself", () => {
  test("driven to a place it reaches by a way planned for a trap, and stands there", () => {
    const t = new Trap(40, 100, 0, NO_LINES);
    expect(t.driveAlong(wall(true), [{ x: 400, y: 100 }], 20_000)?.whole).toBe("whole");
    drive(t, wall(true), [], frames(60, 8), (tr) => expect(blocked(wall(true), tr.x, tr.y, tr.x, tr.y)).toBeNull());
    expect(Math.hypot(t.x - 400, t.y - 100)).toBeLessThan(1);
    expect(t.bound).toBeNull();
  });

  test("at a road's pace, it slows in time for a right angle up a passage three tiles wide, and takes it without a bump", () => {
    // A road 3 tiles wide eastward for 3,000 pixels, then up a passage as wide to the north; all else solid.
    const passage: Solid = {
      version: () => 0,
      at: (x, y) =>
        (y >= 76 && y < 124 && x >= 0 && x < 3048) || (x >= 3000 && x < 3048 && y >= -1600 && y < 124)
          ? null
          : IN_THE_WAY,
    };
    const bumps = { n: 0 };
    const [corner, end] = [
      { x: 3024, y: 100 },
      { x: 3024, y: -1400 },
    ];
    const t = new Trap(40, 100, 0, linesOf([road([{ x: 0, y: 100 }, corner, end])]), () => void bumps.n++);
    expect(t.driveAlong(passage, [corner, end], 20_000)?.whole).toBe("whole");
    let top = 0;
    drive(
      t,
      passage,
      [],
      frames(60, 12),
      (tr) => void (top = Math.max(top, tr.speed)),
      () => true,
    );
    expect(top).toBeGreaterThan(DRIVE.road * 0.97);
    expect([bumps.n, Math.round(t.x), Math.round(t.y)]).toEqual([0, 3024, -1400]);
  });

  test("at a road's pace on open ground, it brakes for a right angle in time, and keeps the arc's pace until out of it", () => {
    // Stops 384 pixels apart east to a junction, then north; the road runs on 200 pixels past it. Nothing is solid: no wall brakes it.
    const junction = { x: 3072, y: 100 };
    const stops = [
      ...Array.from({ length: 8 }, (_, k) => ({ x: 384 * (k + 1), y: 100 })),
      ...Array.from({ length: 4 }, (_, k) => ({ x: junction.x, y: 100 - 384 * (k + 1) })),
    ];
    const lines = linesOf([
      road([{ x: 0, y: 100 }, junction, { x: junction.x, y: 100 - 384 * 4 - 200 }]),
      road([junction, { x: junction.x + 200, y: 100 }]),
    ]);
    const t = new Trap(40, 100, 0, lines);
    t.driveAlong(OPEN, stops, 20_000);
    // A right angle rounded on the arc within 12 pixels of the junction (`CUT`): a radius of 29, beginning 29 pixels
    // before it, taken at 4 radians a second.
    const radius = CUT / (1 / Math.cos(Math.PI / 4) - 1);
    const allowed = DRIVE.turn * radius;
    const seen = { top: 0, entering: -1, east: 0, leaving: 0 };
    drive(t, OPEN, [], frames(60, 14), (tr) => {
      seen.top = Math.max(seen.top, tr.speed);
      // Its pace as it comes into the turn: the first frame on the arc, within its radius of the junction.
      if (seen.entering < 0 && Math.hypot(tr.x - junction.x, tr.y - junction.y) < radius) seen.entering = tr.speed;
      seen.east = Math.max(seen.east, tr.x - junction.x);
      // Its pace on the arc's second half, past its middle (a radius less a radius over the root of two short of the
      // junction, northward) and not yet out of it (a radius north of the junction).
      if (tr.y < junction.y - radius * (1 - Math.SQRT1_2) && tr.y > junction.y - radius)
        seen.leaving = Math.max(seen.leaving, tr.speed);
    });
    expect(seen.top).toBeGreaterThan(DRIVE.road * 0.97);
    // The first frame within its radius may lie a frame's going short of where the arc begins: braking at its brake, a little faster.
    expect(seen.entering).toBeLessThan(Math.sqrt(allowed * allowed + 2 * DRIVE.brake * 3));
    // Past the corner's point it keeps the arc's pace until it is out of the arc.
    expect(seen.leaving).toBeLessThan(allowed * 1.02);
    // It turns at the junction, never runs on past it.
    expect(seen.east).toBeLessThan(24);
    expect([Math.round(t.x), Math.round(t.y)]).toEqual([junction.x, 100 - 384 * 4]);
  });

  test("planned on along a long road a piece at a time, it never turns round, never goes back and never stands until its end", () => {
    // 17,000 pixels of straight road, stops 384 pixels apart: planned in pieces (`trap-way.ts`, `REACH`), each on from the last one's end.
    const stops = Array.from({ length: 44 }, (_, k) => ({ x: 40 + 384 * (k + 1), y: 100 }));
    const end = stops.at(-1) ?? { x: 0, y: 0 };
    const t = new Trap(
      40,
      100,
      0,
      linesOf([
        road([
          { x: 0, y: 100 },
          { x: end.x + 400, y: 100 },
        ]),
      ]),
    );
    expect(t.driveAlong(OPEN, stops, 20_000)?.cut).toBe(true);
    const seen = { back: 0, stood: 0, west: 0 };
    let was = t.x;
    drive(t, OPEN, [], frames(60, 22), (tr) => {
      seen.back = Math.max(seen.back, was - tr.x);
      was = Math.max(was, tr.x);
      if (tr.speed === 0 && Math.hypot(tr.x - end.x, tr.y - end.y) > 1) seen.stood++;
      if (Math.cos(tr.head) < 0) seen.west++;
    });
    expect([seen.back, seen.west]).toEqual([0, 0]);
    expect(Math.hypot(t.x - end.x, t.y - end.y)).toBeLessThan(1);
    // Standing only once it is there (the frames before it set off, none).
    expect(seen.stood).toBe(0);
  });

  test("two points of its way nearer than two pixels are one: a right angle with a pixel-long stretch in it is a right angle", () => {
    const course = new Course({ x: 0, y: 100 }, [
      { x: 400, y: 100 },
      { x: 401, y: 99 },
      { x: 401, y: -300 },
    ]);
    expect(course.line.map((p) => [p.x, p.y])).toEqual([
      [0, 100],
      [401, 99],
      [401, -300],
    ]);
  });

  test("at a corner it stands and turns at, it turns once onto its way on and goes, never a hair short of it, back and forth", () => {
    // South, then a stretch a pixel and a half long east, then west: a corner it stands and turns at, read as a right
    // angle and the way on (the second playthrough's drive 2, 1,123 tiles from Home's gate).
    const t = new Trap(400, -400, Math.PI / 2, NO_LINES);
    t.driveAlong(
      OPEN,
      [
        { x: 400, y: 100 },
        { x: 401.4, y: 99.4 },
        { x: 0, y: 100 },
      ],
      20_000,
    );
    const seen = { turns: 0, since: Number.POSITIVE_INFINITY, stood: 0, most: 0 };
    drive(t, OPEN, [], frames(60, 12), (tr) => {
      if (tr.turningRound && seen.since > 30) seen.turns++;
      seen.since = tr.turningRound ? 0 : seen.since + 1;
      // Standing short of its end (turning onto its way, or held), the longest, in frames.
      seen.stood = tr.speed === 0 && tr.x > 20 ? seen.stood + 1 : 0;
      seen.most = Math.max(seen.most, seen.stood);
    });
    expect(seen.turns).toBe(0);
    expect(seen.most).toBeLessThan(30);
    expect(Math.hypot(t.x - 0, t.y - 100)).toBeLessThan(1);
  });

  test("braking onto a corner it stands and turns at, it slows by its brake a frame and no more, and turns there once, on it", () => {
    // South, then west: a right angle with a block standing inside it, so no arc round it is clear.
    const inside: Solid = {
      version: () => 0,
      at: (x, y) => (x >= 370 && x < 394 && y >= 70 && y < 94 ? IN_THE_WAY : null),
    };
    const t = new Trap(400, -800, Math.PI / 2, NO_LINES);
    t.driveAlong(
      inside,
      [
        { x: 400, y: 100 },
        { x: 0, y: 100 },
      ],
      20_000,
    );
    const seen = { was: 0, hardest: 0, turns: 0, turning: false };
    drive(t, inside, [], frames(60, 12), (tr) => {
      // Every frame's slowing but the last onto its end, which is short of a step.
      if (tr.x > 4) seen.hardest = Math.max(seen.hardest, (seen.was - tr.speed) * 60);
      seen.was = tr.speed;
      const turning = tr.speed === 0 && tr.turning;
      if (turning && !seen.turning) seen.turns++;
      seen.turning = turning;
    });
    expect(seen.hardest).toBeLessThan(DRIVE.brake * 1.15);
    expect(seen.turns).toBe(1);
    expect(Math.hypot(t.x - 0, t.y - 100)).toBeLessThan(1);
  });

  test("its count of its way left never goes up for the leg of its way beside it: where it has come along its way only goes on", () => {
    // East 400 pixels, and back west eight pixels south of it: a lane's end and back, or two lanes side by side.
    const course = new Course({ x: 0, y: 100 }, [
      { x: 400, y: 100 },
      { x: 400, y: 108 },
      { x: 0, y: 108 },
    ]);
    const lefts: number[] = [];
    // Along it, and back along the leg beside, a little to the out leg's side of its own (5 of 8 pixels off).
    for (let x = 0; x <= 400; x += 8) lefts.push(course.left({ x, y: 100 }));
    for (let x = 400; x >= 40; x -= 8) lefts.push(course.left({ x, y: 103 }));
    const ups = lefts.filter((l, k) => k > 0 && l > (lefts[k - 1] ?? l) + 1);
    expect(ups).toEqual([]);
  });

  test("its way on asked for three seconds of a road's pace ahead, an answer a second and a half late never makes it slow or stand on a long road", () => {
    // 30,000 pixels of straight road, planned in pieces (`PLAN_MOST`), each answer held a second and a half once found
    // (`answering`): of the three seconds, its braking distance takes half a second, the search its frames.
    const stops = Array.from({ length: 78 }, (_, k) => ({ x: 40 + 384 * (k + 1), y: 100 }));
    const end = stops.at(-1) ?? { x: 0, y: 0 };
    const t = new Trap(
      40,
      100,
      0,
      linesOf([
        road([
          { x: 0, y: 100 },
          { x: end.x + 400, y: 100 },
        ]),
      ]),
    );
    answering.after = 90;
    try {
      expect(t.driveAlong(OPEN, stops, 20_000)?.cut).toBe(true);
      const seen = { up: false, slowest: Number.POSITIVE_INFINITY, stood: 0 };
      drive(t, OPEN, [], frames(60, 40), (tr) => {
        // Each frame's share of the searches begins, as the page's does (`Abroad.step`): a frame counted toward the hold.
        sliceBegins();
        seen.up ||= tr.speed > DRIVE.road * 0.95;
        // Up to its pace, until it brakes for its end (its braking distance, and a little).
        if (seen.up && end.x - tr.x > 800) seen.slowest = Math.min(seen.slowest, tr.speed);
        if (tr.speed === 0 && Math.hypot(tr.x - end.x, tr.y - end.y) > 1) seen.stood++;
      });
      expect(seen.slowest).toBeGreaterThan(DRIVE.road * 0.95);
      expect(seen.stood).toBe(0);
      expect(Math.hypot(t.x - end.x, t.y - end.y)).toBeLessThan(1);
    } finally {
      // The frame's share as a test has it again: never spent.
      [answering.after] = [0, sliceBegins(Number.POSITIVE_INFINITY)];
    }
  });

  test("sent elsewhere at a road's pace, it drives on to where it can stand, turns round once for a place behind, and goes there", () => {
    const lines = linesOf([
      road([
        { x: 0, y: 100 },
        { x: 12_000, y: 100 },
      ]),
    ]);
    const t = new Trap(4000, 100, 0, lines);
    t.driveAlong(OPEN, [{ x: 11_000, y: 100 }], 20_000);
    drive(
      t,
      OPEN,
      [],
      frames(60, 3),
      () => {},
      () => true,
    );
    expect(t.speed).toBeGreaterThan(DRIVE.road * 0.95);
    const back = { x: 2000, y: 100 };
    t.redirect(OPEN, found(back), 20_000, back, () => {});
    // A turn round, however often its latch lets go and takes hold again within half a second.
    const seen = { turns: 0, since: Number.POSITIVE_INFINITY };
    drive(t, OPEN, [], frames(60, 12), (tr) => {
      if (tr.turningRound && seen.since > 30) seen.turns++;
      seen.since = tr.turningRound ? 0 : seen.since + 1;
    });
    expect(seen.turns).toBe(1);
    expect(Math.hypot(t.x - back.x, t.y - back.y)).toBeLessThan(2);
  });

  test("sent further on its way at a road's pace, it never slows for it", () => {
    const lines = linesOf([
      road([
        { x: 0, y: 100 },
        { x: 20_000, y: 100 },
      ]),
    ]);
    const t = new Trap(40, 100, 0, lines);
    t.driveAlong(OPEN, [{ x: 9000, y: 100 }], 20_000);
    drive(
      t,
      OPEN,
      [],
      frames(60, 3),
      () => {},
      () => true,
    );
    const on = { x: 18_000, y: 100 };
    t.redirect(OPEN, found(on), 20_000, on, () => {});
    let least = Number.POSITIVE_INFINITY;
    drive(
      t,
      OPEN,
      [],
      frames(60, 4),
      (tr) => void (least = Math.min(least, tr.speed)),
      () => true,
    );
    expect(least).toBeGreaterThan(DRIVE.road * 0.95);
  });

  test("stopped on a way that doubles back, it plans again on from the stops still ahead, never back through one it passed", () => {
    // East to A, south to B, west to C, north to D, then east to E: on the last leg it passes near A again, and a post
    // it did not know of stops it there. The stop nearest it then is A, passed long before.
    const [a, b, c, d, e] = [
      { x: 400, y: 0 },
      { x: 400, y: 200 },
      { x: 0, y: 200 },
      { x: 0, y: 20 },
      { x: 800, y: 20 },
    ];
    const post: Solid = {
      version: () => 0,
      at: (x, y) => (x >= 330 && x < 340 && y >= 8 && y < 32 ? IN_THE_WAY : null),
    };
    const t = new Trap(0, 0, 0, NO_LINES);
    expect(t.driveAlong(OPEN, [a, b, c, d, e], 20_000)?.whole).toBe("whole");
    const seen = { atC: false, passedD: false, backSouth: 0 };
    drive(t, post, [], frames(60, 30), (tr) => {
      seen.atC ||= tr.x < 40 && tr.y > 150;
      seen.passedD ||= seen.atC && tr.y < 60;
      if (seen.passedD && tr.y > 100) seen.backSouth++;
    });
    expect(seen).toEqual({ atC: true, passedD: true, backSouth: 0 });
    expect(Math.hypot(t.x - e.x, t.y - e.y)).toBeLessThan(2);
  });

  test("stopped on its way by what it did not know of, it plans again from where it is with that counted solid", () => {
    const t = new Trap(40, 100, 0, NO_LINES);
    t.driveAlong(OPEN, [{ x: 400, y: 100 }], 20_000);
    drive(t, wall(true), [], frames(60, 14));
    expect(Math.hypot(t.x - 400, t.y - 100)).toBeLessThan(2);
  });

  test("sent past what one search reaches, it plans on from where that search came to, and gets there", () => {
    const said: string[] = [];
    const t = new Trap(
      40,
      100,
      0,
      NO_LINES,
      () => {},
      (text) => void said.push(text),
    );
    expect(t.driveAlong(COMB, [{ x: 960, y: 100 }], 1200)?.whole).toBe("near");
    drive(t, COMB, [], frames(60, 20));
    expect(Math.hypot(t.x - 960, t.y - 100)).toBeLessThan(1);
    expect(said).toEqual([]);
  });

  test("sent where no way reaches, it drives as near as it can and says it can get no nearer, never stops part way in silence", () => {
    const said: string[] = [];
    const t = new Trap(
      40,
      100,
      0,
      NO_LINES,
      () => {},
      (text) => void said.push(text),
    );
    expect(t.driveAlong(wall(false), [{ x: 400, y: 100 }], 600)?.whole).toBe("near");
    drive(t, wall(false), [], frames(60, 20));
    expect(said).toEqual([NEAREST]);
    expect(t.bound).toBeNull();
    expect(t.x).toBeGreaterThan(180);
  });

  test("its last leg, to the place itself, finding no way, its way ends short: as near as it gets, never a way that leads there", () => {
    // A stop by a wall and the place behind it: no way round from the stop, nor any nearer.
    const plan = planTrapWay(
      wall(false),
      { x: 40, y: 100 },
      [
        { x: 190, y: 100 },
        { x: 240, y: 100 },
      ],
      600,
    );
    expect([plan?.whole, plan?.reached]).toEqual(["near", 1]);
  });

  test("stopped three times over, it stops and says so", () => {
    const said: string[] = [];
    const t = new Trap(
      40,
      100,
      0,
      NO_LINES,
      () => {},
      (text) => void said.push(text),
    );
    t.driveAlong(OPEN, [{ x: 400, y: 100 }], 20_000);
    drive(t, wall(false), [], frames(60, 20));
    expect(said).toEqual([STUCK]);
    expect(t.bound).toBeNull();
    expect(t.x).toBeLessThan(200);
  });
});
