/**
 * The dusk the yard is drawn under, and its lamps and fires: the dusk laid on a layer of its own with
 * every pool of light cut out of it, then each fire's warm glow added (`lamplight`). The yard's scene
 * lights its own lamps by it (`scene.ts`), and so does what else stands under the same dusk (the
 * country's lamps and windows, `art/country/standing.ts`).
 */

import type { Layer, Painter } from "@sequoia-leaf/kit/painter.ts";
import { clamp, makeCanvas } from "@sequoia-leaf/kit/util.ts";

/** A pool of light: its middle and radius on the picture, how strong (0 to 1), and whether it marks power's reach. */
export interface Light {
  x: number;
  y: number;
  r: number;
  power: number;
  /** Lamplight that marks power's reach, rather than a fire's own glow. */
  reach: boolean;
  /** The moment a fire flickers at (a neighbour's yard held still: the moment it was taken); the frame's when not said. */
  at?: number;
}

function gradient(size: number, stops: readonly (readonly [number, string])[]): HTMLCanvasElement {
  const { c, g } = makeCanvas(size, size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, col] of stops) gr.addColorStop(at, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}
// Opening the page can report that canvas is unavailable before any light art is painted.
function radial(size: number, stops: readonly (readonly [number, string])[]): () => HTMLCanvasElement {
  let art: HTMLCanvasElement | undefined;
  return () => (art ??= gradient(size, stops));
}
/** Lamplight that reaches as far as power does: full almost to its edge, then gone. */
const REACHED = radial(128, [
  [0, "rgba(0,0,0,1)"],
  [0.74, "rgba(0,0,0,0.96)"],
  [0.9, "rgba(0,0,0,0.42)"],
  [1, "rgba(0,0,0,0)"],
]);
/** A fire's or a lantern's own soft pool, as in the town. */
const HOLE = radial(64, [
  [0, "rgba(0,0,0,1)"],
  [0.35, "rgba(0,0,0,0.85)"],
  [0.7, "rgba(0,0,0,0.32)"],
  [1, "rgba(0,0,0,0)"],
]);
const WARM = radial(64, [
  [0, "rgba(255,196,120,1)"],
  [0.4, "rgba(255,160,90,0.5)"],
  [1, "rgba(255,140,80,0)"],
]);
export const SPARK = radial(32, [
  [0, "rgba(255,236,170,1)"],
  [0.5, "rgba(255,200,110,0.35)"],
  [1, "rgba(255,180,90,0)"],
]);
/** Dusk, as the layer the lamps are cut out of is cleared to: `rgba(32,14,50,0.5)`, each colour multiplied by how solid, in whole 255ths as a canvas keeps it. */
export const DUSK = [16 / 255, 7 / 255, 25 / 255, 128 / 255] as const;
/** The dusk's own colour, before how solid it is (`DUSK`). */
export const DUSK_COLOUR = "#200e32";

/**
 * How much of the yard's dusk lies over the map at `P` screen pixels a tile: all of it close in (16 and
 * more, the near steps), none out at 2 and less (the map's daylight), and between, a like share a step.
 */
export const duskAt = (P: number): number => Math.min(1, Math.max(0, Math.log2(P / 2) / 3));
/** A pool of light `r` across each way from (`x`, `y`): the pool's picture enlarged, each pixel taking the pixel of it under its middle. */
const pool = (g: Painter, src: HTMLCanvasElement, x: number, y: number, r: number, a: number): void =>
  g.stretch(src, x - r, y - r, r * 2, r * 2, a);

/** A part of a yard's light made once (`lightMask`): its layer, the part's pixels there (`sx`, `sy`, `w` by `h`), and where it is laid on the picture, `dw` by `dh`. */
export interface LightLaid {
  readonly layer: Layer;
  readonly sx: number;
  readonly sy: number;
  readonly w: number;
  readonly h: number;
  readonly x: number;
  readonly y: number;
  readonly dw: number;
  readonly dh: number;
}

/** How small a yard's light is made, against its picture: soft pools want few pixels. */
export const MASK_SCALE = 0.25;

/** How large a part of a yard's light is laid at a time, in its pixels: only parts a pool reaches are laid. */
const LIGHT_PART = 256;

/**
 * A yard held still, its light made once (`lights`, from its land's corner) on `layer`, a quarter as fine: each pool
 * as the dusk is cut by it, over the box round them all. Gives the parts of it a pool reaches, each laid each frame
 * as one picture (`lamplight`'s `laid`), from the land's corner; never a pool at a time, never where no light falls.
 */
export function lightMask(g: Painter, layer: Layer, lights: readonly Light[]): LightLaid[] {
  const x0 = Math.floor(Math.min(...lights.map((l) => l.x - l.r)));
  const y0 = Math.floor(Math.min(...lights.map((l) => l.y - l.r)));
  const x1 = Math.ceil(Math.max(...lights.map((l) => l.x + l.r)));
  const y1 = Math.ceil(Math.max(...lights.map((l) => l.y + l.r)));
  const [w, h] = [x1 - x0, y1 - y0];
  layer.begin(Math.ceil(w * MASK_SCALE), Math.ceil(h * MASK_SCALE), undefined, MASK_SCALE);
  g.blend("over");
  for (const l of lights) pool(g, l.reach ? REACHED() : HOLE(), l.x - x0, l.y - y0, l.r, clamp(l.power * 0.9, 0, 1));
  layer.end();
  const parts: LightLaid[] = [];
  for (let py = 0; py < h; py += LIGHT_PART)
    for (let px = 0; px < w; px += LIGHT_PART) {
      const [pw, ph] = [Math.min(LIGHT_PART, w - px), Math.min(LIGHT_PART, h - py)];
      const reached = lights.some(
        (l) => l.x - x0 + l.r > px && l.x - x0 - l.r < px + pw && l.y - y0 + l.r > py && l.y - y0 - l.r < py + ph,
      );
      if (!reached) continue;
      const k = MASK_SCALE;
      parts.push({ layer, sx: px * k, sy: py * k, w: pw * k, h: ph * k, x: x0 + px, y: y0 + py, dw: pw, dh: ph });
    }
  return parts;
}

/**
 * Dusk over the picture (`W` by `H`), on `dusk`, with the first `n` of `lights` cut out of it, and the light of
 * each yard held still (`laid`, made once), then their warm glow. A fire flickers with the time `t` (seconds)
 * by where it is (`shift` is the picture's corner across, so a fire keeps its flicker as the view moves).
 */
export function lamplight(
  g: Painter,
  dusk: Layer,
  W: number,
  H: number,
  lights: readonly Light[],
  n: number,
  t: number,
  shift: number,
  laid: readonly LightLaid[] = [],
  ambient: readonly [number, number, number, number] = DUSK,
): void {
  dusk.begin(W, H, ambient);
  g.blend("cut");
  for (let k = 0; k < n; k++) {
    const l = lights[k];
    if (!l) continue;
    // A fire flickers by where it is on the screen.
    const a = clamp(l.power * (l.reach ? 0.9 : 0.93 + 0.07 * Math.sin((l.at ?? t) * 6 + l.x + shift)), 0, 1);
    pool(g, l.reach ? REACHED() : HOLE(), l.x, l.y, l.r, a);
  }
  for (const m of laid) g.stretchFrom(m.layer, m.sx, m.sy, m.w, m.h, m.x, m.y, m.dw, m.dh);
  g.blend("over");
  dusk.end();
  g.from(dusk, 0, 0, W, H, 0, 0);
  g.blend("add");
  for (let k = 0; k < n; k++) {
    const l = lights[k];
    if (l && !l.reach) pool(g, WARM(), l.x, l.y, l.r * 0.9, clamp(0.14 * l.power, 0, 0.5));
  }
  g.blend("over");
}
