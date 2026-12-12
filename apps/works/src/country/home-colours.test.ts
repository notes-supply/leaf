import { describe, expect, test } from "bun:test";

import { HOME_COLOURS, homeColourOf } from "./home-colours.ts";

/** A player's id as Leaf has it: a UUID, `n` its last digits as the play server numbers its members. */
const numbered = (n: number): string => `7e570000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Random version-4 UUIDs, from a seeded generator so the test reads the same ids every time. */
function randomIds(count: number): string[] {
  let s = 0x2545f491;
  const next = (): number => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s >>> 0;
  };
  const hex = (digits: number): string => Array.from({ length: digits }, () => (next() % 16).toString(16)).join("");
  return Array.from({ length: count }, () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`);
}
/** Full sight, then protanopia, deuteranopia and tritanopia (Machado, Oliveira and Fernandes 2009, severity 1), on linear RGB. */
const SIGHTS = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
] as const;
/** A colour as one sight sees it, in OKLab. */
function seen(hex: string, m: readonly number[]): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const at = (k: number): number =>
    Math.max(0, (m[k] ?? 0) * (r ?? 0) + (m[k + 1] ?? 0) * (g ?? 0) + (m[k + 2] ?? 0) * (b ?? 0));
  const [lr, lg, lb] = [at(0), at(3), at(6)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const mm = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s,
  ];
}

/** How many of `ids` land on each colour. */
const counts = (ids: readonly string[]): number[] => {
  const out = HOME_COLOURS.map(() => 0);
  for (const id of ids) out[homeColourOf(id)] = (out[homeColourOf(id)] ?? 0) + 1;
  return out;
};

describe("a home's colour on the map", () => {
  test("is one of the palette's, the same for an id however it is asked for and whatever was asked before", () => {
    const ids = randomIds(500);
    const first = ids.map(homeColourOf);
    for (const c of first) expect(HOME_COLOURS[c]).toBeDefined();
    // Asked again in another order, each id from a string of its own.
    const again = ids.toReversed().map((id) => homeColourOf(id.split("").join("")));
    expect(again.toReversed()).toEqual(first);
  });

  test("never changes from one release to the next: these holders keep the colours they have", () => {
    const holders = [numbered(100), numbered(101), numbered(500), "0f8fad5b-d9cb-469f-a165-70867728950e"];
    expect(holders.map(homeColourOf)).toEqual([0, 4, 2, 9]);
  });

  test("is told apart from every other colour of the palette, with full sight and with each colour blindness", () => {
    for (const m of SIGHTS) {
      const labs = HOME_COLOURS.map((hex) => seen(hex, m));
      for (const [i, a] of labs.entries())
        for (const b of labs.slice(i + 1))
          expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(0.08);
    }
  });

  test("spreads evenly over the palette, for random ids and for ids a digit apart", () => {
    // 12,000 random ids, 1,000 a colour on average: none more than 10% off.
    for (const n of counts(randomIds(12_000))) expect(Math.abs(n - 1000)).toBeLessThan(100);
    // 1,200 ids numbered one after another, 100 a colour on average: none more than 30% off.
    for (const n of counts(Array.from({ length: 1200 }, (_, k) => numbered(100 + k))))
      expect(Math.abs(n - 100)).toBeLessThan(30);
  });
});
