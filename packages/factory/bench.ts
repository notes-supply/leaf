/**
 * What a yard costs: `bun bench.ts [--short] [--hours] [--lines] [--hops] [--factories]`.
 *
 * Yards made by the scale study's generator with commands: about 6,000 pieces on 112 by 84, and
 * about 10,000 on 160 by 120. Each is run 3,000 ticks first, as a yard in play would be kept.
 * Times are medians, in milliseconds, the beat's (tier 8's pass over every charged cell, once in 200
 * ticks) beside the tick's. Nothing is asserted here; the budgets are tests.
 *
 * Then the work of catching a yard up, as Leaf does for one its owner left: each staged yard, the
 * generated yard of about 1,000 pieces, a ring of 40 belts with 4 growers on it (tier 7), a launch pad
 * with 10 chargers and 4 belts of cells (tier 8), and each
 * save run on for eight hours of ticks, in
 * milliseconds of work for each hour of the yard's time, the best of three. And lines that never
 * wait: three of 41 belts each, from crates full of planks into the depot, in milliseconds for 1,500
 * ticks of twenty copies, the median of nine. `--hours` prints those two tables alone, `--lines` the
 * last alone.
 */
import { heapStats } from "bun:jsc";

import * as F from "./src/index.ts";
import { put } from "./test/designed.ts";
import { generate } from "./test/gen.ts";
import { ringOfGrowers } from "./test/growers.ts";
import { bareLand, makeLand } from "./test/land.ts";
import { padYard } from "./test/launchyard.ts";
import { generated, must, saved, SAVES, staged, STAGES } from "./test/yards.ts";

const now = (): number => Bun.nanoseconds() / 1e6;
/** The median time of `f`, run for about `ms` and at least `least` times after a warm-up. */
function median(f: () => void, ms = 1500, least = 15): number {
  for (let k = 0; k < 3; k++) f();
  const times: number[] = [];
  const end = now() + ms;
  while (times.length < least || now() < end) {
    const t = now();
    f();
    times.push(now() - t);
  }
  return times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)] ?? Number.NaN;
}
const fmt = (n: number, d = 4): string => (n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toPrecision(d - 1));
/** The bytes held by what `make` makes and keeps, a hundred times over: the JS heap and the arrays' own memory. */
function heldBy(make: () => unknown, copies = 100): number {
  const kept: unknown[] = [];
  Bun.gc(true);
  const before = heapStats();
  for (let k = 0; k < copies; k++) kept.push(make());
  Bun.gc(true);
  const after = heapStats();
  const grew = after.heapSize + after.extraMemorySize - (before.heapSize + before.extraMemorySize);
  return kept.length > 0 ? grew : 0;
}
const pieces = (y: F.Yard): number => y.kind.filter((k) => k !== F.NONE).length;

function made(name: string, cols: number, rows: number, target: number): { name: string; y: F.Yard } {
  const t = now();
  const g = generate(makeLand(cols, rows, 7), target);
  console.error(`${name}: generated in ${fmt(now() - t)} ms with ${g.commands.length} commands`);
  for (let k = 0; k < 3000; k++) F.step(g.y);
  return { name, y: g.y };
}

function sizes(): void {
  const rows: string[][] = [];
  for (const { name, y } of [made("6000", 7, 7, 6000), made("10000", 10, 10, 10_000)]) {
    const packed = F.encode(y);
    const wire = F.rewire(y);
    rows.push([
      name,
      String(pieces(y)),
      fmt(median(() => F.step(y))),
      fmt(median(() => F.decode(packed, y.land), 1500, 5)),
      fmt(median(() => F.encode(y))),
      fmt(median(() => F.check(y))),
      fmt(median(() => F.beat(y, wire))),
      String(packed.length),
      String(F.bytesHeld(y)),
      fmt(heldBy(() => F.decode(packed, y.land)) / 100 / 1e6),
    ]);
    if (name === "6000" && !process.argv.includes("--short")) {
      const t = now();
      for (let k = 0; k < 288_000; k++) F.step(y);
      console.error(`eight hours (288,000 ticks) of the 6000 yard: ${fmt((now() - t) / 1000)} s`);
    }
  }
  console.log(
    "| yard | pieces | tick | decode | encode | check | beat, once in 200 ticks | kept, bytes | held, bytes | heap a yard, MB |",
  );
  console.log(`|${" ---: |".repeat(10)}`);
  for (const r of rows) console.log(`| ${r.join(" | ")} |`);
}

const HOURS = 8;
const HOUR = 36_000;

/** The work of running a yard on for eight hours, in milliseconds an hour: the best of three runs, each on a copy of it. */
function perHour(y: F.Yard): number {
  const text = F.encode(y);
  let best = Infinity;
  for (let run = 0; run < 3; run++) {
    const copy = F.decode(text, y.land);
    if (!copy) throw new Error("the yard does not read back");
    const t = now();
    for (let k = 0; k < HOURS * HOUR; k++) F.step(copy);
    best = Math.min(best, (now() - t) / HOURS);
  }
  return best;
}

function hours(): void {
  const yards: [string, F.Yard][] = [
    ...STAGES.map((s): [string, F.Yard] => [`staged ${s}`, staged(s)]),
    ["generated", generated().y],
    ["a ring of 40 belts with 4 growers", ringOfGrowers()],
    ["a launch pad, 10 chargers and 4 belts of cells", padYard()],
    ...SAVES.map((s): [string, F.Yard] => [`save ${s}`, saved(s)]),
  ];
  console.log("| yard | pieces | ms an hour |");
  console.log("| --- | ---: | ---: |");
  for (const [name, y] of yards) console.log(`| ${name} | ${pieces(y)} | ${fmt(perHour(y))} |`);
}

/** Three lines of 41 belts into the depot, each from a crate full of planks, which none of them empties in 1,500 ticks. */
function flowing(): F.Yard {
  const y = F.create({ land: bareLand(56, 15, [], [50, 7]), tier: 5, seed: 1 });
  for (const z of [6, 7, 8]) {
    must(y, { do: "build", kind: "crate", x: 7, y: z, dir: 0 });
    for (let x = 8; x <= 48; x++) must(y, { do: "build", kind: "belt", x, y: z, dir: 0 });
    const crate = F.holderOf(y, F.at(y, 7, z));
    for (let k = 0; k < y.open.crate; k++) F.put(y.holders, crate, F.item("plank"));
  }
  return y;
}

/** The work of 1,500 ticks of the flowing lines on twenty copies of them, the median of nine such runs. */
function lines(): void {
  const y = flowing();
  const text = F.encode(y);
  const times: number[] = [];
  let came = 0;
  for (let run = 0; run < 9; run++) {
    const copies = Array.from({ length: 20 }, () => F.decode(text, y.land) ?? y);
    const t = now();
    for (const copy of copies) for (let k = 0; k < 1500; k++) F.step(copy);
    times.push(now() - t);
    came = copies[0]?.depot[F.item("plank")] ?? 0;
  }
  console.log("| lines that never wait | ms for 1,500 ticks of 20 copies | planks in, each |");
  console.log("| --- | ---: | ---: |");
  console.log(
    `| three of 41 belts from full crates | ${fmt(times.toSorted((p, q) => p - q)[4] ?? Number.NaN)} | ${came} |`,
  );
}

/** Add 1,000 busy Arms to the largest stage. A pair of passing belts
 * facing each other stops the planks from escaping. Without Arms the same
 * feeders and receivers stay put. Open the other plots and supply full power
 * in every copy, leaving the stage's own pieces running. */
function hops(): void {
  const stage = staged("large");
  const plank = F.item("plank");
  const places: [number, number][] = [];
  stage.plots = stage.land.plots.map((p) => p.plot);
  stage.open = { ...stage.open, depot: 10_000, crate: 2048 };
  stage.lit.fill(1);
  stage.powered = true;
  // Keep the stage's lines clear of every test feed and landing.
  const free = (x: number, z: number) => {
    const i = F.at(stage, x, z);
    return (
      !F.ground(stage, x, z) &&
      stage.kind[i] === F.NONE &&
      [0, 1, 2, 3].every((d) => (stage.kind[F.toward(stage.land, i, d)] ?? F.NONE) === F.NONE)
    );
  };
  for (let z = 0; z + 1 < stage.land.h && places.length < 1000; z += 2) {
    for (let x = 0; x + 10 <= stage.land.w && places.length < 1000; x++) {
      if (![0, 1, 2, 3, 4, 5, 6, 7, 8, 9].every((d) => free(x + d, z) && free(x + d, z + 1))) continue;
      places.push([x, z], [x, z + 1]);
      x += 9;
    }
  }
  if (places.length !== 1000) throw Error("No room for 1,000 Arms");
  const cases = (
    [
      [null, 1],
      ["feeders", 4],
      [0, 1],
      [1, 1],
      [3, 1],
      [3, 3],
      [3, 4],
    ] as const
  ).map(([reach, pickup], order) => {
    const y = structuredClone(stage);
    const sinks: number[] = [];
    if (reach !== null)
      for (const [x, z] of places) {
        const base = x + 1 + pickup;
        const to = base + 1 + (reach === "feeders" ? 3 : reach);
        F.place(y, F.at(y, x, z), F.CRATE, 0);
        F.place(y, F.at(y, x + 1, z), F.BELT, z % 2 ? 3 : 1);
        F.place(y, F.at(y, to, z), F.CRATE, 0);
        F.setOpen(y, to, z, false);
        sinks.push(F.holderOf(y, F.at(y, to, z)));
        const r = F.holderOf(y, F.at(y, x, z));
        for (let i = 0; i < 1200; i++) F.put(y.holders, r, plank);
        if (reach !== "feeders") {
          const did = F.build(y, F.LEAPFROG, base, z, 0, Infinity, { pickup, reach, item: plank });
          if (!did.ok) throw Error(did.why);
        }
      }
    F.rewire(y);
    F.stepTo(y, y.tick + 800);
    const delivered = () => sinks.reduce((n, r) => n + F.held(y.holders, r, plank), 0);
    return { y, reach, pickup, order, delivered, before: delivered(), times: new Array<number>() };
  });
  // Rotate who goes first. Sample whole blocks to include pickups, landings and beats.
  for (let round = 0; round < 15; round++) {
    for (const c of cases) {
      const start = now();
      F.stepTo(c.y, c.y.tick + 560);
      c.times.push(((now() - start) * 1000) / 560);
    }
    const first = cases.shift();
    if (first) cases.push(first);
  }
  console.log("large + Arms | pickup / drop | pieces | median µs/tick | landed in 8,400 ticks");
  for (const c of cases.toSorted((a, b) => a.order - b.order)) {
    const landed = c.delivered() - c.before;
    console.log(
      typeof c.reach === "number" ? [c.pickup, c.reach + 1].join("/") : (c.reach ?? "stage"),
      pieces(c.y),
      c.times.toSorted((a, b) => a - b)[7]?.toFixed(2),
      landed,
    );
    if (typeof c.reach === "number" && landed !== (places.length * 8400 * 2) / F.hopWork(c.reach, c.pickup))
      throw Error("An Arm stalled");
  }
}

/** Continuous real deliveries, with one belt per tile across the west and east walls.
 * Every copy has two closed ends in the yard, so its neighbours cannot feed it. */
function factories(): void {
  const item = F.item("plank");
  console.log("shells side belts delivery/lane tick/us check/ms save/ms read/ms held/bytes save/bytes");
  for (const size of [F.FACTORY_SIZES[0], F.FACTORY_SIZES[2]])
    for (const count of [1, 10, 50]) {
      const y = F.create({ land: bareLand(66, 34, [], [31, 31]), tier: 9, seed: 1 });
      const incoming: number[] = [];
      for (let j = 0; j < 50; j++) {
        const x = 4 + 6 * (j % 10),
          z = 2 + 6 * Math.floor(j / 10);
        put(y, "pylon", x, z + 2, 0);
        if (j >= count) continue;
        put(y, size.kind, x, z, 0);
        const f = F.roomAtTile(y, F.at(y, x, z));
        if (!f) throw Error("No floor");
        for (const [k, p] of f.ports.entries()) {
          if (p.side !== 2 && p.side !== 0) continue;
          const t = F.outerTile(f, k) + (p.side === 2 ? -1 : 1);
          const a = t % y.land.w,
            b = Math.floor(t / y.land.w);
          put(y, "crate", a, b, 0);
          const r = F.holderOf(y, t);
          if (p.side === 2) {
            for (let i = 0; i < y.open.crate; i++) F.put(y.holders, r, item);
            const lane = Math.floor(p.inner / f.floor.land.w);
            for (let u = 1; u <= size.w; u++) put(f.floor, "belt", u, lane, 0);
          } else {
            F.setOpen(y, a, b, false);
            incoming.push(r);
          }
        }
      }
      const delivered = () => incoming.map((r) => F.held(y.holders, r, item));
      F.stepTo(y, y.tick + 200);
      const first = delivered();
      const times: number[] = [];
      for (let i = 0; i < 15; i++) {
        const start = now();
        F.stepTo(y, y.tick + 64);
        times.push(((now() - start) * 1000) / 64);
      }
      const perLane = delivered().map((n, j) => n - (first[j] ?? 0));
      if (perLane.some((n) => !n || n !== perLane[0])) throw Error("A line was not flowing: " + perLane.join(","));
      const bytes = F.encode(y);
      const other = F.decode(bytes, y.land);
      if (!other || F.check(other) !== F.check(y)) throw Error("Lost a running line");
      console.log(
        count,
        size.side,
        count * size.side * size.w,
        perLane[0],
        fmt(times.toSorted((a, b) => a - b)[7] ?? 0),
        fmt(median(() => F.check(y), 250)),
        fmt(median(() => F.encode(y), 250)),
        fmt(median(() => F.decode(bytes, y.land), 250, 5)),
        F.bytesHeld(y),
        bytes.length,
      );
    }
}

if (process.argv.includes("--factories")) factories();
else if (process.argv.includes("--hops")) hops();
else {
  if (!process.argv.includes("--hours")) sizes();
  if (!process.argv.includes("--lines")) hours();
  lines();
}
