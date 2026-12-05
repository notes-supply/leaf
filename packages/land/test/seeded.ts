/**
 * The claims the region's tests hold on a whole seed, each said once as a function, so that a test
 * of it is the same test wherever it runs: the gate holds each on one seed, and the landing
 * (`seeds.landing.ts`) on the others, since over many seeds they cost seconds a run (a whole
 * country's rivers walked, its shores looked over).
 */
import { expect } from "bun:test";

import { type Land, LAND_CHUNK, MORE, type Region } from "../src/index.ts";
import { CELL, GRID } from "../src/waters.ts";
import { brookFaults, checkRivers, faceBoxes, longestStraight, shoreBoxes, shortestFace, smallBits } from "./check.ts";

/** A seed's rivers as drawn: none crosses, none rises, and every mouth is in water (`rivers.test.ts`, `mouths`). */
export function riversAsDrawn(land: Land): void {
  const found = checkRivers(land, { ends: 160 });
  expect(found.walked).toBeGreaterThan(5000);
  expect({
    crossings: found.crossings,
    touching: found.touching,
    rises: found.rises,
    dry: found.dry,
    mouths: found.mouths,
  }).toEqual({ crossings: [], touching: [], rises: [], dry: [], mouths: [] });
}

/** A seed's shores and banks: none runs straight for more than 8 tiles, and none leaves a pool or an islet of under 6 tiles beside it, where lakes' squares meet the land and along rivers (`seams.test.ts`). */
export function shoresHold(land: Land): void {
  const boxes = shoreBoxes(land, 12).map(([x, y]) => [Math.round(x) - 48, Math.round(y) - 48] as const);
  const long = boxes.map(([x, y]) => [x, y, longestStraight(land, x, y, 96)]).filter(([, , n]) => (n ?? 0) > 8);
  expect(long).toEqual([]);
  expect(boxes.flatMap(([x, y]) => smallBits(land, x, y, 96))).toEqual([]);
}

/** A seed's sources: every river's first 40 tiles from its source are shallows, joined across or down, and its first link widens; a lake's outflow and a join begin at full width (`brooks.test.ts`). */
export function brooksHold(land: Land): void {
  const { reaches, points: p } = land.waters;
  const sources = reaches.filter((r) => r.source);
  expect(sources.length).toBeGreaterThan(50);
  expect(brookFaults(land)).toEqual([]);
  for (const r of sources) {
    expect(p.half[r.first]).toBeLessThan(1.5);
    // By its end it is a river: wider than it rose.
    expect(p.half[r.end - 1] ?? 0).toBeGreaterThan(p.half[r.first] ?? 0);
  }
  // A lake's outflow and a join begin at a river's full width.
  for (const r of reaches.filter((one) => !one.source)) expect(p.half[r.first]).toBeGreaterThan(4);
}

/** A seed's highest ground: every rock face on it is a run of six tiles or more (`faces.test.ts`). */
export function facesHold(land: Land): void {
  const runs = faceBoxes(land, 12).map(([x, y]) => shortestFace(land, x, y, 96));
  expect(runs.some((n) => n < Number.POSITIVE_INFINITY)).toBe(true);
  expect(Math.min(...runs)).toBeGreaterThanOrEqual(6);
}

/** The chunks to hold for a region: along its rivers, on its lakes' shores, and astride the edges of the waters' squares. */
function chunksOf(region: Region): [number, number][] {
  const { waters } = region.land;
  const p = waters.points;
  const found = new Map<string, [number, number]>();
  const add = (x: number, y: number): void => {
    const [cx, cy] = [Math.floor(x / LAND_CHUNK), Math.floor(y / LAND_CHUNK)];
    found.set(`${cx},${cy}`, [cx, cy]);
  };
  // Along rivers: every so many points of every reach, each also moved onto a square's edge.
  for (let k = 0; k < p.x.length; k += Math.ceil(p.x.length / 30)) {
    const [x, y] = [p.x[k] ?? 0, p.y[k] ?? 0];
    add(x, y);
    add(Math.round(x / CELL) * CELL, y);
  }
  // On lake shores: the edge between a lake's square and the square beside it that is not the lake's.
  let lakes = 0;
  for (let i = 0; i < GRID * GRID && lakes < 12; i++) {
    const lake = waters.lakeOf[i] ?? -1;
    if (lake < 0 || (waters.lakeOf[i + 1] ?? -1) === lake) continue;
    const [sx, sy] = [i % GRID, Math.floor(i / GRID)];
    add((sx + 1) * CELL, sy * CELL + CELL / 2);
    add((sx + 1) * CELL - 40, sy * CELL + CELL / 2);
    lakes++;
  }
  return [...found.values()];
}

/** Where in a chunk tiles are read alone: its edges, the rows and columns beside them, and a cross through its middle. */
const ALONG = new Set([0, 1, 15, 16, 30, 31]);

/** Every way a tile read alone differs from its chunk's, as `x,y: what`. */
export function differences(land: Land, chunks: readonly [number, number][]): string[] {
  const bad: string[] = [];
  const one = { ground: 0, more: new Uint8Array(MORE.bytes) };
  for (const [cx, cy] of chunks) {
    const [ground, more] = [land.chunk(cx, cy), land.more(cx, cy)];
    for (let ty = 0; ty < LAND_CHUNK; ty++)
      for (let tx = 0; tx < LAND_CHUNK; tx++) {
        if (!ALONG.has(tx) && !ALONG.has(ty)) continue;
        const [x, y] = [cx * LAND_CHUNK + tx, cy * LAND_CHUNK + ty];
        const i = ty * LAND_CHUNK + tx;
        land.read(x, y, one);
        if (one.ground !== ground[i]) bad.push(`${x},${y}: ground ${one.ground} alone, ${ground[i]} in its chunk`);
        for (let b = 0; b < MORE.bytes; b++)
          if (one.more[b] !== more[i * MORE.bytes + b])
            bad.push(`${x},${y}: more byte ${b} ${one.more[b]} alone, ${more[i * MORE.bytes + b]} in its chunk`);
      }
  }
  return bad;
}

/** A region's tiles: a tile read alone is its chunk's, ground and more, along rivers, on lake shores and across squares' edges (`tile.test.ts`). */
export function tilesHold(region: Region): void {
  const chunks = chunksOf(region);
  expect(chunks.length).toBeGreaterThan(60);
  expect(differences(region.land, chunks).slice(0, 5)).toEqual([]);
}
