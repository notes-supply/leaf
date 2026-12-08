export interface Stream {
  rng: number;
}

export function chance(o: Stream): number {
  o.rng = (o.rng + 0x6d2b79f5) >>> 0;
  let t = o.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const draw32 = (o: Stream): number => Math.floor(chance(o) * 4294967296) >>> 0;

export const below = (o: Stream, n: number): number => Math.floor(chance(o) * n);

// The list must not be empty.
export function pick<T>(o: Stream, list: readonly T[]): T {
  const v = list[below(o, list.length)];
  if (v === undefined) throw new Error("nothing to pick from");
  return v;
}

export function weighted(o: Stream, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  if (total <= 0) return -1;
  let roll = chance(o) * total;
  let last = -1;
  for (let i = 0; i < weights.length; i++) {
    const w = Math.max(0, weights[i] ?? 0);
    if (w <= 0) continue;
    last = i;
    roll -= w;
    if (roll < 0) return i;
  }
  return last;
}

export function shuffled<T>(o: Stream, list: readonly T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = below(o, i + 1);
    const a = out[i];
    const b = out[j];
    if (a === undefined || b === undefined) continue;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

export const mix = (seed: number, n: number): number => {
  let t = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b) >>> 0;
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35) >>> 0;
  return (t ^ (t >>> 16)) >>> 0;
};
