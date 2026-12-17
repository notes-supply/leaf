import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { readGrey } from "../tools/png.ts";
import { buildCity, cityStage, door, PAVEMENT, SETTS, shop, STORES, unpackCity, VERGE, WEST_GATE } from "./city.ts";
import { SIZE } from "./world.ts";

const bytes = (name: string) => readGrey(readFileSync(new URL(`../data/${name}.png`, import.meta.url))).bytes;
const index = (x: number, y: number) => y * SIZE + x;

test("walking streets join the inn to every door without crossing a property, blocking a cart or covering water", () => {
  const ground = bytes("ground"),
    sites = bytes("sites");
  for (const seed of [3, 19, 77, 215, 873, 2481, 5429, 10007]) {
    const picture = ground.slice();
    const rows = unpackCity(buildCity(picture, sites, seed));
    expect(
      rows
        .filter(shop)
        .map((l) => l.use)
        .toSorted(),
    ).toEqual([...STORES].toSorted());
    expect(rows.length).toBeGreaterThan(700);
    expect(rows.filter((l) => l.use === "garage" && l.stage === 0)).toHaveLength(1);
    const open = new Set<number>();
    for (let y = 1380; y < 2330; y++)
      for (let x = 1396; x < 2346; x++) {
        const n = index(x, y),
          b = picture[n];
        if (b !== ground[n] && (sites[n] !== 0 || [4, 5, 7, 8, 10].includes((ground[n] ?? 0) & 15)))
          throw new Error(`lost land at ${x},${y} in ${seed}`);
        if (!sites[n] && (b === PAVEMENT || b === SETTS || b === VERGE || ((b ?? 0) & 15) === 5)) open.add(n);
      }
    for (const l of rows)
      for (let y = l.y; y < l.y + l.h; y++)
        for (let x = l.x; x < l.x + l.w; x++) {
          const n = index(x, y);
          if (!open.delete(n) || picture[n] !== VERGE) throw new Error(`overlap at ${x},${y}`);
        }
    const seen = new Set([index(WEST_GATE.x, WEST_GATE.y)]);
    for (const i of seen) for (const d of [-SIZE, -1, 1, SIZE]) if (open.has(i + d)) seen.add(i + d);
    const lost = rows.filter((l) => !seen.has(index(Math.floor(door(l).x), door(l).y)));
    if (lost.length) throw new Error(`${seed}: ${lost.length} unreachable, first ${JSON.stringify(lost[0])}`);
  }
});
test("the first shops already open onto a large city and every stage adds to it", () => {
  const lots = unpackCity(buildCity(bytes("ground"), bytes("sites")));
  expect(lots.filter((l) => l.stage === cityStage(0)).length).toBeGreaterThan(500);
  expect(lots.filter(shop).every((l) => l.stage === 0)).toBe(true);
  for (const n of [3, 12, 36]) expect(lots.filter((l) => l.stage === cityStage(n)).length).toBeGreaterThan(0);
});
