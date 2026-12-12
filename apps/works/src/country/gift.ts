// A founder's gift as its card shows it (`giftCard`): the banner over their gate and their trap on the road, the same
// pictures the country draws, each at a whole number of the screen's pixels to one of its own.
import { type Body, FOOT_X, FOOT_Y, POSE, posed } from "@sequoia-leaf/kit/skin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { founderFlag } from "../art/founder.ts";
import { trapSide } from "../art/trap.ts";

/** CSS pixels to one of a picture's own on the card, about: as near as the screen's own pixels come to it, whole. */
const CSS_PX = 4;

/** A picture made larger by a whole number of the screen's pixels to each of its own, sized on the page to match. */
export function enlarged(src: HTMLCanvasElement, ratio = globalThis.devicePixelRatio || 1): HTMLCanvasElement {
  const k = Math.max(1, Math.round(CSS_PX * ratio));
  const { c, g } = makeCanvas(src.width * k, src.height * k);
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0, c.width, c.height);
  c.style.width = `${c.width / ratio}px`;
  c.style.height = `${c.height / ratio}px`;
  return c;
}

/** The founder's banner, and their trap from the side with them on its bench (`driver`; none, the bench empty). */
export function giftPictures(driver: Body | null): {
  readonly banner: HTMLCanvasElement;
  readonly trap: HTMLCanvasElement;
} {
  const side = trapSide(0, false, true);
  const { c, g } = makeCanvas(side.under.c.width, side.under.c.height);
  g.drawImage(side.under.c, 0, 0);
  // Where the country seats the driver from the side (`seat` in `trap.ts`): 8 behind the spot, 6 up.
  const sitting = driver === null ? undefined : posed(driver, 2, POSE.sit);
  if (sitting) g.drawImage(sitting, side.under.ax - 8 - FOOT_X, side.under.ay - 6 - FOOT_Y);
  g.drawImage(side.over.c, 0, 0);
  return { banner: enlarged(founderFlag().c), trap: enlarged(c) };
}
