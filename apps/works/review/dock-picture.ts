/**
 * The cart docks with a cart drawn up at them, as one picture: for judging a dock's art with a cart at
 * it, which the yard never draws (a cart goes no further than its yard's gate). Each fill of the cart
 * dock with a loaded cart backed up to its hopper (the cart facing away from it), and the loading dock
 * with an empty one, on a strip of yard ground, scaled `n` times with no smoothing.
 */
import { GREEN } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { cartLook } from "../src/art/cart.ts";
import { DOCK_FILLS, dockSprites } from "../src/art/docks.ts";
import type { Sprite } from "../src/art/pal.ts";

/** The cart's facing in `cartLook` toward the west: its left side. */
const WEST = 1;

/** Each fill of the cart dock with a loaded cart at it, and the loading dock with an empty one, `n` times over: a PNG's data URL. */
export function dockWithCart(n = 8): string {
  const docks = dockSprites();
  const frames = cartLook().frames;
  const panel = { w: 64, h: 40 };
  const { c, g } = makeCanvas(panel.w * (DOCK_FILLS + 1), panel.h);
  g.fillStyle = GREEN[1];
  g.fillRect(0, 0, c.width, c.height);
  const stand = (s: Sprite | undefined, x: number, foot: number): void => {
    if (s) g.drawImage(s.c, x - s.ax, foot - s.ay);
  };
  /** A cart stood with its tail a pixel short of a dock's left edge (the dock standing on `x`). */
  const upTo = (cart: Sprite | undefined, dock: Sprite | undefined, x: number): void => {
    if (cart && dock) stand(cart, x - dock.ax + cart.ax - cart.c.width - 1, 34);
  };
  for (let f = 0; f < DOCK_FILLS; f++) {
    const x = f * panel.w + 48;
    stand(docks.cartdock[f], x, 34);
    // Backed up to the hopper from the west, facing away from it.
    upTo(frames[WEST]?.[0]?.[1], docks.cartdock[f], x);
  }
  const x = DOCK_FILLS * panel.w + 48;
  stand(docks.loading[0], x, 34);
  upTo(frames[WEST]?.[0]?.[0], docks.loading[0], x);
  const big = makeCanvas(c.width * n, c.height * n);
  big.g.imageSmoothingEnabled = false;
  big.g.drawImage(c, 0, 0, big.c.width, big.c.height);
  return big.c.toDataURL("image/png");
}
