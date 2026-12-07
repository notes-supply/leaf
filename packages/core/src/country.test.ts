import { describe, expect, it } from "bun:test";

import {
  CELL_UNITS,
  cellOf,
  CELLS,
  COUNTRY_ENTRY_BYTES,
  COUNTRY_HEAD_BYTES,
  COUNTRY_MOVE_BYTES,
  COUNTRY_UNITS,
  type CountryEntry,
  decodeCountryFrame,
  decodeCountryMove,
  driveSeconds,
  encodeCountryFrame,
  encodeCountryMove,
  type Going,
  hearing,
  hears,
  MOST_GOING,
  PACE,
  PACES,
  readCountry,
  TILE_UNITS,
} from "./country.ts";
import { decodeMove, encodeMove } from "./live.ts";

const going = (x: number, y: number, mode: Going["mode"] = "foot"): Going => ({
  x,
  y,
  vx: -2048,
  vy: 13_312,
  facing: 3,
  pose: 2,
  flags: 0b101,
  jump: 7,
  mode,
});

describe("the country's size", () => {
  it("is 65,536 tiles of 16 art pixels each way, in sixteenths of a pixel: 24 bits", () => {
    expect(COUNTRY_UNITS).toBe(2 ** 24);
    expect(TILE_UNITS).toBe(256);
    expect(CELL_UNITS).toBe(128 * 256);
    expect(CELLS).toBe(512);
  });

  it("goes 128 art pixels a second on foot and 1,152 in a trap, which 16 bits carry", () => {
    expect(PACE).toEqual({ foot: 2048, trap: 18_432 });
    expect(PACE.trap).toBeLessThan(MOST_GOING);
  });

  it("allows the paces of the one table (`PACES`): on foot a run, in a trap its road pace", () => {
    expect(PACE).toEqual({ foot: PACES.run * TILE_UNITS, trap: PACES.trap.road * TILE_UNITS });
  });

  it("times a drive as its lanes at the lane pace and its roads at the road pace", () => {
    expect(driveSeconds({ lanes: PACES.trap.lane, roads: PACES.trap.road })).toBe(2);
    expect(driveSeconds({ lanes: 0, roads: 0 })).toBe(0);
  });
});

describe("a move in the country", () => {
  it("goes there and back whole, with its mode", () => {
    const sent = going(COUNTRY_UNITS - 1, 12_345_678, "trap");
    const bytes = encodeCountryMove(70_001, sent);
    expect(bytes.byteLength).toBe(COUNTRY_MOVE_BYTES);
    expect(decodeCountryMove(bytes)).toEqual({ seq: 70_001 & 0xffff, motion: sent });
  });

  it("keeps places in the country and speeds in 16 bits, as whole numbers", () => {
    const bytes = encodeCountryMove(1, { ...going(-5, COUNTRY_UNITS + 9), vx: 1e9, vy: -1e9, x: 10.6 });
    expect(decodeCountryMove(bytes)?.motion).toMatchObject({ x: 11, y: COUNTRY_UNITS - 1, vx: 32_767, vy: -32_767 });
  });

  it("is not a move of the other rooms, nor theirs one of its", () => {
    const country = encodeCountryMove(1, going(1, 1));
    const town = encodeMove(1, { x: 1, y: 1, vx: 0, vy: 0, facing: 0, pose: 0, flags: 0, jump: 0 });
    expect(decodeMove(country)).toBeNull();
    expect(decodeCountryMove(town)).toBeNull();
  });

  it("reads nothing with a mode there is not, or of another length", () => {
    const bytes = encodeCountryMove(1, going(1, 1));
    bytes[17] = 2;
    expect(decodeCountryMove(bytes)).toBeNull();
    expect(decodeCountryMove(encodeCountryMove(1, going(1, 1)).subarray(0, 17))).toBeNull();
  });
});

describe("a frame of the country", () => {
  const entries: CountryEntry[] = [
    { id: 1, seq: 9, ...going(0, 0) },
    { id: 65_535, seq: 65_535, ...going(COUNTRY_UNITS - 1, 77, "trap") },
  ];

  it("goes there and back whole, 15 bytes and 19 a mover", () => {
    const bytes = encodeCountryFrame(4_000_000_000, 1_765_000_000_123.5, entries);
    expect(bytes.byteLength).toBe(COUNTRY_HEAD_BYTES + 2 * COUNTRY_ENTRY_BYTES);
    expect(COUNTRY_HEAD_BYTES + COUNTRY_ENTRY_BYTES).toBe(34);
    expect(decodeCountryFrame(bytes)).toEqual({ tick: 4_000_000_000, time: 1_765_000_000_123.5, entries });
  });

  it("reads nothing of another length than its count says, or with a mode there is not", () => {
    const bytes = encodeCountryFrame(1, 1, entries);
    expect(decodeCountryFrame(bytes.subarray(0, bytes.byteLength - 1))).toBeNull();
    bytes[COUNTRY_HEAD_BYTES + 18] = 9;
    expect(decodeCountryFrame(bytes)).toBeNull();
  });
});

/** The cell (`cx`, `cy`), by a place a little inside it. */
const at = (cx: number, cy: number) => cellOf(cx * CELL_UNITS + 5, cy * CELL_UNITS + 5);

describe("hearing", () => {
  it("is a cell and the eight round it", () => {
    expect(hearing(at(10, 20)).toSorted((a, b) => a - b)).toEqual(
      [19, 20, 21].flatMap((y) => [9, 10, 11].map((x) => at(x, y))).toSorted((a, b) => a - b),
    );
  });

  it("stops at the country's edges and corners", () => {
    expect(hearing(at(0, 0))).toHaveLength(4);
    expect(hearing(at(CELLS - 1, CELLS - 1))).toHaveLength(4);
    expect(hearing(at(0, 7))).toHaveLength(6);
    expect(hearing(at(CELLS - 1, 7))).toHaveLength(6);
  });

  it("is both ways, and only as far as the next cell, never round the edge", () => {
    expect(hears(at(3, 3), at(4, 4))).toBe(true);
    expect(hears(at(4, 4), at(3, 3))).toBe(true);
    expect(hears(at(3, 3), at(5, 3))).toBe(false);
    expect(hears(at(0, 3), at(CELLS - 1, 3))).toBe(false);
    expect(hears(at(3, 0), at(3, CELLS - 1))).toBe(false);
  });

  it("puts a place on a cell's edge in the cell it begins", () => {
    expect(cellOf(CELL_UNITS - 1, 0)).toBe(at(0, 0));
    expect(cellOf(CELL_UNITS, 0)).toBe(at(1, 0));
    expect(cellOf(COUNTRY_UNITS + 100, -100)).toBe(at(CELLS - 1, 0));
  });
});

describe("what only the country says", () => {
  it("reads who came into hearing, who left it, and the marks", () => {
    const member = { id: 3, player: "p", name: "Ann", rank: null, guest: true };
    expect(readCountry(JSON.stringify({ t: "met", people: [member] }))).toEqual({ t: "met", people: [member] });
    expect(readCountry(JSON.stringify({ t: "parted", ids: [3, 4] }))).toEqual({ t: "parted", ids: [3, 4] });
    const mark = { key: "site:9", x: 10, y: 20, body: { owner: "Ann", plots: [1, 2] } };
    expect(readCountry(JSON.stringify({ t: "marks", put: [mark], gone: ["site:8"] }))).toEqual({
      t: "marks",
      put: [mark],
      gone: ["site:8"],
    });
  });

  it("reads nothing that is not one of its own, whole", () => {
    expect(readCountry(JSON.stringify({ t: "welcome" }))).toBeNull();
    expect(readCountry(JSON.stringify({ t: "parted", ids: [1, "2"] }))).toBeNull();
    expect(readCountry(JSON.stringify({ t: "met", people: [{ id: 1 }] }))).toBeNull();
    expect(
      readCountry(JSON.stringify({ t: "marks", put: [{ key: "k", x: 1.5, y: 1, body: 1 }], gone: [] })),
    ).toBeNull();
    expect(readCountry("not json")).toBeNull();
  });
});
