/**
 * The town grown by the country's gate (`areas/country.ts`, `grow`), as the page grows it while the
 * country is open: everything the town's own map holds to still holds (`test/map-checks.ts`), with every place
 * in its order; the gate is a place you reach from where you come in, and walk through to the town's
 * bottom edge between its posts; and the town's own table has no gate.
 */
import { describe, expect, test } from "bun:test";

import { townChecks } from "../../test/map-checks.ts";
import { COUNTRY_GATE } from "./areas/country.ts";
import { grow, pathD, piece, PIECES, place, PLACES, TOWN, TRAIL } from "./map.ts";
import { PLACE_IDS } from "./rows.ts";
import { TOWN_MAP } from "./town.ts";

/** The town as it was before it grew by the gate: whether it had the gate's piece or place, and whether the ferns were whole where it stands. */
const before = {
  piece: PIECES.some((p) => p.kind === "country-gate"),
  place: PLACES.some((p) => p.id === "country"),
  ferns: TOWN.footBlocked(184, 346),
  trodden: pathD(184, 330) < 0,
};
grow(COUNTRY_GATE);

describe("the country's gate", () => {
  test("is no row of the town's own table, nor a piece or a place of the town until it grows by it", () => {
    const own = TOWN_MAP.areas.flatMap((a) => a.pieces.map((r) => r.id).concat(a.places.map((p) => p.id)));
    expect(own.filter((id) => id === "country-gate" || id === "country")).toEqual([]);
    expect(before).toEqual({ piece: false, place: false, ferns: true, trodden: false });
  });

  test("grown by, it is one row and one place, To the country, at the town's bottom edge", () => {
    const gate = piece("country-gate");
    expect([gate.kind, gate.x, gate.y]).toEqual(["country-gate", 184, 350]);
    expect(place("country").name).toBe("To the country");
    expect(PIECES.filter((p) => p.kind === "country-gate")).toHaveLength(1);
  });

  test("its stand is reached from where somebody comes in off the trail, and from it you walk on through the ferns to the bottom edge, between its posts", () => {
    const { stand } = place("country");
    expect(TOWN.footBlocked(stand.x, stand.y)).toBe(false);
    const way = TOWN.findPath(TRAIL.out, stand, false);
    expect(way.at(-1)).toEqual(stand);
    expect(TOWN.clearLine(stand, { x: stand.x, y: 349 })).toBe(true);
    for (const x of [163, 205]) expect(TOWN.footBlocked(x, 349)).toBe(true);
  });

  test("the earth is trodden down from the garden path through the gate, and a step there is the easier", () => {
    for (const y of [322, 330, 340]) expect(pathD(184, y)).toBeLessThan(0);
    const i = Math.floor((330 - TOWN.y0) / 8) * TOWN.gw + Math.floor((184 - TOWN.x0) / 8);
    expect(TOWN.cost[i]).toBe(1);
  });

  test("growing by it twice stops the town: two pieces would have one name", () => {
    expect(() => grow(COUNTRY_GATE)).toThrow("Two pieces in town are called country-gate.");
  });
});

// Everything the town's own map holds to, with the gate: its place last of all.
townChecks("the town's map with the country's gate", PLACE_IDS);
