/**
 * What a clocked machine makes arrives: every maker and recipe, at every grade, at 250% and at 100/3%,
 * fed all it needs and handing onto a grade IX belt emptied at its far end, delivers what its card says
 * (`machineRate`) to within one thing over 6,000 ticks. An assembler at 250% makes more than one a tick,
 * and hands on as many as it made.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const land = bareLand(40, 40, [], [38, 38]);
/** The belt's length, and how many tiles at its far end are emptied each tick: more than it carries a tick. */
const [LENGTH, END] = [14, 5];
const MAKERS = F.ALL_KINDS.filter((k) => F.hasClock(k) && (F.MADE_BY[k] ?? []).length > 0);

/** The tile a machine on its own tile `i` hands its finished things to, and the way that goes. */
function outOf(y: F.Yard, i: number): [number, number] {
  const outs = F.outsOf(y, i);
  const p = outs.findIndex((o) => !o.also);
  if (p >= 0) return [F.portTo(y, i, p), outs[p]?.way ?? 0];
  return [F.ahead(y, i), y.dir[i] ?? 0];
}

/** What arrives a minute at the belt's far end from a machine at a grade, a recipe and a clock, and what its card says: null where it may not make it. */
function delivered(k: F.Kind, grade: number, out: F.Item, n: number, d: number): [number, number] | null {
  const y = F.create({ land, tier: 11, seed: 1 });
  y.open = { ...y.open, underclock: true, overclock: true, slots: 1000, depot: 1_000_000 };
  if (!F.build(y, k, 18, 18, 0, Infinity, { grade }).ok) throw new Error(`no ${F.kindName(k)}`);
  if (F.setRecipe(y, 18, 18, out) !== null) return null;
  const i = F.at(y, 18, 18);
  const [first, way] = outOf(y, i);
  const belt: number[] = [];
  for (let s = 0, t = first; s < LENGTH; s++, t = F.toward(y.land, t, way)) {
    must(y, { do: "build", kind: "belt", x: t % y.land.w, y: Math.floor(t / y.land.w), dir: way, grade: 9 });
    belt.push(t);
  }
  y.lit.fill(1);
  y.powered = true;
  must(y, { do: "clock", tiles: [i], n, d });
  const r = F.holderOf(y, i);
  const rec = F.RECIPE[out];
  if (!rec) return null;
  let arrived = 0;
  for (let t = 0; t < 6600; t++) {
    rec.from.forEach((part, p) => {
      while (F.held(y.holders, r, part) < F.BUFFER * (rec.need[p] ?? 1) * F.timesOf(k, rec)) F.put(y.holders, r, part);
    });
    y.holders.also[r] = F.NONE;
    F.step(y);
    for (const b of belt.slice(-END))
      if (y.item[b] !== F.NONE) {
        y.item[b] = F.NONE;
        y.prog[b] = 0;
        // Counted from the 600th tick on, once the line is full: what arrives in 6,000 ticks, ten minutes.
        if (t >= 600) arrived++;
      }
  }
  return [arrived / 10, F.machineRate(y, i).effective];
}

describe("what a clocked machine makes arrives", () => {
  test.each([
    ["250%", 5, 2],
    ["100/3%", 1, 3],
  ] as const)(
    "every maker and recipe, at every grade, at %s, to within one thing in ten minutes",
    (_, n, d) => {
      const top = F.openOf(F.ALL_GOALS).kinds;
      let pairs = 0;
      const short: string[] = [];
      for (const k of MAKERS)
        for (let grade = 1; grade <= (top[k] ?? 1); grade++)
          for (const rec of F.MADE_BY[k] ?? []) {
            const got = delivered(k, grade, rec.out, n, d);
            if (!got) continue;
            pairs++;
            const [arrives, says] = got;
            if (Math.abs(arrives - says) * 10 > 1)
              short.push(`${F.kindName(k)} ${grade} ${F.itemName(rec.out)}: ${arrives} of ${says}`);
          }
      expect(short).toEqual([]);
      expect(pairs).toBeGreaterThan(80);
    },
    600_000,
  );
});
