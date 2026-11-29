/**
 * Lazy GPU-placed surfaces and pixel-art transforms for baked figure canvases.
 * Blitting figures, bases, tools and stars onto a GPU stage buffer stays GPU->GPU while CPU
 * portrait outputs keep reading directly from CPU canvases.
 */
import { mirrorsOn } from "@sequoia-leaf/kit/mirrors.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

const cache = { surfaces: new WeakMap<HTMLCanvasElement, { c: HTMLCanvasElement; g: Ctx }>(), lost: false };

/** Marks whether the GPU 2D context is lost; while lost, `surface()` falls back to plain CPU canvases. */
export function setFigureGpuLost(lost: boolean): void {
  cache.lost = lost;
  if (lost) cache.surfaces = new WeakMap();
}

/** Returns a GPU-placed copy of `src` when mirrors are enabled; otherwise returns plain `src` without allocating. */
export function surface(src: HTMLCanvasElement, plain: boolean): HTMLCanvasElement {
  if (plain || !mirrorsOn() || cache.lost) return src;
  const hit = cache.surfaces.get(src);
  if (hit && hit.c.width === src.width && hit.c.height === src.height && !hit.g.isContextLost?.()) return hit.c;
  try {
    const { c, g } = makeCanvas(src.width, src.height, true);
    if (g.isContextLost?.()) return src;
    g.drawImage(src, 0, 0);
    if (g.isContextLost?.()) return src;
    cache.surfaces.set(src, { c, g });
    return c;
  } catch {
    return src;
  }
}

/** Clears cached figure GPU surfaces after a canvas context loss. */
export function dropFigureMirrors(): void {
  cache.surfaces = new WeakMap();
}

/** Every solid pixel of a picture in one colour. */
export function tinted(src: HTMLCanvasElement, colour: string): HTMLCanvasElement {
  const { c, g } = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const [r, gg, b] = rgb(colour);
  for (let i = 0; i < img.data.length; i += 4) {
    if ((img.data[i + 3] ?? 0) < 40) continue;
    img.data[i] = r;
    img.data[i + 1] = gg;
    img.data[i + 2] = b;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** The same picture with its edge (every solid pixel beside a clear one) in another colour. */
export function reEdged(src: HTMLCanvasElement, colour: string): HTMLCanvasElement {
  const { c, g } = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const solid = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < c.width && y < c.height && (img.data[(y * c.width + x) * 4 + 3] ?? 0) >= 40;
  const [r, gg, b] = rgb(colour);
  const edge: number[] = [];
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (solid(x, y) && !(solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)))
        edge.push((y * c.width + x) * 4);
  for (const i of edge) {
    img.data[i] = r;
    img.data[i + 1] = gg;
    img.data[i + 2] = b;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** A picture turned a quarter round, the way a carved figure tips over. */
export function tipped(src: HTMLCanvasElement, left: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(src.height, src.width);
  if (left) {
    g.translate(0, src.width);
    g.rotate(-Math.PI / 2);
  } else {
    g.translate(src.height, 0);
    g.rotate(Math.PI / 2);
  }
  g.drawImage(src, 0, 0);
  return c;
}

/** A picture turned upside down where it lies: how one that already lies flat falls (belly up). */
export function turnedOver(src: HTMLCanvasElement): HTMLCanvasElement {
  const { c, g } = makeCanvas(src.width, src.height);
  g.translate(0, src.height);
  g.scale(1, -1);
  g.drawImage(src, 0, 0);
  return c;
}
