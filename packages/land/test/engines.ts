/**
 * Numbers of the land that every engine must work out the same (`docs/COUNTRY.md`, section 5), by
 * code that runs as it is in Bun and in a browser: `test/alone.test.ts` pins the first in every
 * check, and `tools/engines.ts` works both out in Bun, headless Chromium and headless Firefox and
 * compares them. Each is the first 32 bits of a SHA-256, by the platform's own `crypto.subtle`.
 */
import { Land, STARTER, watersBytes } from "../src/index.ts";

/** The chunks `alone` hashes: the middle, open country, woods, rivers, hills and the shore, by a spiral out from the middle (`land.pins.ts`'s). */
const SAMPLED = Array.from({ length: 48 }, (_, k) => {
  const far = 40 + k * 14;
  const turn = k * 2.4;
  return [1024 + Math.round(Math.cos(turn) * far), 1024 + Math.round(Math.sin(turn) * far)] as const;
});

/** The chunk at the middle of the region, where the capital's square is. */
const MIDDLE = 1024;
/** Chunks along each side of the square of them `near` hashes round the middle: 512 tiles a side. */
const NEAR_SIDE = 16;

/** The first 32 bits of the SHA-256 of some bytes, one after another. */
async function hashed(parts: readonly Uint8Array[]): Promise<number> {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return new DataView(await crypto.subtle.digest("SHA-256", whole)).getUint32(0);
}

/** A list of numbers as the bytes of 64-bit floats. */
const floats = (line: ArrayLike<number>): Uint8Array => new Uint8Array(Float64Array.from(line).buffer);

/**
 * The land of seed 7 with nothing of its plan laid on it: what it is made of, its waters, chunks
 * over the country and tiles read alone (`test/alone.test.ts` pins it to `LAND_VERSION`).
 */
export function alone(): Promise<number> {
  const land = new Land(7, STARTER.land);
  const { points, lakes, lakeOf } = land.waters;
  const parts: Uint8Array[] = [new TextEncoder().encode(JSON.stringify(STARTER.land))];
  for (const line of [points.x, points.y, points.level, points.half, points.shallow, points.on, lakes])
    parts.push(floats(line));
  parts.push(new Uint8Array(Int32Array.from(lakeOf).buffer));
  for (const [cx, cy] of SAMPLED) parts.push(land.chunk(cx, cy), land.more(cx, cy));
  parts.push(
    new Uint8Array(Array.from({ length: 400 }, (_, k) => land.natural(4000 + k * 151, 6000 + ((k * 7919) % 52000)))),
  );
  return hashed(parts);
}

/**
 * A seed's waters as the plan's part has them (`watersBytes`), and the ground of 16 by 16 chunks
 * round the middle, where the capital stands, with what a page reads of each beyond its ground.
 */
export function near(seed: number): Promise<number> {
  const land = new Land(seed, STARTER.land);
  const parts: Uint8Array[] = [watersBytes(land.waters)];
  const from = MIDDLE - NEAR_SIDE / 2;
  for (let cy = from; cy < from + NEAR_SIDE; cy++)
    for (let cx = from; cx < from + NEAR_SIDE; cx++) parts.push(land.chunk(cx, cy), land.more(cx, cy));
  return hashed(parts);
}

/** What one engine worked out, and how many milliseconds that took. */
export interface EngineNumbers {
  readonly alone: number;
  readonly near: number;
  readonly ms: number;
}

/** Both numbers, `near` of the seed given. */
export async function engineNumbers(seed: number): Promise<EngineNumbers> {
  const began = performance.now();
  return { alone: await alone(), near: await near(seed), ms: Math.round(performance.now() - began) };
}
