/** The animal on a trail and in the Works guide shares its feet, its poses and its clock. */
import { type Beast, quarry } from "@sequoia-leaf/factory/field.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { outlineInPlace } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { brush } from "../art/brush.ts";
import type { Sprite } from "../art/pal.ts";
export { stitch } from "../art/brush.ts";
export function animalFrame(beast: Beast, ms: number, moving: boolean, charging: boolean) {
  return Math.floor(ms / (charging ? 58 : moving ? 85 : quarry[beast].idle));
}

/** Rehearse the tell next to the instructions. The selected animal alone
 * moves, in the same poses and at the same pace as the one on the trail. */
export function study(beast: Beast, icon: HTMLCanvasElement) {
  const g = icon.getContext("2d");
  const { wind } = quarry[beast].attacks[0];
  let last: HTMLCanvasElement | undefined;
  return (elapsed: number, still: boolean) => {
    if (!g) return;
    const time = still ? 0 : elapsed % (wind + 1840);
    const charging = time < wind;
    const pose = animal(beast, animalFrame(beast, time, false, charging), false, false, charging).c;
    if (pose === last) return;
    last = pose;
    g.clearRect(0, 0, icon.width, icon.height);
    g.drawImage(pose, 0, 0);
  };
}
const kept = new Map<string, Sprite>();
export function animal(beast: Beast, frame: number, left = false, run = false, charge = false): Sprite {
  const n = frame & 7;
  const key = beast + (left ? "L" : "R") + (charge ? "C" : run ? "R" : "I") + n;
  const had = kept.get(key);
  if (had) return had;
  const { c, g } = makeCanvas(64, 56);
  g.translate(32, 49);
  if (left) g.scale(-1, 1);
  quarry[beast].actor(brush(g), n, run && !charge, charge);
  outlineInPlace(c, g, INK);
  const sprite = { c, ax: 32, ay: 49 };
  kept.set(key, sprite);
  return sprite;
}
