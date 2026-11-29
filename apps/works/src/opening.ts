/**
 * What the page does once as it opens, before its first frame, in steps (`steps.ts`): the ground
 * under the first view is painted, so that the first frame shows it all, as it did when that frame
 * painted it itself.
 */
import { TILE } from "./art/belts.ts";
import type { Art } from "./art/index.ts";
import { you } from "./figure/you.ts";
import { handsNow } from "./floor.ts";
import { layout } from "./layout.ts";
import { picture, stage } from "./picture.ts";
import { corner, floorFor } from "./scene.ts";
import { S } from "./state.ts";

/** How far past the picture the ground is painted round the member's figure, in the yard's pixels: the view is about it, clear of the interface. */
const ROUND = 3 * TILE;

/**
 * The ground under the view the first frame shows, a step at a time: about the member's figure,
 * which the view takes hold of in that frame, or where the camera already is. Nothing at the plan's
 * steps, which show no ground.
 */
export function* firstGround(art: Art): Generator<void, void> {
  const on = stage.on;
  if (!on || S.view.z < 1) return;
  // In the yard's pixels, as `drawYard` reads the picture: a fine view holds several of its own to each.
  const w = picture.canvas.width / on.p.scale;
  const h = picture.canvas.height / on.p.scale;
  const c = you();
  const view = c
    ? { x: c.x - w / 2 - ROUND, y: c.y - h / 2 - ROUND, w: w + 2 * ROUND, h: h + 2 * ROUND }
    : { x: Math.round(S.cam.x) + corner.x, y: Math.round(S.cam.y) + corner.y, w, h };
  yield* floorFor(art.ground, on.p).ready(view, handsNow(layout(S.world), S.clearing));
}
