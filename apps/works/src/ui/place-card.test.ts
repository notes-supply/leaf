/**
 * A place pressed on the map, on its card (`ui/place-card.ts`): a town's name, its kind and what an
 * outpost there brings; a site's name, whether it is free, yours or whose, its offer where it is for
 * you; how far each is, and its first button to go there.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { create, LAND } from "@sequoia-leaf/factory";
import type { Parcel } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";
import { S } from "../state.ts";
import { placeCard } from "./place-card.ts";

const was = S.home;
afterEach(() => {
  S.home = was;
});

/** A site of a town's, as the plan has it. */
const site = (n: number, town: number): Parcel => ({
  n,
  kind: "home",
  town,
  x: 100,
  y: 100,
  w: 40,
  h: 30,
  cut: { x: 120, y: 115 },
  gate: { x: 120, y: 100 },
  way: [],
  area: 1200,
  hash: 0,
});

describe("a place pressed on the map", () => {
  test("a town: its name, its kind, what an outpost there brings or that homes are taken round it; no button where you are not out", () => {
    const plan = testCountry().layout;
    const hills = plan.towns.find((t) => t.kind === "hills");
    if (hills === undefined) throw new Error("no hills town");
    const capital = placeCard(plan, { is: "town", town: 0 }, null);
    const town = placeCard(plan, { is: "town", town: hills.id }, null);
    expect([capital.name, capital.tag, capital.glance, capital.actions]).toEqual([
      "Guild Town",
      "The capital",
      "Homes are taken round it.",
      [],
    ]);
    expect([town.tag, town.glance]).toEqual(["A hills town", "An outpost here brings ore and star crystal."]);
  });

  test("a free site: for you, its offer (an outpost's where outposts may be taken); not for you yet, said why and no offer", () => {
    const plan = testCountry().layout;
    const hills = plan.towns.find((t) => t.kind === "hills");
    if (hills === undefined) throw new Error("no hills town");
    const free = { is: "site", site: site(7, hills.id), look: "free", holder: null, name: null } as const;
    // A yard short of tier 6's commission: not yet.
    S.home = create({ seed: 6, tier: 5, land: LAND });
    const shut = placeCard(plan, free, null);
    expect([shut.tag, shut.glance?.endsWith("once tier 6's commission is done."), shut.actions]).toEqual([
      "Free, but not for you yet",
      true,
      [],
    ]);
    // Past it: the outpost's offer.
    S.home = create({ seed: 6, tier: 8, land: LAND });
    const open = placeCard(plan, free, null);
    expect([open.tag, open.actions?.map((a) => a.label)]).toEqual(["Free", ["Outpost offer"]]);
  });

  test("your home, and somebody's site, by its name", () => {
    const plan = testCountry().layout;
    const home = placeCard(
      plan,
      { is: "site", site: site(9, 0), look: "yours", holder: null, name: "Fox Meadow" },
      null,
    );
    const theirs = placeCard(
      plan,
      { is: "site", site: site(8, 0), look: "taken", holder: "Quillon", name: "Ash Lea" },
      null,
    );
    expect([home.name, home.tag, theirs.name, theirs.tag, theirs.actions]).toEqual([
      "Your home: Fox Meadow",
      "Your home",
      "Ash Lea",
      "Quillon's",
      [],
    ]);
  });
});

describe("the card's first button", () => {
  test("says how far in its own words: out of your fence, Drive there and the tiles; inside it, from your gate, and it is off", () => {
    const region = testCountry();
    const plan = region.layout;
    const capital = plan.towns[0];
    if (capital === undefined) throw new Error("no capital");
    // You 300 tiles west of the capital's square.
    const at = { x: (capital.x - 300) * 16 + 8, y: capital.y * 16 + 8 };
    const town = { is: "town", town: 0 } as const;
    const out = placeCard(plan, town, { region, outside: true, abroad: { place: at } }).actions?.[0];
    const inside = placeCard(plan, town, { region, outside: false, abroad: { place: at } }).actions?.[0];
    expect([out?.label, out?.off ?? false]).toEqual(["Drive there: 300 tiles", false]);
    expect([inside?.label, inside?.off]).toEqual(["Drive there from your gate", true]);
  });
});
