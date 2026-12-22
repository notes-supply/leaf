import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { founderFlag } from "../art/founder.ts";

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

export const giftPicture = () => enlarged(founderFlag().c);
