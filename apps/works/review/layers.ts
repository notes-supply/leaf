/** Read back just the pixels of a corner and a word. The projection comes from the camera handed
 * to input, independently of the WebGL and 2D drawing paths. Only the review page reads pixels. */
import { CORAL, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { type Floater, floaters } from "../src/fx.ts";
import { picture } from "../src/scene.ts";
import { S, toPage } from "../src/state.ts";

export function layers(words: HTMLCanvasElement, x: number, y: number) {
  const g = must(picture.getContext("webgl2"), "yard context");
  const ctx = must(words.getContext("2d"), "words context");
  const sample = new Uint8Array(4);
  const ink = new Map<number, number>();
  const word: Floater = { x, y, col: "#ff00ff", text: "I", ttl: 1000, life: 0 };
  floaters.push(word);

  function corner(tx: number, ty: number, bad: boolean): boolean {
    const k = Math.sin(S.t * 6) > 0 ? 0.5 : -0.5;
    const p = toPage(tx * 16 + k, ty * 16 + k);
    const r = picture.getBoundingClientRect();
    const px = Math.floor(((p.x - r.x) * picture.width) / r.width);
    const py = Math.floor(((p.y - r.y) * picture.height) / r.height);
    if (px < 0 || py < 0 || px >= picture.width || py >= picture.height) return true;
    g.readPixels(px, picture.height - 1 - py, 1, 1, g.RGBA, g.UNSIGNED_BYTE, sample);
    const c = rgb(bad ? CORAL : GOLD[2]);
    return c.every((v, i) => v === sample[i]);
  }

  function wordsStay(): boolean {
    const p = toPage(word.x, word.y);
    const at = Math.round(p.x * S.view.dpr);
    const foot = Math.round(p.y * S.view.dpr);
    const side = 64;
    if (at < side || at >= words.width - side || foot < side || foot >= words.height) return true;
    const pixels = ctx.getImageData(at - side / 2, foot - side, side, side).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] !== 255 || pixels[i + 1] !== 0 || pixels[i + 2] !== 255) continue;
      const prev = ink.get(S.view.z);
      if (prev === undefined) ink.set(S.view.z, i);
      return prev === undefined || prev === i;
    }
    return false;
  }
  return { corner, wordsStay };
}
