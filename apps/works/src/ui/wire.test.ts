/**
 * Tier 5 on the page: the breaker's card (what it breaks a minute at each grade, and its mix of 20 in
 * order, the next picked out on one standing), and what it breaks into.
 */
import { expect, test } from "bun:test";

import {
  at,
  BELT,
  BREAKER,
  build,
  buyPlot,
  create,
  holderOf,
  item,
  LAND,
  MIX_OF,
  outsOf,
  plotOn,
  plotPrice,
  plotState,
  PYLON,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";

import { opened, useFakeLeaf } from "../../test/fake-leaf.ts";
import { breaker, outOf } from "../kinds/breaker.ts";
import { S } from "../state.ts";
import { setTool } from "../tools.ts";
import { madeRows } from "./made.ts";
import { printOf } from "./prints.ts";
import { itemRef, machineRef, tileRef } from "./refs.ts";

useFakeLeaf();

const WORKINGS = plotOn(LAND, "workings");

/** A yard past tier 4's commission (or with `tier` 6, all of tier 5 known) that owns today's nine plots and The Old Workings, with a mouse. */
function workings(tier = 5): Yard {
  const y = create({ seed: 5, tier });
  for (let more = true; more;) {
    const p = y.land.plots.find((q) => q.ring === 1 && plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) buyPlot(y, p.plot, plotPrice(y, p.plot), Infinity);
  }
  y.cleared.push(WORKINGS);
  buyPlot(y, WORKINGS, plotPrice(y, WORKINGS), Infinity);
  y.history = [];
  S.finger = false;
  setTool(null);
  return y;
}

test("the breaker's card says what it breaks a minute at each grade, and its mix of 20 in order", async () => {
  await opened(workings(6), 1_000);
  expect([1, 2, 3].map((g) => breaker.pace?.(BREAKER, g)?.value)).toEqual(["100 /min", "150 /min", "200 /min"]);
  const gives = MIX_OF[BREAKER]?.gives ?? [];
  const print = printOf(machineRef(BREAKER));
  const [row] = print?.card === "machine" ? (breaker.rows?.(print) ?? []) : [];
  expect([row?.label, row?.look, row?.things.length, row?.things.some((t) => t.lit)]).toEqual([
    "Gives, in this order",
    "icons",
    20,
    false,
  ]);
  expect(row?.things.map((t) => t.ref)).toEqual(gives.map((k) => `item:${k}`));
});

test("a standing breaker's card picks out the next thing of its mix it gives", async () => {
  const y = workings(6);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const i = at(y, (corner?.x ?? 0) + 2, (corner?.y ?? 0) + 9);
  if (!build(y, BREAKER, i % y.land.w, Math.floor(i / y.land.w), 0, Infinity).ok) throw new Error("no breaker");
  y.holders.mix[holderOf(y, i)] = 5;
  await opened(y, 1_000);
  const print = printOf(tileRef(i));
  const [row] = print?.card === "standing" ? (breaker.standing?.rows?.(print) ?? []) : [];
  expect([row?.label, row?.things.flatMap((t, n) => (t.lit ? [n] : []))]).toEqual(["Gives, in this order", [5]]);
});

test("a breaker's chute is drawn at its way out whichever way it faces, placed or about to be", () => {
  const y = workings(6);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const outs = ([0, 1, 2, 3] as const).map((d) => {
    const [x, z] = [(corner?.x ?? 0) + 1 + 3 * d, (corner?.y ?? 0) + 10];
    expect(build(y, BREAKER, x, z, d, Infinity).ok).toBe(true);
    const o = outsOf(y, at(y, x, z))[0];
    if (!o) throw new Error("a breaker with no way out");
    // The preview's, from the way alone, is the standing one's.
    expect(outOf(d)).toEqual([o.dx, o.dy, o.way]);
    return outOf(d).slice(0, 2).join(",");
  });
  expect(new Set(outs).size).toBe(4);
});

/** Each thing of a row as its picture's ref and its note: "item:31 40 /min". */
const noted = (row: Row | undefined): string[] =>
  (row?.things ?? []).map((t) => `${t.ref} ${typeof t.note === "string" ? t.note : ""}`);
/** Pylons down to The Old Workings from the depot. */
function pylons(y: Yard): void {
  // From the yard plot's corner (`LAND.origin`), so that the land may grow round it.
  const [x0, z0] = LAND.origin;
  for (const z of [10, 14, 18, 22, 26, 30]) build(y, PYLON, x0 + 10, z0 + z, 0, Infinity);
  for (const x of [6, 2]) build(y, PYLON, x0 + x, z0 + 32, 0, Infinity);
}

test("the breaker's card gives each thing a minute at its grade; a standing one what it gives now, no more than its belt carries", async () => {
  const y = workings(6);
  pylons(y);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const [x, z] = [(corner?.x ?? 0) + 2, (corner?.y ?? 0) + 9];
  expect(build(y, BREAKER, x, z, 0, Infinity).ok).toBe(true);
  // A grade III breaker onto a grade I belt: 150 a minute of its 200.
  y.grade[at(y, x, z)] = 3;
  expect(build(y, BELT, x + 2, z, 0, Infinity).ok).toBe(true);
  await opened(y, 1_000);
  const things = (["copper", "ingot", "glass", "slag", "gear"] as const).map((n) => itemRef(item(n)));
  const each = (values: readonly string[]): string[] => things.map((t, n) => `${t} ${values[n] ?? ""} /min`);
  const machine = printOf(machineRef(BREAKER));
  const [, flat] = machine?.card === "machine" ? (breaker.rows?.(machine) ?? []) : [];
  expect([flat?.label, noted(flat)]).toEqual(["A minute", each(["40", "25", "15", "15", "5"])]);
  // 8, 5, 3, 3 and 1 of every 20 of the 150 its belt carries, as every rate is said.
  const standing = printOf(tileRef(at(S.world, x, z)));
  const [, now] = standing?.card === "standing" ? (breaker.standing?.rows?.(standing) ?? []) : [];
  expect([standing?.card === "standing" && standing.rate, noted(now)]).toEqual([
    150,
    each(["60", "38", "23", "23", "7.5"]),
  ]);
});

test("copper's and slag's cards say what they are broken from and in what, as a recipe's say what makes them", async () => {
  await opened(workings(6), 1_000);
  for (const [name, each] of [
    ["copper", "40 /min"],
    ["slag", "15 /min"],
  ] as const) {
    const print = printOf(itemRef(item(name)));
    const rows = print?.card === "item" ? madeRows(print) : [];
    expect(rows.map((r) => [r.label, noted(r)])).toEqual([
      ["Broken from", [`${itemRef(item("salvage"))} `]],
      ["In", [`${machineRef(BREAKER)} ${each}`]],
    ]);
  }
});
