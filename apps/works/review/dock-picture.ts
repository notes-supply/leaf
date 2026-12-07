/**
 * The two docks beside their belts, as one picture, for judging their art at any scale: each fill of the
 * cart dock (its hatch shut, then open with more coming up in it), a belt running on east of it as the
 * dock gives onto it; each fill of the loading dock with a belt running into it from the west; each with
 * its bell, at rest on the first two and swung each way on the last two. On a strip of yard ground,
 * scaled `n` times with no smoothing.
 */
import { GREEN } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { arms, beltTile } from "../src/art/belts.ts";
import { BELL_AT, bellSprites, DOCK_FILLS, dockSprites } from "../src/art/docks.ts";
import type { Sprite } from "../src/art/pal.ts";

/** A belt tile running east: in from the west, out to the east. */
const EAST = (): HTMLCanvasElement => beltTile(arms(1, 0, 2, 0), 0, 0, 1);

/** Each fill of both docks beside a belt, with their bells, `n` times over: a PNG's data URL. */
export function docksBesideBelts(n = 8): string {
  const docks = dockSprites();
  const bells = bellSprites();
  const panel = { w: 56, h: 34 };
  const { c, g } = makeCanvas(panel.w * DOCK_FILLS, panel.h * 2);
  g.fillStyle = GREEN[1];
  g.fillRect(0, 0, c.width, c.height);
  const stand = (s: Sprite | undefined, x: number, foot: number): void => {
    if (s) g.drawImage(s.c, x - s.ax, foot - s.ay);
  };
  for (let f = 0; f < DOCK_FILLS; f++) {
    const bell = bells[f < 2 ? 0 : f - 1];
    // The cart dock on its tile, the belt running on east of it.
    const [x, foot] = [f * panel.w + 18, 28];
    g.drawImage(EAST(), x + 8, foot - 16);
    g.drawImage(EAST(), x + 24, foot - 16);
    stand(docks.cartdock[f], x, foot);
    stand(bell, x + BELL_AT.x, foot + BELL_AT.y);
    // The loading dock on its tile, the belt running into it from the west.
    const [lx, lfoot] = [f * panel.w + 38, panel.h + 28];
    g.drawImage(EAST(), lx - 24, lfoot - 16);
    g.drawImage(EAST(), lx - 40, lfoot - 16);
    stand(docks.loading[f], lx, lfoot);
    stand(bell, lx + BELL_AT.x, lfoot + BELL_AT.y);
  }
  const big = makeCanvas(c.width * n, c.height * n);
  big.g.imageSmoothingEnabled = false;
  big.g.drawImage(c, 0, 0, big.c.width, big.c.height);
  return big.c.toDataURL("image/png");
}
