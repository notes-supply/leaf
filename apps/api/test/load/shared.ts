import { type PlayerId, playerId } from "@sequoia-leaf/core";

export const WALKERS = 3000;
export const LOOKERS = 200;

const id = (prefix: string, i: number): PlayerId => playerId(`${prefix}-0000-4000-8000-${String(i).padStart(12, "0")}`);
export const walkerId = (i: number) => id("10000000", i);
export const ownerId = (i: number) => id("20000000", i);
export const lookerId = (i: number) => id("30000000", i);
export const coldId = (i: number) => id("40000000", i);

export function spread(values: readonly number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const at = (p: number) =>
    Number((sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? NaN).toFixed(2));
  return { n: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: sorted.length === 0 ? NaN : at(1) };
}
