import { describe, expect, test } from "bun:test";

import { readWorld, type Site, STAND } from "@sequoia-leaf/world";
import { go, seconds } from "@sequoia-leaf/world/ride";

import {
  type Asked,
  cardOf,
  type Claims,
  type Country,
  hasRoom,
  labelsOf,
  mapHint,
  mapTip,
  marksOf,
  NO_HOME,
  plateOf,
  PLATES_FROM,
  rideTo,
  ROOM_MARGIN,
  signOf,
  statusOf,
  townLabel,
} from "./card.ts";

const world = readWorld(await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text());
// Sites picked by kind and town, never by name, so the test stands on any seed's file; names come from what was picked.
const capital = world.towns.find((t) => t.kind === "capital") ?? expect.unreachable("a capital");
const town = world.towns.find((t) => t.kind !== "capital") ?? expect.unreachable("a town");
const square = capital.node;
const capitalHomes = world.sites.filter((s) => s.kind === "home" && s.town === capital.id);
const nth = (k: number): Site => capitalHomes[k] ?? expect.unreachable("three home sites in the capital");
const [homeSite, freeSite, takenSite] = [nth(0), nth(1), nth(2)];
const outpost = world.sites.find((s) => s.kind === "outpost") ?? expect.unreachable("an outpost");

const NONE: Claims = { claims: [{ site: takenSite.id, player: "bob", name: "Bob" }], mine: null };
const HOME: Claims = { claims: [...NONE.claims, { site: homeSite.id, player: "me", name: "Me" }], mine: homeSite.id };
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
    expect(asked?.question).toBe(`Move your home from ${homeSite.name} to ${freeSite.name}?`);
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
    const c = at(HOME, { site: homeSite.id }, { at: homeSite.node });
    expect(cardOf(c)?.lines).toEqual(["Your home.", "Your trap is here."]);
    expect(labels(c)).toEqual(["Give up this home"]);
    expect(labels(c, { asking: { giveUp: homeSite.id }, refused: null })).toEqual(["Give it up", "Cancel"]);
  });

  test("a claim refused is said in the card it was pressed in, and only there", () => {
    const refused: Asked = { asking: null, refused: { site: freeSite.id, why: "taken" } };
    expect(cardOf(at(NONE, { site: freeSite.id }), refused)?.said).toBe("Somebody took it a moment ago.");
    expect(cardOf(at(NONE, { site: takenSite.id }), refused)?.said).toBeNull();
  });

  test("a town: its free home sites of all, and Go to the square unless the trap is there", () => {
    const homes = world.sites.filter((s) => s.town === town.id && s.kind === "home").length;
    const c = at(NONE, { town: town.id });
    expect(cardOf(c)?.lines[0]).toBe(`${homes} of ${homes} home sites free.`);
    expect(labels(c)).toEqual(["Go to the square"]);
    expect(labels(at(NONE, { town: capital.id }))).toEqual([]);
  });
});

describe("the status line", () => {
  test("with no home it says how to get one, and offers no Go home", () => {
    expect(statusOf(at(NONE, null))).toEqual({
      text: `At ${capital.name} square. Press a free site to make it your home.`,
      goHome: null,
    });
  });

  test("with a home elsewhere it names it, and Go home rides to its gate", () => {
    expect(statusOf(at(HOME, null))).toEqual({
      text: `At ${capital.name} square. Your home: ${homeSite.name}, ${capital.name}.`,
      goHome: homeSite.node,
    });
    expect(statusOf(at(HOME, null, { at: homeSite.node })).goHome).toBeNull();
  });

  test("riding, it counts the ride's own seconds down; riding home, no Go home", () => {
    const ride = go(world, square, homeSite.node, 0);
    const all = Math.ceil(seconds(world, ride));
    const riding = (now: number): Country => ({ ...at(HOME, null, { ride }), now });
    expect(statusOf(riding(0)).text).toBe(
      `Riding to ${homeSite.name}: ${all} seconds. Your home: ${homeSite.name}, ${capital.name}.`,
    );
    // Halfway, whatever the map makes the ride.
    const half = Math.floor(all / 2);
    expect(half).toBeGreaterThan(0);
    expect(statusOf(riding(half)).text).toStartWith(`Riding to ${homeSite.name}: ${all - half} seconds.`);
    expect(statusOf(riding(half)).goHome).toBeNull();
    expect(statusOf(riding(all)).text).toStartWith(`At ${homeSite.name}.`);
    expect(rideTo(riding(half), homeSite.node)).toBe(all - half);
  });
});

test("the map marks every site somebody else holds, and the member's home, or every free home site while they have none", () => {
  expect(marksOf(world, HOME)).toEqual([
    { site: takenSite.id, is: "held" },
    { site: homeSite.id, is: "home" },
  ]);
  const marks = marksOf(world, NONE);
  expect(marks.filter((m) => m.is === "free").length).toBe(world.sites.filter((s) => s.kind === "home").length - 1);
  expect(marks.filter((m) => m.site === takenSite.id)).toEqual([{ site: takenSite.id, is: "held" }]);
});

test("a site's plate names its holder, but for the member's own home and a free site", () => {
  expect(plateOf(takenSite, HOME)).toBe(`${takenSite.name}: Bob`);
  expect(plateOf(homeSite, HOME)).toBe(homeSite.name);
  expect(plateOf(freeSite, HOME)).toBe(freeSite.name);
});

test("a site's signpost names its holder, the member's own home too, and a free site alone", () => {
  expect(signOf(takenSite, HOME)).toBe(`${takenSite.name}: Bob`);
  expect(signOf(homeSite, HOME)).toBe(`${homeSite.name}: Me`);
  expect(signOf(freeSite, HOME)).toBe(freeSite.name);
});

describe("the Map button's hint", () => {
  const hint = { read: true, home: null, lessonsDone: true, barLesson: false, said: false };
  test("said once, to a member Leaf's claims say has no home, after the lessons", () => {
    expect(mapHint(hint)).toBeTrue();
    expect(mapHint({ ...hint, said: true })).toBeFalse();
  });

  test("never before the claims are read, nor to a member with a home", () => {
    expect(mapHint({ ...hint, read: false })).toBeFalse();
    expect(mapHint({ ...hint, home: homeSite.id })).toBeFalse();
    expect(mapTip(false, null)).not.toBe(NO_HOME);
    expect(mapTip(true, homeSite.id)).not.toBe(NO_HOME);
    expect(mapTip(true, null)).toBe(NO_HOME);
  });

  test("not while the lessons are open, nor beside a lesson said at the bar", () => {
    expect(mapHint({ ...hint, lessonsDone: false })).toBeFalse();
    expect(mapHint({ ...hint, barLesson: true })).toBeFalse();
  });
});

describe("the Map's labels, best first", () => {
  const texts = (scale: number, picked: Country["picked"] = null, signs = false): string[] =>
    labelsOf(world, HOME, picked, scale, signs).map((l) => l.text);
  const towns = world.towns.map((t) => t.name);
  const homeLabel = `${homeSite.name}: your home`;

  test("where the gate signs are not drawn: your home first, then the towns, at every step", () => {
    for (const scale of [0.25, PLATES_FROM, 4, 7.9])
      expect(texts(scale).slice(0, 1 + towns.length)).toEqual([homeLabel, ...towns]);
  });

  test("where the gate signs are drawn, they are the sites' names: no site has a label, your home included", () => {
    expect(texts(8, { site: freeSite.id }, true)).toEqual(towns);
    expect(texts(16, null, true)).not.toContain(homeLabel);
  });

  test("far out: the site picked, and nothing else of the sites", () => {
    expect(texts(0.25)).toEqual([homeLabel, ...towns]);
    expect(texts(0.25, { site: freeSite.id }).at(-1)).toBe(freeSite.name);
  });

  test("from the plates' step: held sites, with whose, then free ones, each free one carrying its room", () => {
    const all = labelsOf(world, HOME, null, 4, false);
    const held = all.findIndex((l) => l.text === `${takenSite.name}: Bob`);
    const free = all.findIndex((l) => l.text === freeSite.name);
    expect(held).toBeGreaterThan(towns.length);
    expect(free).toBeGreaterThan(held);
    expect(all[held]?.room).toBeUndefined();
    expect(all[free]?.room).toBe(freeSite.w);
  });
});

describe("a town's name", () => {
  test("stands above the row fronting its square's north side, clear of every roof there: the capital's hall's", () => {
    const hall = world.stands.find((s) => s.kind === "hall") ?? expect.unreachable("the capital's hall");
    const name = townLabel(world, capital);
    expect(name.x).toBeWithin(hall.x, hall.x + hall.w);
    expect(name.y).toBe(hall.y - STAND.hall.reach);
    for (const t of world.towns) {
      const q = t.square;
      const row = world.stands.filter((s) => s.x + s.w > q.x && s.x < q.x + q.w && s.y + s.h === q.y - 1);
      expect(row.length).toBeGreaterThan(0);
      for (const s of row) expect(townLabel(world, t).y).toBeLessThanOrEqual(s.y - STAND[s.kind].reach);
    }
  });
});

describe("a free site's name, by room", () => {
  test("named where its box on screen carries the name with margin each side", () => {
    expect(hasRoom(140, 144, 4)).toBeTrue();
    expect(hasRoom(140, 144, 1)).toBeFalse();
    expect(hasRoom(144 - 2 * ROOM_MARGIN, 144, 1)).toBeTrue();
    expect(hasRoom(145 - 2 * ROOM_MARGIN, 144, 1)).toBeFalse();
  });
});
