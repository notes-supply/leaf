/**
 * A yard on a land of its own (`docs/COUNTRY.md`, 7.4 to 7.7): a land record and its id, a yard on
 * one past tile 255 each way (commands, the kept yard, plans and blueprints in 16 bits), version 20
 * (`SITED`), a kept yard that names a record it is not given, and placing a yard (`placeOn`).
 */
import { describe, expect, test } from "bun:test";

import { CASE_LAND } from "../review/cases.ts";
import { sitedLand, sitedParts } from "../review/sited.ts";
import * as F from "../src/index.ts";
import { give, must, staged } from "./yards.ts";

/** A land of 600 by 500 tiles, the homestead's stamp laid past tile 300 each way. */
const FAR = sitedLand({ w: 600, h: 500, ring: 1, at: [300, 320], cell: 40 });
const lands = (land: F.Land): F.Lands => new Map([[land.id ?? "", land]]);

/** A code written by the rules before a yard could stand on a land of its own: 62 pieces of a staged yard. */
const OLD_CODE =
  "wb1.nYHmAP8ADQABAg4AAgEPAAIABQEAAwYBAQAHAQIACAECAAkBAgAKAQIFCwESBAAMAQIADQECAQQCAAIFAgMABgIAAAcCAAAIAgAACQIBAAsCAQANAgECDgICAQ8CAgEEAwACBQMAAAYDCAIABwMIAgAIAwkCAAkDAQALAwEJDAMAAA0DAQEDBAEACAQJAgAJBAEACwQBAA0EAQACBQECAwUCAAsFAgAMBQIADQUCCQAGAAACBgEAAAcCAAEHAgMCB0IOAAIIAwAICAMLDggAAgIJAwEDCQACBAkAAAUJAAUGCRACAAcJAAAICQMLDAkAAQ0JAgEOCQMBAgoDCAYKAQkECwA";

describe("a land record", () => {
  test("the same parts give the same text, and the text gives back the land", () => {
    const parts = sitedParts({ w: 300, h: 260, ring: 2, at: [100, 90] });
    const text = F.landText(parts);
    expect(F.landText(sitedParts({ w: 300, h: 260, ring: 2, at: [100, 90] }))).toBe(text);
    const land = F.landFromRecord(text, "a".repeat(64));
    if (!land) throw new Error("the record does not read");
    expect([land.id, land.w, land.h, land.plots.length, land.depot]).toEqual([
      "a".repeat(64),
      300,
      260,
      parts.plots.length,
      parts.depot,
    ]);
    for (const k of ["deposit", "water", "ford", "plot"] as const)
      expect([...land[k]]).toEqual([...(parts[k] ?? new Uint8Array(300 * 260))]);
    expect([...land.tree].map((t): number => (t >= 0 ? 1 : 0))).toEqual([...parts.trunk]);
    expect(land.plots.map((p) => [p.id, p.name, p.price, p.ring, p.step])).toEqual(
      parts.plots.map((p) => [p.id, p.name, p.price, p.ring, p.step]),
    );
  });

  test("text that is no record, or parts that are no land, read as none", () => {
    const text = FAR.text;
    const raw: Record<string, unknown> = JSON.parse(text);
    for (const bad of [
      "",
      "{}",
      JSON.stringify({ ...raw, v: 2 }),
      JSON.stringify({ ...raw, w: 599 }),
      JSON.stringify({ ...raw, plot: "AA" }),
    ])
      expect(F.landFromRecord(bad, "b".repeat(64))).toBeNull();
  });
});

describe("a yard on a land of 600 by 500 tiles", () => {
  test("is built past tile 300 each way by commands off the wire, kept as version 20, read back with its land, and runs as it did", () => {
    const y = F.create({ land: FAR.land, tier: 5, seed: 3 });
    const [dx, dz] = y.land.depot;
    expect([dx > 300, dz > 300]).toEqual([true, true]);
    must(y, { do: "build", kind: "belt", x: dx - 4, y: dz - 2, dir: 0 });
    must(y, { do: "build", kind: "crate", x: dx - 3, y: dz - 2, dir: 0 });
    must(y, { do: "build", kind: "tunnel", x: dx - 6, y: dz + 2, dir: 0 });
    must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, dx - 6, dz - 2, dx - 3, dz + 2) });
    must(y, { do: "saveYard", slot: 1 });
    const text = F.encode(y);
    const kept: Record<string, unknown> = JSON.parse(text);
    expect([kept.v, kept.land, F.landsNamed(text)]).toEqual([F.SITED, FAR.land.id, [FAR.land.id]]);
    // The plan of the whole yard is past tile 255: kept wide. The plain blueprint, from its box's corner, is not.
    expect(kept.blueprints).toMatchObject([expect.any(String), { whole: expect.any(String), wide: true }, null, null]);
    const back = F.decode(text, lands(FAR.land));
    if (!back) throw new Error("the yard does not read back on its land");
    expect([F.check(back), F.encode(back)]).toEqual([F.check(y), text]);
    expect(F.piecesOf(back.blueprints[1]?.pieces ?? new Uint16Array()).some((p) => p.x > 300 && p.y > 300)).toBe(true);
    for (let k = 0; k < 2000; k++) {
      F.step(y);
      F.step(back);
    }
    expect(F.check(back)).toBe(F.check(y));
  });

  test("a kept yard that names a land it is not given does not read, and says which", () => {
    const text = F.encode(F.create({ land: FAR.land, seed: 1 }));
    expect([F.decode(text), F.decode(text, new Map()), F.decode(text, F.LAND)]).toEqual([null, null, null]);
    const id = FAR.land.id ?? "";
    expect(F.landsNamed(text)).toEqual([id]);
    expect(F.FACTORY.needs?.(text)).toEqual([id]);
    expect(F.landsNamed(F.encode(F.create({ seed: 1 })))).toEqual([]);
  });

  test("a command naming a tile past the yard's own land is refused, and one past the largest land does not read", () => {
    const y = F.create({ seed: 1 });
    expect(give(y, { do: "clear", tiles: [F.LAND.w * F.LAND.h] })).toMatchObject({ why: "That is off the map" });
    expect(F.readCommand({ do: "clear", tiles: [F.TILES], tick: 0 })).toBeNull();
    expect(F.readCommand({ do: "build", kind: "belt", x: 65_535, y: 4000, dir: 0, tick: 0 })).not.toBeNull();
  });

  test("blueprint codes written before still read, as exactly what they were written as", () => {
    expect(F.codePieces(OLD_CODE)?.length).toBe(62);
  });
});

/** A tile as far east and south of the yard plot's corner as `i` is on its land. */
const off = (land: F.Land, i: number): string =>
  `${(i % land.w) - land.origin[0]},${Math.floor(i / land.w) - land.origin[1]}`;

/** Every piece of a yard, by its offset from the yard plot's corner, its kind, way and grade. */
const pieces = (z: F.Yard): string[] =>
  F.piecesAt(z, [...z.kind.keys()])
    .map((q) => `${off(z.land, F.at(z, q.x, q.y))} ${q.kind} ${q.dir} ${q.grade ?? 1}`)
    .toSorted();

describe("placing a yard on a land of its own", () => {
  test("a staged yard comes across whole, by the offset from the yard plot's corner", () => {
    const y = staged("gate");
    const placed = F.placeOn(y, CASE_LAND.land);
    if ("refused" in placed) throw new Error(placed.refused);
    const p = placed.yard;
    expect(pieces(p)).toEqual(pieces(y));
    expect([p.plots.map((q) => F.plotName(p.land, q)), p.till, p.done]).toEqual([
      y.plots.map((q) => F.plotName(y.land, q)),
      y.till,
      y.done,
    ]);
  });

  test("its postcard tells the town it stands in a home of its own; a yard on the guild land's says nothing of one", () => {
    const y = staged("gate");
    const placed = F.placeOn(y, CASE_LAND.land);
    if ("refused" in placed) throw new Error(placed.refused);
    expect(F.postcard(placed.yard).home).toBe(true);
    expect("home" in F.postcard(y)).toBe(false);
  });

  test("a placed yard that holds only the guild land's plots moves to another land as it would have been placed there", () => {
    const y = staged("gate");
    const first = F.placeOn(F.decode(F.encode(y)) ?? y, CASE_LAND.land);
    if ("refused" in first) throw new Error(first.refused);
    const second = sitedLand({ w: 360, h: 300, ring: 1, at: [140, 110], cell: 28, seed: 9 }).land;
    const moved = F.placeOn(first.yard, second);
    const straight = F.placeOn(y, second);
    if ("refused" in moved || "refused" in straight) throw new Error("a yard was not placed");
    expect(moved.yard.land.id).toBe(second.id);
    expect(F.encode(moved.yard)).toBe(F.encode(straight.yard));
  });

  test("a placed yard that holds a plot of its site's own stays where it is, and says which", () => {
    const placed = F.placeOn(staged("gate"), CASE_LAND.land);
    if ("refused" in placed) throw new Error(placed.refused);
    const y = placed.yard;
    const own = y.land.plots.find((p) => !F.LAND.plots.some((q) => q.id === p.id));
    if (!own) throw new Error("the land has no plot of its own");
    y.plots.push(own.plot);
    const second = sitedLand({ w: 360, h: 300, ring: 1, at: [140, 110], cell: 28, seed: 9 }).land;
    expect(F.placeOn(y, second)).toEqual({ refused: `The yard holds ${own.name}, which is its site's own land` });
  });

  test("refuses, saying which, a land without a plot it owns, one whose ground differs, and one too small for it", () => {
    const y = staged("mid");
    const owned = y.plots.map((p) => y.land.plots[p]).find((p) => p && p.ring === 1);
    if (!owned) throw new Error("the mid yard owns no plot of the first ring");
    const without = sitedLand({ w: 300, h: 260, ring: 1, at: [100, 90], without: [owned.id] });
    expect(F.placeOn(y, without.land)).toEqual({ refused: `${owned.name} is not on that land` });
    const parts = sitedParts({ w: 300, h: 260, ring: 1, at: [100, 90] });
    const yard = parts.plots.findIndex((p) => p.id === "yard");
    const tile = parts.plot.findIndex((n) => n === yard);
    parts.deposit[tile] = F.item("tar");
    const changed = F.landFromRecord(F.landText(parts), "c".repeat(64));
    if (!changed) throw new Error("the changed land does not read");
    expect("refused" in F.placeOn(y, changed) && F.placeOn(y, changed)).toMatchObject({
      refused: expect.stringContaining("The ground of The Yard is not the same on that land"),
    });
  });
});
