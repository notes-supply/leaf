import { describe, expect, test } from "bun:test";

import { readWorld, type Site } from "@sequoia-leaf/world";
import { go, seconds } from "@sequoia-leaf/world/ride";

import { type Asked, cardOf, type Claims, type Country, marksOf, rideTo, statusOf } from "./card.ts";

const world = readWorld(await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text());
const site = (name: string): Site => world.sites.find((s) => s.name === name) ?? expect.unreachable(name);
const square = world.towns[0]?.node ?? -1;
const home = site("Raven Field");
const [free, taken] = world.sites.filter((s) => s.kind === "home" && s.town === 0 && s.id !== home.id);
const outpost = world.sites.find((s) => s.kind === "outpost") ?? expect.unreachable("an outpost");
const [freeSite, takenSite] = [free ?? expect.unreachable("a site"), taken ?? expect.unreachable("a site")];

const NONE: Claims = { claims: [{ site: takenSite.id, player: "bob", name: "Bob" }], mine: null };
const HOME: Claims = { claims: [...NONE.claims, { site: home.id, player: "me", name: "Me" }], mine: home.id };
const at = (claims: Claims, picked: Country["picked"], trap: Country["trap"] = { at: square }): Country => ({
  world,
  claims,
  me: "me",
  trap,
  picked,
  now: 0,
});
const labels = (c: Country, asked?: Asked): string[] => cardOf(c, asked)?.buttons.map((b) => b.label) ?? [];

describe("what the card offers", () => {
  test("a free home site, to a member with no home: Go, and make it theirs", () => {
    const c = at(NONE, { site: freeSite.id });
    expect(cardOf(c)?.lines[0]).toBe("Free.");
    expect(labels(c)).toEqual(["Go", "Make this my home"]);
  });

  test("a free home site, to a member with a home: moving there is asked once", () => {
    const c = at(HOME, { site: freeSite.id });
    expect(labels(c)).toEqual(["Go", "Move my home here"]);
    const asked = cardOf(c, { asking: { move: freeSite.id }, refused: null });
    expect(asked?.question).toBe(`Move your home from Raven Field to ${freeSite.name}?`);
    expect(asked?.buttons.map((b) => [b.label, b.does])).toEqual([
      ["Move", { claim: freeSite.id }],
      ["Cancel", { cancel: true }],
    ]);
  });

  test("somebody else's home, and an outpost: only Go", () => {
    expect(cardOf(at(NONE, { site: takenSite.id }))?.lines[0]).toBe("Bob's home.");
    expect(labels(at(NONE, { site: takenSite.id }))).toEqual(["Go"]);
    const nameless = { claims: [{ site: takenSite.id, player: "bob", name: null }], mine: null };
    expect(cardOf(at(nameless, { site: takenSite.id }))?.lines[0]).toBe("A member's home.");
    expect(cardOf(at(NONE, { site: outpost.id }))?.lines[0]).toBe("Outposts come later.");
    expect(labels(at(HOME, { site: outpost.id }))).toEqual(["Go"]);
  });

  test("their own home, with the trap at its gate: no Go, and giving it up is asked once", () => {
    const c = at(HOME, { site: home.id }, { at: home.node });
    expect(cardOf(c)?.lines).toEqual(["Your home.", "Your trap is here."]);
    expect(labels(c)).toEqual(["Give up this home"]);
    expect(labels(c, { asking: { giveUp: home.id }, refused: null })).toEqual(["Give it up", "Cancel"]);
  });

  test("a claim refused is said in the card it was pressed in, and only there", () => {
    const refused: Asked = { asking: null, refused: { site: freeSite.id, why: "taken" } };
    expect(cardOf(at(NONE, { site: freeSite.id }), refused)?.said).toBe("Somebody took it a moment ago.");
    expect(cardOf(at(NONE, { site: takenSite.id }), refused)?.said).toBeNull();
  });

  test("a town: its free home sites of all, and Go to the square unless the trap is there", () => {
    const town = world.towns[1] ?? expect.unreachable("a town");
    const homes = world.sites.filter((s) => s.town === town.id && s.kind === "home").length;
    const c = at(NONE, { town: town.id });
    expect(cardOf(c)?.lines[0]).toBe(`${homes} of ${homes} home sites free.`);
    expect(labels(c)).toEqual(["Go to the square"]);
    expect(labels(at(NONE, { town: 0 }))).toEqual([]);
  });
});

describe("the status line", () => {
  test("with no home it says how to get one, and offers no Go home", () => {
    expect(statusOf(at(NONE, null))).toEqual({
      text: "At Guild Town square. Press a free site to make it your home.",
      goHome: null,
    });
  });

  test("with a home elsewhere it names it, and Go home rides to its gate", () => {
    expect(statusOf(at(HOME, null))).toEqual({
      text: "At Guild Town square. Your home: Raven Field, Guild Town.",
      goHome: home.node,
    });
    expect(statusOf(at(HOME, null, { at: home.node })).goHome).toBeNull();
  });

  test("riding, it counts the ride's own seconds down; riding home, no Go home", () => {
    const ride = go(world, square, home.node, 0);
    const all = Math.ceil(seconds(world, ride));
    const riding = (now: number): Country => ({ ...at(HOME, null, { ride }), now });
    expect(statusOf(riding(0)).text).toBe(`Riding to Raven Field: ${all} seconds. Your home: Raven Field, Guild Town.`);
    expect(statusOf(riding(5)).text).toStartWith(`Riding to Raven Field: ${all - 5} seconds.`);
    expect(statusOf(riding(5)).goHome).toBeNull();
    expect(statusOf(riding(all)).text).toStartWith("At Raven Field.");
    expect(rideTo(riding(5), home.node)).toBe(all - 5);
  });
});

test("the map marks the member's home, or every free home site while they have none", () => {
  expect(marksOf(world, HOME)).toEqual([{ site: home.id, is: "home" }]);
  const marks = marksOf(world, NONE);
  expect(marks.length).toBe(world.sites.filter((s) => s.kind === "home").length - 1);
  expect(marks.some((m) => m.site === takenSite.id)).toBeFalse();
});
