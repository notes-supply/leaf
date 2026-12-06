/**
 * The scrap smelter's cards (tier 9): its own says what it smelts a minute and gives its mix of 20 and
 * each thing a minute; copper's, ingots' and slag's name it among what makes them only once the yard
 * may build one, and then say what it smelts for them and how many one gives a minute, after the
 * breaker's, so a yard without it is shown what it always was.
 */
import { expect, test } from "bun:test";

import { create, goal, type Item, item, kind, KIND_INFO, type Yard } from "@sequoia-leaf/factory";
import { forget } from "@sequoia-leaf/factory/test/goals.ts";
import type { Row } from "@sequoia-leaf/kit/card.ts";

import { useFakeLeaf } from "../../test/fake-leaf.ts";
import { PAGE } from "../kinds/index.ts";
import { smelter } from "../kinds/smelter.ts";
import { S } from "../state.ts";
import { madeRows } from "./made.ts";
import { printOf } from "./prints.ts";
import { itemRef, machineRef } from "./refs.ts";

useFakeLeaf();

const [SMELTER, BREAKER] = [kind("smelter"), kind("breaker")];
const [SALVAGE, COPPER, INGOT, SLAG] = [item("salvage"), item("copper"), item("ingot"), item("slag")];
const SMELTING = new Set(["smelting", "smelter2", "smelter3"].map((id) => goal(id)));

/** A row as its label and each thing by its ref, with its note where it has one. */
const said = (r: Row): [string, string[]] => [
  r.label,
  r.things.map((t) => `${t.ref}${typeof t.note === "string" ? ` ${t.note}` : ""}`),
];
/** A yard with all of tier 9 done, or all but scrap smelting (`smelting`: false). */
const yardAt = (tier: number, smelting = true): Yard => {
  const y = create({ seed: 2, tier });
  return smelting ? y : forget(y, SMELTING);
};
/** What a thing's card names among what makes it. */
function makers(y: Yard, n: Item): string[] {
  S.world = y;
  const p = printOf(itemRef(n));
  return p?.card === "item" ? p.makers.map((k) => KIND_INFO[k]?.name ?? "") : [];
}

test("copper's, ingots' and slag's cards name the scrap smelter only once the yard may build one, after what made them before", () => {
  const names = (y: () => Yard): string[][] => [COPPER, INGOT, SLAG].map((n) => makers(y(), n));
  expect(names(() => yardAt(9))).toEqual([["Breaker"], ["Mill", "Breaker"], ["Breaker"]]);
  expect(names(() => yardAt(10, false))).toEqual([["Breaker"], ["Mill", "Breaker"], ["Breaker", "Blast furnace"]]);
  expect(names(() => yardAt(10))).toEqual([
    ["Breaker", "Scrap smelter"],
    ["Mill", "Breaker", "Scrap smelter"],
    ["Breaker", "Blast furnace", "Scrap smelter"],
  ]);
  // It makes no glass and no gears: their cards name what they always did.
  expect([makers(yardAt(10), item("glass")), makers(yardAt(10), item("gear"))]).toEqual([
    ["Mill", "Breaker"],
    ["Bench", "Assembler", "Breaker"],
  ]);
});

test("copper's card says it is broken from salvage in a breaker, then smelted from it in a scrap smelter, each with what one gives a minute", () => {
  S.world = yardAt(10);
  const p = printOf(itemRef(COPPER));
  if (p?.card !== "item") throw new Error("no item card");
  expect(madeRows(p).map(said)).toEqual([
    ["Broken from", [itemRef(SALVAGE)]],
    ["In", [`${machineRef(BREAKER)} 40 /min`]],
    ["Smelted from", [itemRef(SALVAGE)]],
    ["In", [`${machineRef(SMELTER)} 50 /min`]],
  ]);
  // Ingots: their own recipe first, then the breaker's and the smelter's share; the mill alone in its row.
  const ingot = printOf(itemRef(INGOT));
  if (ingot?.card !== "item") throw new Error("no item card");
  const rows = madeRows(ingot).map(said);
  expect(rows.map(([label]) => label)).toEqual(["Made from", "In", "Broken from", "In", "Smelted from", "In"]);
  expect([rows[1]?.[1].length, rows[3]?.[1], rows[5]?.[1]]).toEqual([
    1,
    [`${machineRef(BREAKER)} 25 /min`],
    [`${machineRef(SMELTER)} 30 /min`],
  ]);
  // Without the smelter, copper's card is what it always was.
  S.world = yardAt(10, false);
  const before = printOf(itemRef(COPPER));
  if (before?.card !== "item") throw new Error("no item card");
  expect(madeRows(before).map(said)).toEqual([
    ["Broken from", [itemRef(SALVAGE)]],
    ["In", [`${machineRef(BREAKER)} 40 /min`]],
  ]);
});

test("the smelter's card says it smelts 100 salvage a minute at grade I and gives its 20 in order: 50 copper, 30 ingots and 20 slag a minute", () => {
  S.world = yardAt(10);
  const p = printOf(machineRef(SMELTER));
  if (p?.card !== "machine") throw new Error("no machine card");
  expect([smelter.pace?.(SMELTER, 1), smelter.pace?.(SMELTER, 3)]).toEqual([
    { label: "Smelts", value: "100 /min" },
    { label: "Smelts", value: "200 /min" },
  ]);
  const [strip, each] = smelter.rows?.(p) ?? [];
  expect([strip?.label, strip?.things.length, strip?.things.filter((t) => t.ref === itemRef(COPPER)).length]).toEqual([
    "Gives, in this order",
    20,
    10,
  ]);
  expect(each && said(each)).toEqual([
    "A minute",
    [`${itemRef(COPPER)} 50 /min`, `${itemRef(INGOT)} 30 /min`, `${itemRef(SLAG)} 20 /min`],
  ]);
  expect(KIND_INFO[SMELTER]?.what).toBe(
    "Smelts salvage into copper, ingots and slag: 10, 6 and 4 of every 20. It gives no glass or gears. They leave one at a time, mixed. It stops while the next one cannot leave. Makes smog on its plot.",
  );
});

test("its button is the dock's 25th, after the blast furnace's, and its map colour is its own", () => {
  const pages = PAGE;
  expect(pages.filter((k) => k.dock === 25)).toEqual([smelter]);
  expect(pages.filter((k) => k !== smelter && k.map?.[0] === smelter.map?.[0])).toEqual([]);
});
