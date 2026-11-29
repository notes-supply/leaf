/** Read back just the pixels of a corner and a word. The projection comes from the camera handed
 * to input, independently of the WebGL and 2D drawing paths. Only the review page reads pixels. */
import { CORAL, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { type Floater, floaters } from "../src/fx.ts";
import { picture } from "../src/scene.ts";
import { S, toPage } from "../src/state.ts";

const distance = (a: number, b: number): number =>
  Math.max(...[0, 8, 16].map((n) => Math.abs(((a >> n) & 255) - ((b >> n) & 255))));

export function layers(words: HTMLCanvasElement, x: number, y: number) {
  const g = must(picture.getContext("webgl2"), "yard context");
  const ctx = must(words.getContext("2d"), "words context");
  const sample = new Uint8Array(4);
  const ink = new Map<number, number>();
  const word: Floater = { x, y, col: "#ff00ff", text: "I", ttl: 1000, life: 0 };
  floaters.push(word);

  function pixel(wx: number, wy: number): number | null {
    const p = toPage(wx, wy);
    const r = picture.getBoundingClientRect();
    const px = Math.floor(((p.x - r.x) * picture.width) / r.width);
    const py = Math.floor(((p.y - r.y) * picture.height) / r.height);
    if (px < 0 || py < 0 || px >= picture.width || py >= picture.height) return null;
    g.readPixels(px, picture.height - 1 - py, 1, 1, g.RGBA, g.UNSIGNED_BYTE, sample);
    return ((sample[0] ?? 0) << 16) | ((sample[1] ?? 0) << 8) | (sample[2] ?? 0);
  }

  function corner(tx: number, ty: number, bad: boolean): boolean {
    const k = Math.sin(S.t * 6) > 0 ? 0.5 : -0.5;
    if (pixel(tx * 16 + k, ty * 16 + k) === null) return true;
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
  /** A stationary world pixel may dim slowly with the lamps. A one- or two-frame excursion
   * between matching readings means a picture disappeared, moved, or covered it for those frames. */
  function watch(tx: number, ty: number) {
    const spots = [
      { name: "ground", x: tx * 16 + 2.5, y: (ty + 1) * 16 + 12.5 },
      { name: "crate", x: tx * 16 + 8.5, y: (ty - 1) * 16 + 8.5 },
      { name: "belt load", x: tx * 16 + 8.5, y: (ty + 2) * 16 + 6.5 },
    ].map((spot) => Object.assign(spot, { recent: [] as number[] }));
    return (fault: (message: string) => void): void => {
      for (const s of spots) {
        const v = pixel(s.x, s.y);
        if (v === null) {
          s.recent.length = 0;
          continue;
        }
        const last = s.recent.at(-1);
        for (const back of [2, 3]) {
          const was = s.recent.at(-back);
          if (last !== undefined && was !== undefined && distance(v, was) < 5 && distance(v, last) > 32) {
            fault(s.name + " blink");
            break;
          }
        }
        s.recent.push(v);
        if (s.recent.length > 3) s.recent.shift();
      }
    };
  }
  return { corner, wordsStay, watch };
}
