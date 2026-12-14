/**
 * Tier 6 on the page: the still's card (what it distils a minute, its mix of 6 and what each way out
 * sends), the powerhouse's (what it burns), and the cards of what is
 * distilled, which say what it is distilled from and by which way out it leaves.
 */
import { expect, test } from "bun:test";

import {
  at,
  BREAKER,
  build,
  buyPlot,
  create,
  item,
  type ItemName,
  kind,
  LAND,
  locked,
  plotOn,
  plotPrice,
  plotState,
  PYLON,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";

import { opened, useFakeLeaf } from "../../test/fake-leaf.ts";
import { breaker } from "../kinds/breaker.ts";
import { powerhouse } from "../kinds/powerhouse.ts";
import { still } from "../kinds/still.ts";
import { S } from "../state.ts";
import { setTool } from "../tools.ts";
import { ownPace } from "./flow.ts";
import { madeRows } from "./made.ts";
import { printOf } from "./prints.ts";
import { itemRef, machineRef, tileRef } from "./refs.ts";

useFakeLeaf();

const STILL = kind("still");
const CRACKER = kind("cracker");
const POWERHOUSE = kind("powerhouse");
const WORKINGS = plotOn(LAND, "workings");

/** A yard with all of tier 6 known that owns today's nine plots and The Old Workings, with a mouse. */
function workings(): Yard {
  const y = create({ seed: 5, tier: 7 });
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

/** Pylons down to The Old Workings from the depot. */
function pylons(y: Yard): void {
  // From the yard plot's corner (`LAND.origin`), so that the land may grow round it.
  const [x0, z0] = LAND.origin;
  for (const z of [10, 14, 18, 22, 26, 30]) build(y, PYLON, x0 + 10, z0 + z, 0, Infinity);
  for (const x of [6, 2]) build(y, PYLON, x0 + x, z0 + 32, 0, Infinity);
}

/** A row as its things and their notes, and the tag of each that has one. */
const noted = (row: Row | undefined): string[] =>
  (row?.things ?? []).map(
    (t) => `${t.ref} ${typeof t.note === "string" ? t.note : ""}${t.tag === undefined ? "" : ` (${t.tag})`}`,
  );
const things = (names: readonly ItemName[]): string[] => names.map((n) => itemRef(item(n)));
/** A thing's card's rows of where it comes from, as labels and notes. */
function rowsOf(name: ItemName): (string | string[])[][] {
  const print = printOf(itemRef(item(name)));
  return (print?.card === "item" ? madeRows(print) : []).map((r) => [r.label, noted(r)]);
}

test("the still's card says what it distils a minute at each grade, its mix of 6, and what each way out sends a minute", async () => {
  await opened(workings(), 1_000);
  expect([1, 2, 3].map((g) => still.pace?.(STILL, g)?.value)).toEqual(["120 /min", "180 /min", "240 /min"]);
  const print = printOf(machineRef(STILL));
  const rows = print?.card === "machine" ? (still.rows?.(print) ?? []) : [];
  expect(rows.map((r) => [r.label, r.look ?? "list", noted(r)])).toEqual([
    [
      "Gives, in this order",
      "icons",
      things(["pitch", "creosote", "pitch", "spirit", "pitch", "creosote"]).map((t) => `${t} `),
    ],
    ["Outlet 1", "list", [`${itemRef(item("pitch"))} 60 /min`]],
    ["Outlet 2", "list", [`${itemRef(item("creosote"))} 40 /min`]],
    ["Outlet 3", "list", [`${itemRef(item("spirit"))} 20 /min`]],
  ]);
});

test("a standing still's and breaker's headline is the rate its rows are of: a still III distils 240 a minute", async () => {
  const y = workings();
  pylons(y);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const [x, z] = [(corner?.x ?? 0) + 4, (corner?.y ?? 0) + 10];
  const [bx, bz] = [(corner?.x ?? 0) + 8, (corner?.y ?? 0) + 2];
  expect([build(y, STILL, x, z, 0, Infinity).ok, build(y, BREAKER, bx, bz, 0, Infinity).ok]).toEqual([true, true]);
  y.grade[at(y, x, z)] = 3;
  y.grade[at(y, bx, bz)] = 3;
  await opened(y, 1_000);
  const standing = printOf(tileRef(at(S.world, x, z)));
  if (standing?.card !== "standing") throw new Error("no standing card");
  const rows = still.standing?.rows?.(standing) ?? [];
  for (const [straight, edge, first, last] of [
    [0, "east", "North", "South"],
    [1, "south", "East", "West"],
    [2, "west", "South", "North"],
    [3, "north", "West", "East"],
  ] as const) {
    const outlets = still.standing?.rows?.({ ...standing, straight })?.slice(1);
    expect(outlets?.map((row) => row.label)).toEqual([
      `${first} end of the ${edge} side`,
      `Middle of the ${edge} side`,
      `${last} end of the ${edge} side`,
    ]);
    expect(outlets?.map(noted)).toEqual(rows.slice(1).map(noted));
  }
  const headline = ownPace([still.pace?.(STILL, 3) ?? "none"], null, still.standing?.pace?.(standing) ?? null);
  expect([standing.rate, headline, rows.slice(1).map(noted)]).toEqual([
    240,
    [{ label: "Distils", value: "240 /min" }],
    [
      [`${itemRef(item("pitch"))} 120 /min`],
      [`${itemRef(item("creosote"))} 80 /min`],
      [`${itemRef(item("spirit"))} 40 /min`],
    ],
  ]);
  expect(rows[0]?.things.findIndex((t) => t.lit)).toBe(0);
  // The breaker the same: 200 a minute flat out at grade III, headline and rows alike.
  const broken = printOf(tileRef(at(S.world, bx, bz)));
  if (broken?.card !== "standing") throw new Error("no standing card");
  const [, each] = breaker.standing?.rows?.(broken) ?? [];
  expect([
    ownPace([breaker.pace?.(BREAKER, 3) ?? "none"], null, breaker.standing?.pace?.(broken) ?? null),
    noted(each)[0],
  ]).toEqual([[{ label: "Breaks", value: "200 /min" }], `${itemRef(item("copper"))} 80 /min`]);
});

test("the powerhouse's card says what it burns a minute of each fuel, heaviest first", async () => {
  await opened(workings(), 1_000);
  const print = printOf(machineRef(POWERHOUSE));
  const rows = print?.card === "machine" ? (powerhouse.rows?.(print) ?? []) : [];
  const fuels = things(["pitch", "creosote", "spirit"]);
  expect(rows.map((r) => [r.label, noted(r)])).toEqual([
    ["Burns, heaviest first", fuels.map((t, n) => `${t} ${["60", "40", "30"][n]} /min`)],
  ]);
});

test("what a still gives says it is distilled from tar and by which way out; creosote, made from pitch too, says so after", async () => {
  await opened(workings(), 1_000);
  const tar = [`${itemRef(item("tar"))} `];
  expect(rowsOf("pitch")).toEqual([
    ["Distilled from", tar],
    ["In", [`${machineRef(STILL)} 60 /min (outlet 1)`]],
  ]);
  expect(rowsOf("creosote")).toEqual([
    ["Distilled from", tar],
    ["In", [`${machineRef(STILL)} 40 /min (outlet 2)`]],
    ["Made from", [`${itemRef(item("pitch"))} `]],
    ["In", [`${machineRef(CRACKER)} 60 /min`]],
  ]);
  // A thing the breaker gives as well as a machine makes: the recipe first, then the mix.
  const ingot = rowsOf("ingot");
  expect(ingot.map(([label]) => label)).toEqual(["Made from", "In", "Broken from", "In"]);
  expect(ingot[3]).toEqual(["In", [`${machineRef(kind("breaker"))} 25 /min`]]);
});

test("before the still and the cracker are known, creosote's and spirit's cards name them both, so the card says what to research", async () => {
  await opened(create({ seed: 5, tier: 6 }), 1_000);
  expect([locked(S.world.open, { build: STILL }), locked(S.world.open, { build: CRACKER })]).toEqual([
    expect.stringContaining("The still"),
    expect.stringContaining("The cracker"),
  ]);
  for (const [name, way, per] of [
    ["creosote", 2, "40"],
    ["spirit", 3, "20"],
  ] as const)
    expect(rowsOf(name)).toEqual([
      ["Distilled from", [`${itemRef(item("tar"))} `]],
      ["In", [`${machineRef(STILL)} ${per} /min (outlet ${way})`]],
      ["Made from", [`${itemRef(item(name === "creosote" ? "pitch" : "creosote"))} `]],
      ["In", [`${machineRef(CRACKER)} 60 /min`]],
    ]);
});
