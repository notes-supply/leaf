import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { coilsAndBulbs } from "./boxproof.ts";
import { benchDesign, designYard, measureAll } from "./designed.ts";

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

test("a workshop runs on test supplies and saves only the machinery for Leaf to measure", () => {
  const y = designYard();
  const before = F.encode(y);
  const floor = F.interiorFloor(y.open, line, false);
  if (typeof floor === "string") throw new Error(floor);
  const trial = F.testInterior(floor, line);
  if (typeof trial === "string") throw new Error(trial);
  for (let t = 0; t < 620; t++) trial.step();
  expect(trial.outs[gear]).toBe(30);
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
