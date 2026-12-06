/**
 * A site's ground drawn by hand, for the tests that must not wait on the seed's plan: an oval outline
 * in its box, a river down its east side outside the outline (shallows where it is forded), a wood, a
 * marsh, clay by the river and stone on the high ground, the land rising to the north-west, and the
 * gate at the south. Sizes and the salt may be given, so a test can draw a smaller site or another one.
 */
import { SEED, type SiteGround } from "../src/ground.ts";

/** A site of `w` by `h` tiles. */
export function drawnSite(w = 176, h = 160, salt = 1): SiteGround {
  const [cx, cy, rx, ry] = [w / 2 - 6, h / 2, w / 2 - 12, h / 2 - 3];
  const ground = new Uint8Array(w * h).fill(SEED.grass);
  const inside = new Uint8Array(w * h);
  const high = new Uint8Array(w * h);
  const wet = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const river = x >= w - 8;
      const [dx, dy] = [(x - cx) / rx, (y - cy) / ry];
      high[i] = Math.round(255 * (1 - (x + y) / (w + h)));
      wet[i] = river || x >= w - 20 ? 2 : 0;
      if (river) ground[i] = y % 40 < 4 ? SEED.shallows : SEED.water;
      else if (dx * dx + dy * dy <= 1) inside[i] = 1;
      if (!inside[i]) continue;
      if ((x - cx + 30) ** 2 + (y - cy + 20) ** 2 < 22 ** 2) ground[i] = SEED.trees;
      else if ((x - cx - 20) ** 2 + (y - cy - 35) ** 2 < 9 ** 2) ground[i] = SEED.marsh;
      else if ((x - w + 30) ** 2 + (y - cy) ** 2 < 5 ** 2) ground[i] = SEED.clay;
      else if ((x - cx + 40) ** 2 + (y - cy + 45) ** 2 < 5 ** 2) ground[i] = SEED.stone;
    }
  return { w, h, ground, inside, high, wet, gate: [Math.round(cx), h - 3], salt };
}
