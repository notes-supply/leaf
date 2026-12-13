import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { coilsAndBulbs } from "./boxproof.ts";
import { benchBlock, benchDesign, designYard, keep, measureAll } from "./designed.ts";
import { must } from "./yards.ts";

const gear = F.item("gear");
const line: F.Piece[] = [
  { kind: F.CRATE, x: 1, y: 2, dir: 0, span: 0 },
  { kind: F.BENCH, x: 2, y: 2, dir: 0, span: 0, recipe: gear },
  { kind: F.CRATE, x: 3, y: 2, dir: 0, span: 0, open: false },
];

function save(y: F.Yard, layout: F.Piece[]) {
  const cmd = F.readCommand({
    ...F.writeAct({ do: "saveInterior", layout, tall: false }),
    tick: y.tick,
    made: { outs: [999999] },
  });
  if (!cmd) throw new Error("Unreadable workshop");
  return F.play(y, cmd, 0);
}

function clockedBench(pieces: readonly F.Piece[], n: number, d: number) {
  return pieces.map((p) => (p.kind === F.BENCH ? { ...p, clock: { n, d } } : p));
}

test("the workshop refuses even a fractional boost with slots free, and keeps an underclock", () => {
  const y = designYard();
  y.open = { ...y.open, overclock: true, slots: 5, underclock: true };
  const before = F.encode(y);
  for (const layout of [clockedBench(line, 1000001, 1000000), clockedBench(line, 5, 2)]) {
    expect(typeof F.testInterior(y.open, layout, false)).toBe("string");
    expect(save(y, layout)).toHaveProperty("refused");
  }
  expect(F.encode(y)).toEqual(before);
  expect(save(y, clockedBench(line, 1, 2))).not.toHaveProperty("refused");
  measureAll(y);
  const d = y.designs[0];
  if (!d) throw new Error("Missing design");
  expect(F.designReading(d).outs).toEqual([{ item: gear, a: 15 }]);
});

test("copying a boosted bench leaves its slots on the source and measures every Factory at normal speed", () => {
  const y = designYard();
  y.open = { ...y.open, overclock: true, slots: 5, underclock: true };
  const tiles = benchBlock(y);
  const bench = F.at(y, 10, 5);
  must(y, { do: "clock", tiles: [bench], n: 2, d: 1 });
  expect(keep(y, tiles)).toBeNull();
  const d = y.designs[0];
  if (!d) throw new Error("Missing design");
  expect(F.designReading(d).outs).toEqual([{ item: gear, a: 30 }]);
  expect(d.pieces.some((p) => p.clock)).toBe(false);
  for (const x of [25, 30]) {
    must(y, { do: "build", kind: "box", x, y: 15, dir: 0, design: d.id, clock: { n: 2, d: 1 } });
    const i = F.at(y, x, 15);
    expect(F.clockAt(y.holders, F.holderOf(y, i))).toBeNull();
    const group = [bench, i + 1];
    expect(F.play(y, { do: "clock", tiles: group, n: 3, d: 2, tick: y.tick })).toHaveProperty("refused");
    expect(
      F.play(y, {
        do: "clocks",
        tiles: group,
        each: [
          { n: 1, d: 1 },
          { n: 10001, d: 10000 },
        ],
        tick: y.tick,
      }),
    ).toHaveProperty("refused");
    must(y, { do: "clock", tiles: [i], n: 1, d: 2 });
  }
  expect(F.clockAt(y.holders, F.holderOf(y, bench))).toEqual({ n: 2, d: 1 });
  expect(F.slotsUsed(y)).toBe(2);
});

test("an older boosted design stays put and can move, but only a normalised copy can be built anew", () => {
  const y = designYard();
  const d = benchDesign();
  y.designs.push(d, { ...d, id: 2 });
  y.designsMade = 2;
  for (const id of [1, 2]) must(y, { do: "build", kind: "box", x: 20 + 5 * id, y: 15, dir: 0, design: id });
  const old = { ...d, pieces: clockedBench(d.pieces, 2, 1) };
  const made = F.measureDesign(old);
  if (typeof made === "string") throw new Error(made);
  y.designs[0] = { ...old, made };
  const saved = F.encode(y);
  const back = F.decode(saved, y.land);
  if (!back) throw new Error("Did not read back");
  expect(F.encode(back)).toBe(saved);
  expect(F.boxesOf(back, 1)).toBe(1);
  const at = F.at(back, 25, 15);
  expect(F.play(back, { do: "copy", tiles: [at], turns: 0, x: 35, y: 15, tick: back.tick })).toHaveProperty("refused");
  expect(F.swapBox(back, 30, 15, 1, Infinity).ok).toBe(false);
  expect(F.move(back, [at], 0, 35, 15)).toBeNull();
  expect(save(back, F.inside(old, 34, 26))).not.toHaveProperty("refused");
  measureAll(back);
  expect(F.build(back, F.BOX, 25, 15, 0, Infinity, { design: 3 }).ok).toBe(true);
  expect(back.designs.map((o) => F.designReading(o).outs[0]?.a)).toEqual([60, 30, 30]);
});

test("a workshop runs on test supplies and saves only the machinery for Leaf to measure", () => {
  const y = designYard();
  const before = F.encode(y);
  const trial = F.testInterior(y.open, line, false);
  if (typeof trial === "string") throw new Error(trial);
  for (let t = 0; t < 620; t++) trial.step();
  expect(trial.outs[gear]).toBe(30);
  expect(trial.outputs.get(F.holderOf(trial.yard, F.at(trial.yard, 3, 2)))).toMatchObject({ item: gear, count: 30 });
  expect(F.encode(y)).toEqual(before);
  expect(save(y, line)).toMatchObject({ coins: [] });
  expect(F.toMeasure(y)).toHaveLength(1);
  expect(measureAll(y)).toMatchObject([{ kind: "measured" }]);
  const d = y.designs[0];
  if (!d) throw new Error("Missing design");
  expect(F.designReading(d).outs).toEqual([{ item: gear, a: 30 }]);
  expect(F.designPrice(d)).toBe(F.KIND_INFO[F.BENCH]?.cost ?? -1);
  expect(F.decode(F.encode(y), y.land)?.designs[0]).toEqual(d);
});

test("stepping inside and saving a copy preserves both lines and every standing Factory", () => {
  const y = designYard();
  for (const original of [benchDesign(), coilsAndBulbs()]) {
    const layout = F.inside(original, 34, 26);
    expect(save(y, layout)).not.toHaveProperty("refused");
    measureAll(y);
    const d = y.designs.at(-1);
    if (!d) throw new Error("Missing design");
    expect(F.designReading(d)).toEqual(F.designReading(original));
    expect(F.build(y, F.BOX, 5 * d.id, 20, 0, Infinity, { design: d.id }).ok).toBe(true);
    expect(save(y, line)).not.toHaveProperty("refused");
    expect(F.boxesOf(y, d.id)).toBe(1);
    expect(F.designOf(y, d.id)).toEqual(d);
  }
});

test("a workshop refuses locked, overlapping, off-floor and disconnected pieces atomically", () => {
  const locked = designYard(6);
  expect(save(locked, line)).toHaveProperty("refused");
  const y = designYard();
  const before = F.encode(y);
  for (const p of [
    { kind: F.GATHERING, x: 5, y: 5 },
    { kind: F.BELT, x: 2, y: 2 },
    { kind: F.BELT, x: 33, y: 5 },
    { kind: F.CRATE, x: 5, y: 5 },
    { kind: F.BOX, x: 5, y: 5 },
  ] as const)
    expect(save(y, [...line, { ...p, dir: 0, span: 0 }])).toHaveProperty("refused");
  expect(save(y, line.slice(0, 2))).toHaveProperty("refused");
  expect(F.encode(y)).toEqual(before);
});
