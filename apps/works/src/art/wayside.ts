import { BARK, CORAL, GOLD, GREEN, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";

import { DEEP, LILAC, spr, type Sprite } from "./pal.ts";

function drift(seed: number, bloom: readonly [string, string] | null, wet = false): Sprite {
  const r = rng(seed);
  const reach = 6 + Math.floor(r() * 6);
  const { c, g } = makeCanvas(reach * 2 + 6, 16);
  const mid = reach + 3;
  const wind = r() < 0.72 ? 1 : -1;
  for (let layer = 0; layer < 3; layer++) {
    for (let stem = 0; stem < reach; stem++) {
      const root = mid + Math.floor((r() * 2 - 1) * reach);
      const base = 12 + layer - Math.floor(r() * 2);
      const main = Math.abs(root - mid) < reach * 0.69;
      const tall = main && layer < 2 && r() < 0.53;
      const high = tall ? (wet ? 10 : 7) + Math.floor(r() * 3) - layer : 2 + Math.floor(r() * 4);
      const curve = Math.floor(r() * 3) * wind + Math.sign(root - mid);
      let x = root;
      R(g, x - 1, base, 3, 1, GREEN[0]);
      for (let j = 1; j <= high; j++) {
        x = root + Math.round((curve * j * j) / (high * high));
        const first = j < high * 0.35;
        R(g, x, base - j, 1, 1, first ? DEEP[2] : j < high - 1 ? GREEN[1] : GREEN[3]);
        if (j === high >> 1) R(g, x - wind, base - j, 1, 1, GREEN[2]);
      }
      if (!tall) continue;
      const y = base - high;
      if (wet) {
        R(g, x, y, 1, 3, BARK[2]);
        R(g, x, y - 1, 1, 1, PAPER[0]);
      } else if (bloom && r() < 0.67) {
        R(g, x - 1, y, 3, 1, bloom[0]);
        R(g, x, y - 1, 1, 2, bloom[1]);
        if (r() < 0.6) R(g, x - 1, y - 1, 1, 1, bloom[1]);
      } else {
        R(g, x, y, 1, 2, GREEN[4]);
        if (r() < 0.24) R(g, x + wind, y - 1, 1, 1, PAPER[0]);
      }
    }
  }
  return spr(c, mid, 14);
}

export const wayside = () => ({
  tufts: [179, 307, 512, 217].map((seed) => drift(seed, null)),
  yarrow: [459, 154, 358].map((seed) => drift(seed, [GOLD[0], PAPER[1]])),
  heather: [122, 513, 619].map((seed) => drift(seed, [LILAC[2], LILAC[4]])),
  poppies: [431, 837, 736].map((seed) => drift(seed, [BARK[3], CORAL])),
  rushes: [922, 391, 472].map((seed) => drift(seed, null, true)),
});
