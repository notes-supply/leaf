/**
 * A place pressed on the map, on its card (`ui/place-card.ts`): a town's name, its kind and what an
 * outpost there brings; a site's name, whether it is free, yours or whose, its offer where it is for
 * you; how far each is, and its first button to go there.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { addOutpost, create, LAND, type Solid, yardsOf } from "@sequoia-leaf/factory";
import type { Parcel } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";
import { type HomeWay, Out } from "../figure/out.ts";
import type { MapPlace } from "../map/country.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { heardDrives } from "../outposts/leaf.ts";
import { S } from "../state.ts";
import { type Going, placeCard } from "./place-card.ts";

const OPEN: Solid = { version: () => 0, at: () => null };

/** Steps `me` at 60 frames a second until `done`, or `most` seconds. */
function run(me: Out, done: () => boolean, most = 20): void {
  for (let k = 0; k < most * 60 && !done(); k++) me.step(1 / 60);
}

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

  test("an outpost of yours: named as Your places names it, what it brings, and nothing of taking another", () => {
    const plan = testCountry().layout;
    const hills = plan.towns.find((t) => t.kind === "hills");
    if (hills === undefined) throw new Error("no hills town");
    // Tier 7 with one outpost: the next may not be taken yet, which a free site's card says and this one never does.
    S.home = addOutpost(create({ seed: 6, tier: 7, land: LAND }), create({ seed: 7 }).land, 7);
    // Marked yours on the map, as your home is (#540): still your outpost, never your home.
    const mine = placeCard(
      plan,
      { is: "site", site: site(7, hills.id), look: "yours", holder: "Me", name: null },
      null,
    );
    const town = placeCard(plan, { is: "town", town: hills.id }, null).name;
    expect([mine.name, mine.tag, mine.glance]).toEqual([
      `Outpost in ${town}`,
      "Your outpost",
      "It brings ore and star crystal.",
    ]);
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
    const you = (way: HomeWay): Going => ({
      region,
      wayTo: () => way,
      homeAt: () => at,
      homeTiles: () => 5_000,
      abroad: { place: at },
    });
    const out = placeCard(plan, town, you("drive")).actions?.[0];
    const inside = placeCard(plan, town, you("inside")).actions?.[0];
    expect([out?.label, out?.off ?? false]).toEqual(["Drive there: 300 tiles", false]);
    // At home, a site Leaf has measured from your home's gate: about its time by Leaf's lanes and roads; away, by the page's own way.
    const hills = plan.towns.find((t) => t.kind === "hills");
    if (hills === undefined) throw new Error("no hills town");
    heardDrives.set(7, { lanes: 1_204, roads: 35_802 });
    const measured = { is: "site", site: site(7, hills.id), look: "free", holder: null, name: null } as const;
    const atHome = { ...you("drive"), homeTiles: () => 3 };
    expect(
      [placeCard(plan, measured, atHome), placeCard(plan, measured, you("drive"))].map((c) => c.actions?.[0]?.label),
      // 35,802 tiles of road at 72 a second and 1,204 of lane at 28 (`PACES`): 540 s.
    ).toEqual(["Drive there: about 9 minutes", expect.stringMatching(/^Drive there: about \d+ minutes$/)]);
    heardDrives.clear();
    expect([inside?.label, inside?.off]).toEqual(["Drive there from your gate", true]);
    // The button says how far: no line of it from your home besides (the owner's call, 12-08).
    const hillsCard = (way: HomeWay) => placeCard(plan, { is: "town", town: hills.id }, you(way)).glance ?? "";
    expect([hillsCard("inside"), hillsCard("drive")].some((g) => g.includes("from your home"))).toBe(false);
  });

  test("inside an outpost of yours, a card says nothing of how far besides its button; the yard you stand in, what it brings", () => {
    const region = testCountry();
    const plan = region.layout;
    const [capital, hills] = [plan.towns[0], plan.towns.find((t) => t.kind === "hills")];
    if (capital === undefined || hills === undefined) throw new Error("no towns");
    const at = { x: (hills.x - 300) * 16 + 8, y: hills.y * 16 + 8 };
    const you: Going = {
      region,
      wayTo: () => "inside",
      homeAt: () => ({ x: capital.x * 16, y: capital.y * 16 }),
      homeTiles: () => 9_000,
      abroad: { place: at },
    };
    // You stand in your outpost on site 7 (the yard the page runs).
    const home = addOutpost(create({ seed: 6, tier: 7, land: LAND }), create({ seed: 7 }).land, 7);
    const [stood, outpost] = [S.world, yardsOf(home)[1]];
    if (outpost === undefined) throw new Error("no outpost");
    S.home = home;
    S.world = outpost;
    try {
      const guild = placeCard(plan, { is: "town", town: 0 }, you).glance ?? "";
      const mine = { is: "site", site: site(7, hills.id), look: "taken", holder: "Me", name: null } as const;
      expect([
        guild.includes("from here"),
        guild.includes("from your home"),
        placeCard(plan, mine, you).glance,
      ]).toEqual([false, false, "It brings ore and star crystal."]);
    } finally {
      S.world = stood;
    }
  });

  test("says what a press does now, as Home does it: walked near, driven far and in the trap, off while the trap comes, you get up or down; inside your fence, driven far and off by your gate", () => {
    const y = create({ seed: 4, tier: 4 });
    const door = { x: y.land.depot[0] * 16 + 8, y: (y.land.depot[1] + 2) * 16 + 3 };
    const me = new Out(testCountry(), OPEN, () => y, door);
    me.put(me.solids.outside());
    const plan = me.region.layout;
    // A site of the capital's 20 tiles east of you, and the capital, far.
    const here = toCountry(me.abroad.place.x, me.abroad.place.y);
    const [tx, ty] = [Math.floor(here.x / 16) + 20, Math.floor(here.y / 16)];
    const near = {
      is: "site",
      site: { ...site(5, 0), x: tx - 2, y: ty - 2, gate: { x: tx, y: ty }, cut: { x: tx, y: ty } },
      look: "taken",
      holder: "Quillon",
      name: "Ash Lea",
    } as const;
    const far = { is: "town", town: 0 } as const;
    /** The button's words, whether it is off and why, and what Home's press does there (only where the button is off: it does nothing). */
    const button = (place: MapPlace): string => {
      const a = placeCard(plan, place, me).actions?.[0];
      if (a === undefined) return "none";
      return `${(a.label ?? "").split(":")[0]}${a.off === true ? ` | off: ${a.about}` : ""}`;
    };
    const sentTo = (place: MapPlace) => {
      const d = place.is === "town" ? plan.towns[0] : place.site.gate;
      return fromCountry((d?.x ?? 0) * 16 + 8, (d?.y ?? 0) * 16 + 8);
    };
    expect([button(near), button(far)]).toEqual(["Walk there", "Drive there"]);
    expect(me.wayTo(sentTo(near))).toBe("walk");
    me.call();
    expect(button(far)).toBe("Drive there | off: The trap is coming: wait till you are up in it.");
    expect(me.home(sentTo(far), 1)).toBeNull();
    run(me, () => me.abroad.phase === "up");
    expect(button(near)).toBe("Drive there | off: You are getting up into the trap.");
    expect(me.home(sentTo(near), 1)).toBeNull();
    run(me, () => me.abroad.phase === "riding");
    // Up in the trap, near is driven too: the words follow the press.
    expect(button(near)).toBe("Drive there");
    expect(me.home(sentTo(near), 20)).toBe("drive");
    me.call();
    expect(button(far)).toBe("Drive there | off: You are getting down from the trap.");
    expect(me.home(sentTo(far), 1)).toBeNull();
    run(me, () => me.abroad.phase === "foot");
    // Inside your own fence a place beyond the walk out of your gate is driven to: the trap is called to
    // your gate with it (the owner's call, 12-08). One by your gate you walk out to: off, saying why.
    me.put(door);
    expect([button(far), button(near)]).toEqual([
      "Drive there",
      "Walk there from your gate | off: Walk out of your gate first: the trap does not come into your yard.",
    ]);
    expect(me.home(sentTo(near), 1)).toBeNull();
    expect(me.home(sentTo(far), 1)).toBe("drive");
  });
});
