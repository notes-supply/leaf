import { BARK, CORAL, GOLD, GREEN, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";

import { DEEP, LILAC, type Sprite } from "./pal.ts";

function drift(seed: number, bloom: readonly [string, string] | null, wet = false): Sprite {
  const r = rng(seed);
  const reach = 6 + Math.floor(r() * 10);
  const { c, g } = makeCanvas(reach * 2 + 6, 16);
  const mid = reach + 3;
  ell(g, mid + 1, 13, reach, 2, GREEN[0]);
  const wind = r() < 0.72 ? 1 : -1;
  for (let layer = 0; layer < 3; layer++) {
    for (let stem = 0; stem < reach; stem++) {
      const root = mid + Math.floor((r() * 2 - 1) * reach);
      const base = 12 + layer - Math.floor(r() * 3);
      const main = Math.abs(root - mid) < reach * 0.81;
      const tall = main && layer < 2 && r() < 0.53;
      const high = tall ? (wet ? 8 : 5) + Math.floor(r() * 5) - layer : 2 + Math.floor(r() * 4);
      const curve = Math.floor(r() * 3) * wind + Math.sign(root - mid);
      let x = root;
      R(g, x - 1, base, 3, 1, GREEN[0]);
      for (let j = 1; j <= high; j++) {
        x = root + Math.round((curve * j * j) / (high * high));
        const first = j < high * 0.35;
        R(g, x, base - j, 1, 1, first ? DEEP[2] : j < high - 1 ? (GREEN[layer] ?? GREEN[1]) : GREEN[4]);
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
  return { c, ax: mid, ay: 14 };
}

export const grasses = {
  tufts: [179, 307, 512, 217],
  yarrow: [459, 154, 358],
  heather: [122, 513, 619],
  poppies: [431, 837, 736],
  rushes: [922, 391, 472],
};

export const wayside = () => ({
  tufts: grasses.tufts.map((seed) => drift(seed, null)),
  yarrow: grasses.yarrow.map((seed) => drift(seed, [GOLD[0], PAPER[2]])),
  heather: grasses.heather.map((seed) => drift(seed, [LILAC[2], LILAC[4]])),
  poppies: grasses.poppies.map((seed) => drift(seed, [BARK[3], CORAL])),
  rushes: grasses.rushes.map((seed) => drift(seed, null, true)),
});
