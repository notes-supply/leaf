import { CORAL, CREAM, GOLD, GREEN, PAPER, SKY, WATER } from "./palette.ts";

export type Tone = readonly [deep: string, bright: string];

const HUES: readonly (readonly [hue: number, tone: Tone])[] = [
  [350, [SKY[4], CORAL]],
  [286, [SKY[2], SKY[3]]],
  [38, [GOLD[0], GOLD[2]]],
  [112, [GREEN[3], GREEN[4]]],
  [190, [WATER[2], WATER[3]]],
];
export const PALE: Tone = [PAPER[1], CREAM];

const STRONG = 96;
const FEW = 4;

function hueOf(r: number, g: number, b: number, spread: number): number {
  const top = Math.max(r, g, b);
  const h = top === r ? ((g - b) / spread) % 6 : top === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  return (h * 60 + 360) % 360;
}

export function strongTones(rgba: ArrayLike<number>): Tone[] {
  const votes = HUES.map(() => ({ weight: 0, pixels: 0 }));
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const [r, g, b] = [rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0];
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if ((rgba[i + 3] ?? 0) < 128 || spread < STRONG) continue;
    const hue = hueOf(r, g, b, spread);
    const far = HUES.map(([at]) => Math.min(Math.abs(hue - at), 360 - Math.abs(hue - at)));
    const vote = votes[far.indexOf(Math.min(...far))];
    if (!vote) continue;
    vote.weight += spread;
    vote.pixels += 1;
  }
  return HUES.map(([, tone], i) => ({ tone, pixels: votes[i]?.pixels ?? 0, weight: votes[i]?.weight ?? 0 }))
    .filter((v) => v.pixels >= FEW)
    .toSorted((a, b) => b.weight - a.weight)
    .map((v) => v.tone);
}

export function lightOf(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
}
