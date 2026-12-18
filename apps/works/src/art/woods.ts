/**
 * The trees of the country's woods, drawn by code (Outworks' at `eff89a0`, in the Works' palette): a
 * round crown on a short trunk, a pine, a birch or alder of the wet woods, and a great old tree. The
 * country's ground draws them over its woods (`view/country.ts`), and the old country's stands
 * (`art/country/sprites.ts`).
 */

import { BARK, GREEN, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { paint, R } from "@sequoia-leaf/kit/pix.ts";
import { hash, makeCanvas, vnoise } from "@sequoia-leaf/kit/util.ts";

import { atOnce } from "../steps.ts";
import { bush, undergrowthPictures } from "./nature.ts";
import { DEEP, spr, type Sprite, tone } from "./pal.ts";
import { wayside } from "./wayside.ts";

/** A crown drawn into a picture from a bush's (`bush`), without its edge's outermost row and column, as Outworks lays it. */
function crownOf(size: number, crownH: number, seed: number, ramp: readonly string[]): HTMLCanvasElement {
  const { c, g } = makeCanvas(size, crownH);
  g.drawImage(bush(size, crownH, seed, ramp).c, 1, 1, size, crownH, 0, 0, size, crownH);
  return c;
}

/** A tree seen from above and a little to the south: a round crown on a short trunk with its foot in the ground. */
export function tree(size: number, seed: number, ramp: readonly string[] = GREEN): Sprite {
  const crownH = Math.round(size * 0.86);
  const trunkH = 6 + Math.floor(hash(seed, 2, 7) * 3);
  const h = crownH + trunkH - 2;
  const { c, g } = makeCanvas(size, h);
  const tx = Math.round(size / 2) - 2;
  R(g, tx, crownH - 4, 4, trunkH + 2, BARK[2]);
  R(g, tx, crownH - 4, 1, trunkH + 2, BARK[3]);
  R(g, tx + 3, crownH - 4, 1, trunkH + 2, BARK[1]);
  R(g, tx - 1, h - 1, 6, 1, BARK[1]);
  g.drawImage(crownOf(size, crownH, seed, ramp), 0, 0);
  return spr(c, Math.round(size / 2), h);
}

/** A pine: tiers of drooping boughs narrowing to a point, on a short trunk. `w` is its widest. */
export function pine(w: number, h: number, seed: number): Sprite {
  const trunk = Math.round(h * 0.16);
  const height = h - trunk;
  const { c, g } = makeCanvas(w, h);
  const cx = Math.floor(w / 2);
  const thick = Math.max(2, Math.floor(w * 0.12));
  const tx = cx - (thick >> 1);
  R(g, tx, height >> 1, thick, h, BARK[0]);
  R(g, tx, height >> 1, Math.ceil(thick * 0.52), h, BARK[2]);
  R(g, tx - 1, h - 2, thick + 2, 1, BARK[0]);
  const deep = [DEEP[0], DEEP[1], DEEP[2], GREEN[0], GREEN[1], GREEN[2], GREEN[3]];
  const tiers = Math.max(4, Math.round(height / 9));
  const tierH = height / (tiers + 1);
  const lean = (hash(seed, 12, 17) - 0.5) * w * 0.12;
  for (let tier = tiers - 1; tier >= 0; tier--) {
    const tip = tier * tierH;
    const spread = (w * 0.48 - 1) * Math.pow((tier + 1) / tiers, 0.73);
    const mid = cx + Math.round(lean * (1 - tip / height));
    for (const sign of [-1, 1]) {
      const reach = 1 + Math.round(spread * (0.7 + 0.3 * hash(seed, tier, sign)));
      const drop = tierH * (1.55 + 0.28 * hash(tier, sign, seed));
      for (let i = 0; i < reach; i++) {
        const x = mid + sign * i;
        const t = i / reach;
        const r = vnoise(x / 3, tier / 2, seed) * 2 - 1;
        const top = tip + drop * (t * 0.94 + 0.12 * r);
        const bottom = tip + drop * (0.76 + 0.34 * t + 0.12 * r) + hash(x, tier, seed) * 2;
        for (let y = Math.max(0, Math.floor(top)); y <= bottom; y++) {
          const light = 3.62 - sign * t * 1.41 + 1.24 * r + (hash(x >> 1, y >> 1, seed) - 0.5) * 1.5;
          const shade = Math.min(1, (y - top) / tierH);
          const edge = y + 1 > bottom || i === reach - 1;
          R(g, x, y, 1, 1, tone(deep, edge ? 0.7 : light - 2.85 * shade + 1.07));
        }
      }
    }
  }
  return spr(c, cx, h);
}

/** A birch or an alder of the wet woods: a pale trunk with dark marks, under a small, light, open crown. */
export function birch(size: number, seed: number): Sprite {
  const crownH = Math.round(size * 0.8);
  const trunkH = 7 + Math.floor(hash(seed, 2, 7) * 3);
  const h = crownH + trunkH - 3;
  const { c, g } = makeCanvas(size, h);
  const tx = Math.round(size / 2) - 1;
  R(g, tx, crownH - 5, 2, trunkH + 3, PAPER[2]);
  R(g, tx + 1, crownH - 5, 1, trunkH + 3, PAPER[0]);
  for (let y = crownH - 4; y < h; y += 2 + Math.floor(hash(seed, y, 8) * 2)) R(g, tx + (y & 1), y, 1, 1, INK);
  const crown = crownOf(size, crownH, seed, [GREEN[1], GREEN[2], GREEN[3], GREEN[4]]);
  // An open crown: the ground shows through its top here and there (not its lower half, where the pale trunk would).
  const k = crown.getContext("2d");
  for (let y = 0; y < crownH * 0.5; y++)
    for (let x = 0; x < size; x++) if (vnoise(x / 2.2, y / 2.2, seed + 5) < 0.2) k?.clearRect(x, y, 1, 1);
  g.drawImage(crown, 0, 0);
  return spr(c, Math.round(size / 2), h);
}

/** A great old tree: a crown of several lobes, dark at its heart, on a thick trunk that spreads into roots. */
export function giant(size: number, seed: number): Sprite {
  const crownH = Math.round(size * 0.82);
  const trunkH = 8 + Math.floor(hash(seed, 3, 7) * 3);
  const h = crownH + trunkH - 3;
  const { c, g } = makeCanvas(size, h);
  const tw = Math.max(5, Math.round(size / 6));
  const tx = Math.round(size / 2 - tw / 2);
  R(g, tx, crownH - 6, tw, trunkH + 5, BARK[2]);
  R(g, tx, crownH - 6, 1, trunkH + 5, BARK[3]);
  R(g, tx + tw - 1, crownH - 6, 1, trunkH + 5, BARK[1]);
  R(g, tx - 2, h - 2, tw + 4, 2, BARK[1]);
  R(g, tx - 1, h - 3, tw + 2, 1, BARK[2]);
  const lobes = [
    [0.5, 0.42, 0.42],
    [0.3, 0.55, 0.3],
    [0.7, 0.55, 0.3],
    [0.42, 0.28, 0.28],
    [0.62, 0.3, 0.26],
  ] as const;
  const crown = paint(size, crownH, (x, y) => {
    let best = 9;
    for (const [lx, ly, lr] of lobes)
      best = Math.min(best, Math.hypot((x - lx * size) / (lr * size), (y - ly * crownH) / (lr * crownH)));
    if (best > 1 + (vnoise(x / 3, y / 3, seed) - 0.5) * 0.25) return null;
    const lit = (-(x - size / 2) / size - (y - crownH / 2) / crownH) * 1.5;
    const shade = 1.6 + lit * 1.8 - best * 0.6 + (vnoise(x / 4, y / 3, seed + 1) - 0.5) * 1.6;
    return tone([DEEP[2], GREEN[0], GREEN[1], GREEN[2], GREEN[3]], shade);
  });
  g.drawImage(crown, 0, 0);
  return spr(c, Math.round(size / 2), h);
}

/**
 * Each wood's colour (broad, pine, wet, old), as its trees and floor make it close in, in daylight, measured at 16
 * pixels a tile (`view/woods.ts`): drawn back, a plot of woods is that colour, not darker; and a yard's land not
 * cleared, on its plan, the broad wood's (`plan.ts`).
 */
export const WOODS = ["#345936", "#233927", "#2e4b33", "#2e5031"] as const;

/** The woods' pictures by list: broad trees, pines, birches, great old trees, and the undergrowth between them (`undergrowthPictures`). */
export interface WoodPictures extends ReturnType<typeof wayside> {
  readonly broad: readonly Sprite[];
  readonly pines: readonly Sprite[];
  readonly birches: readonly Sprite[];
  readonly giants: readonly Sprite[];
  readonly under: readonly Sprite[];
}

/** Every picture of the woods, drawn now. */
export const woodPictures = (): WoodPictures => atOnce(paintWoods());

/** A kind at a time, before the card needs the atlas. */
export function* paintWoods(): Generator<void, WoodPictures> {
  const broad = [22, 26, 24, 30, 23, 32].map((size, i) =>
    tree(size, 401 + i * 13, i % 3 === 2 ? [GREEN[0], GREEN[1], GREEN[2], GREEN[3]] : GREEN),
  );
  yield;
  const pines = [
    [14, 30],
    [16, 34],
    [13, 28],
    [18, 38],
    [15, 32],
  ].map(([w = 14, h = 30], i) => pine(w, h, 501 + i * 11));
  yield;
  const birches = [16, 19, 14, 18].map((size, i) => birch(size, 551 + i * 7));
  yield;
  const giants = [];
  for (const [i, size] of [38, 44, 34].entries()) {
    giants.push(giant(size, 571 + i * 5));
    yield;
  }
  const grasses = wayside();
  yield;
  return { broad, pines, birches, giants, under: undergrowthPictures(), ...grasses };
}
