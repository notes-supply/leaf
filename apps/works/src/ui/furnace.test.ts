/**
 * Tier 9's cards: the blast furnace's says what it can make and what comes out of its slag outlet
 * beside its steel, the slag; the air works' says it makes oxygen, and its kind's own words that it
 * needs no ground and no input, only power; and slag's card names the blast furnace among what makes
 * it only once the yard may build one, so a yard before tier 9 is shown what it always was.
 */
import { expect, test } from "bun:test";

import { create, item, kind, KIND_INFO, makes, RECIPE } from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";

import { useFakeLeaf } from "../../test/fake-leaf.ts";
import { airworks } from "../kinds/airworks.ts";
import { furnace } from "../kinds/furnace.ts";
import { S } from "../state.ts";
import { printOf } from "./prints.ts";
import { itemRef, machineRef, recipeRef } from "./refs.ts";

useFakeLeaf();

const [FURNACE, AIRWORKS, BREAKER] = [kind("furnace"), kind("airworks"), kind("breaker")];
const [STEEL, ANNEALED, SLAG, OXYGEN] = [item("steel"), item("annealed"), item("slag"), item("oxygen")];

/** A card's rows as their labels, and each thing by its ref with its note. */
const rowsOf = (rows: readonly Row[]): (string | string[])[][] =>
  rows.map((r) => [r.label, r.things.map((t) => `${t.ref}${typeof t.note === "string" ? ` ${t.note}` : ""}`)]);

test("the blast furnace's card says what it can make, and that 1 slag comes out of its slag outlet with each steel", () => {
  S.world = create({ seed: 2, tier: 10 });
  const p = printOf(machineRef(FURNACE));
  if (p?.card !== "machine") throw new Error("no machine card");
  expect(rowsOf(furnace.rows?.(p) ?? [])).toEqual([
    ["Can make", [STEEL, ANNEALED].map((n) => `${recipeRef(n)} ${perMinute(makes(FURNACE, 1, RECIPE[n] ?? null))}`)],
    ["Slag outlet", [`${itemRef(SLAG)} 1 with each steel`]],
  ]);
  // Before the furnace may be built it can make nothing, and says nothing comes out beside.
  S.world = create({ seed: 2, tier: 9 });
  const before = printOf(machineRef(FURNACE));
  if (before?.card !== "machine") throw new Error("no machine card");
  expect(rowsOf(furnace.rows?.(before) ?? [])).toEqual([["Can make", []]]);
});

test("the air works' card says it makes oxygen; its kind's words, that it needs no ground and no input, only power", () => {
  S.world = create({ seed: 2, tier: 10 });
  const p = printOf(machineRef(AIRWORKS));
  if (p?.card !== "machine") throw new Error("no machine card");
  expect(rowsOf(airworks.rows?.(p) ?? [])).toEqual([["Makes", [itemRef(OXYGEN)]]]);
  expect(KIND_INFO[AIRWORKS]?.what).toBe("Makes oxygen from power alone. It needs no ground and no input, only power.");
});

/** What slag's card names among what makes it, in a yard at a tier. */
function slagMakers(tier: number): string[] {
  S.world = create({ seed: 2, tier });
  const p = printOf(itemRef(SLAG));
  return p?.card === "item" ? p.makers.map((k) => KIND_INFO[k]?.name ?? "") : [];
}

test("slag's card names the breaker alone before the blast furnace may be built, and the furnace beside it once it may", () => {
  const makers = slagMakers;
  // At tier 10 the scrap smelter too, its research done (`smelter.test.ts`).
  expect([makers(5), makers(9), makers(10)]).toEqual([
    ["Breaker"],
    ["Breaker"],
    ["Breaker", "Blast furnace", "Scrap smelter"],
  ]);
  expect(KIND_INFO[BREAKER]?.name).toBe("Breaker");
});
