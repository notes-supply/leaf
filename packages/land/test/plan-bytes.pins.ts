import { describe, expect, test } from "bun:test";
/**
 * The plan's parts as bytes (`plan-bytes.ts`): read back exactly as they were made, a step at a time
 * or whole; written another way, refused; and the region's waters as bytes (`waters-bytes.ts`), from
 * which a page makes the land the world makes, and which nobody takes where they are not whole.
 */

import { keptRegion, keptTown } from "../src/cache.ts";
import {
  baseBytes,
  LAND_CHUNK,
  openRegion,
  Outline,
  readBase,
  readStretch,
  readTown,
  readWaters,
  STARTER,
  STRETCH,
  stretchBytes,
  stretchSteps,
  townBytes,
  townSteps,
  watersBytes,
  whole,
  workedWaters,
} from "../src/index.ts";
import { cutWide, wideCells } from "../src/wide.ts";

const game = STARTER;
const region = keptRegion(game, 7);
const { land, layout } = region;
const metro = keptTown(game, region, 0);
const base = { towns: layout.towns, roads: layout.roads };
const waterBytes = watersBytes(land.waters);

/** A part's text, every key in its order, an outline by its hash. */
const text = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (x instanceof Outline ? Bun.hash.crc32(x.box()) : x));

/** A stretch's part made now from its first few cells, as the world makes one. */
function stretch(): { i: number; j: number; cuts: NonNullable<ReturnType<typeof cutWide>>[] } {
  const t = layout.town;
  const [i, j] = [Math.floor((t.x + 3200) / STRETCH), Math.floor(t.y / STRETCH)];
  const [x0, y0] = [i * STRETCH, j * STRETCH];
  const cells = wideCells("second", layout.towns, land.seed, x0, y0, x0 + STRETCH, y0 + STRETCH);
  return { i, j, cuts: cells.slice(0, 4).flatMap((cell) => cutWide(land, cell, "second", layout.towns) ?? []) };
}

/** Whether the chunks round some of the rivers' points are the same in two lands. */
function sameByRivers(a: typeof land, b: typeof land): boolean {
  const p = land.waters.points;
  for (let k = 0; k < p.x.length; k += Math.floor(p.x.length / 40)) {
    const [cx, cy] = [Math.floor((p.x[k] ?? 0) / LAND_CHUNK), Math.floor((p.y[k] ?? 0) / LAND_CHUNK)];
    if (Bun.hash.crc32(a.chunk(cx, cy)) !== Bun.hash.crc32(b.chunk(cx, cy))) return false;
    if (Bun.hash.crc32(a.more(cx, cy)) !== Bun.hash.crc32(b.more(cx, cy))) return false;
  }
  return true;
}

describe("the plan's parts as bytes", () => {
  test("read back exactly as they were made, their text too: a town's part, a stretch's, and the base", () => {
    expect(text(readTown(townBytes(metro)))).toBe(text(metro));
    const made = stretch();
    expect(made.cuts.length).toBeGreaterThan(0);
    expect(text(readStretch(stretchBytes(made)))).toBe(text(made));
    expect(text(readBase(baseBytes(base)))).toBe(text(base));
  });

  test("are read a step at a time, a parcel or a few lanes a step, to the part read whole", () => {
    const steps = townSteps(townBytes(metro));
    let [count, next] = [0, steps.next()];
    while (next.done !== true) [count, next] = [count + 1, steps.next()];
    expect(count).toBeGreaterThanOrEqual(metro.cuts.length);
    expect(text(next.value)).toBe(text(metro));
    const made = stretch();
    expect(text(whole(stretchSteps(stretchBytes(made))))).toBe(text(made));
  });

  test("written another way, or cut short, are refused", () => {
    const bytes = townBytes(metro);
    const otherVersion = bytes.slice();
    otherVersion[4] = (otherVersion[4] ?? 0) + 1;
    expect(() => readTown(otherVersion)).toThrow("not as the world writes one");
    expect(() => readTown(bytes.subarray(0, bytes.length - 100))).toThrow("not as the world writes one");
    expect(() => readStretch(bytes)).toThrow("not as the world writes one");
    // Bytes that do not begin on a multiple of eight are read as well.
    const off = new Uint8Array(bytes.length + 4);
    off.set(bytes, 4);
    expect(text(readTown(off.subarray(4)))).toBe(text(metro));
  });

  test("the waters as bytes: a page given them makes the world's land; waters of another seed, cut short, changed or not waters at all are not taken", () => {
    const waters = readWaters(waterBytes, 7);
    expect(waters).not.toBeNull();
    const page = openRegion(game, 7, { base, waters, works: false });
    const as = (p: typeof land.waters.points): number[][] =>
      [p.x, p.y, p.level, p.half, p.shallow, p.on].map((xs) => Array.from(xs));
    expect(as(page.land.waters.points)).toEqual(as(land.waters.points));
    expect(sameByRivers(page.land, land)).toBe(true);
    expect(readWaters(waterBytes, 8)).toBeNull();
    expect(readWaters(waterBytes.subarray(0, waterBytes.length - 64), 7)).toBeNull();
    const changed = waterBytes.slice();
    changed[changed.length - 200] = (changed[changed.length - 200] ?? 0) ^ 1;
    expect(readWaters(changed, 7)).toBeNull();
    expect(readWaters(baseBytes(base), 7)).toBeNull();
    // Worked out from the seed alone, as a page's thread works them out, they are the same bytes.
    expect(Bun.hash.crc32(workedWaters(7))).toBe(Bun.hash.crc32(waterBytes));
  });

  test("a town's part added a step at a time lays the land it lays added at once, and is added once", () => {
    const waters = readWaters(waterBytes, 7);
    const open = (): typeof region => openRegion(game, 7, { base, waters, works: false });
    const [atOnce, inSteps] = [open(), open()];
    atOnce.layout.addTown(readTown(townBytes(metro)));
    const part = readTown(townBytes(metro));
    const steps = inSteps.layout.addingTown(part);
    steps.next();
    // Asked to add the same part while it is being added, the plan adds nothing more.
    inSteps.layout.addTown(part);
    expect(inSteps.layout.townParts.length).toBe(0);
    while (steps.next().done !== true);
    expect(inSteps.layout.townParts.length).toBe(1);
    // Let go of half added, a part may be added again.
    const again = open();
    const half = again.layout.addingTown(part);
    half.next();
    half.return();
    again.layout.addTown(part);
    expect(again.layout.townParts.length).toBe(1);
    const t = layout.town;
    for (let dy = -30; dy <= 30; dy += 6)
      for (let dx = -30; dx <= 30; dx += 6) {
        const [cx, cy] = [Math.floor(t.x / LAND_CHUNK) + dx, Math.floor(t.y / LAND_CHUNK) + dy];
        expect(Bun.hash.crc32(inSteps.land.chunk(cx, cy))).toBe(Bun.hash.crc32(atOnce.land.chunk(cx, cy)));
      }
  });
});
