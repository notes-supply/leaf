/**
 * Guild Town's gate out to the country (`countrygate.ts`): with the country shut the town has no gate,
 * no place for it and nothing for it on the dock; open, it grows by it, once, and the gate opens the
 * Works' page out on the capital's square, the view closing in on the gate.
 */
import { describe, expect, test } from "bun:test";

import { piece, PIECES, PLACES } from "@sequoia-leaf/town/map/map.ts";

import { hasGate, openGate } from "./countrygate.ts";
import { doorwayOf, gateOut, inGateway } from "./doorways.ts";
import { doorFor, GAMES, isGame } from "./games.ts";

describe("Guild Town's gate out to the country", () => {
  test("with the country shut: no gate, no place for it, and the town's pieces and places as they were", () => {
    const [pieces, places] = [PIECES.length, PLACES.map((p) => p.id)];
    openGate(false);
    expect(hasGate()).toBe(false);
    expect(PIECES).toHaveLength(pieces);
    expect(PLACES.map((p) => p.id)).toEqual(places);
    expect(places).not.toContain("country");
  });

  test("with it open: the town grows by it once, a place last of all, To the country", () => {
    openGate(true);
    openGate(true);
    expect(hasGate()).toBe(true);
    expect(PIECES.filter((p) => p.kind === "country-gate")).toHaveLength(1);
    expect(PLACES.at(-1)?.id).toBe("country");
    expect(PLACES.at(-1)?.name).toBe("To the country");
  });

  test("it leads to the Works' page on the capital's square, the view closing in on the gate and the member going out at the town's bottom edge", () => {
    expect(isGame("country")).toBe(true);
    expect(GAMES.country.url).toBe("../works/index.html?at=square");
    const g = piece("country-gate");
    expect(doorwayOf("country")).toEqual({ x: g.x, y: g.y - 20 });
    expect(gateOut()).toEqual({ x: g.x, y: g.y + 1 });
    expect(inGateway({ x: g.x, y: g.y - 10 })).toBe(true);
    expect(inGateway({ x: g.x, y: g.y - 56 })).toBe(false);
  });

  test("its card offers a member with no home to choose one, the Works' page opening with the chooser up; with a home, the way to it", () => {
    const none = { works: { waiting: "Quiet.", till: 0 } };
    const homed = { works: { waiting: "Quiet.", till: 0, home: true as const } };
    for (const doors of [{}, none]) {
      expect(GAMES.country.waiting(doors)).toBe(
        "Walk out onto the square. Your yard can stand on a free site out there.",
      );
      expect(GAMES.country.also?.(doors)).toEqual({ go: "Choose your home", toward: { home: "choose" } });
    }
    expect(GAMES.country.waiting(homed)).toBe("Walk out onto the square, and on to your yard.");
    expect(GAMES.country.also?.(homed)).toBeNull();
    expect(doorFor(GAMES.country, { home: "choose" }).url).toBe("../works/index.html?home=choose");
    // As before: to somebody's yard, and straight in.
    expect(doorFor(GAMES.works, { of: "a b" }).url).toBe("../works/index.html?of=a%20b");
    expect(doorFor(GAMES.country)).toBe(GAMES.country);
    expect(GAMES.works.also).toBeUndefined();
  });
});
