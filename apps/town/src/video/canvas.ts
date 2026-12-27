/**
 * The page's canvases, off the page: Skia's, through skia-canvas, which draws as the browsers do, with the game's
 * font. Measured on 10 Dec 2026 against @napi-rs/canvas 1.2.1 on the Grove's ceremony: the same pictures to all but
 * 580 of 230,400 pixels (text edges), at 380 frames a second to its 233.
 */
import { join } from "node:path";

import { canvases, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { Canvas, FontLibrary, Image, loadImage } from "skia-canvas";

const FONTS = join(import.meta.dir, "..", "..", "..", "..", "packages", "kit", "src", "fonts");
const skia = new WeakMap<HTMLCanvasElement, Canvas>();

/** Every canvas the game makes from now on is Skia's, and draws its words in the game's font. */
export function drawOffPage(fonts = FONTS): void {
  FontLibrary.use("Minecraft", [join(fonts, "minecraft-regular.woff2"), join(fonts, "minecraft-bold.woff2")]);
  canvases.make = () => {
    const c = new Canvas(1, 1);
    // Hinted, the font's pixels fall on the canvas's: unhinted, Skia blurs them.
    c.getContext("2d").fontHinting = true;
    // The one place the two meet: skia-canvas draws as the page's canvas does, and the game only draws on it.
    const page = c as unknown as HTMLCanvasElement;
    skia.set(page, c);
    return page;
  };
}

const own = (c: HTMLCanvasElement): Canvas => {
  const found = skia.get(c);
  if (found === undefined) throw new Error("A canvas not made off the page");
  return found;
};

// It finds its native half by the class's name, which bundling changes: https://github.com/samizdatco/skia-canvas/blob/v4.0.2/lib/classes/neon.js
Object.defineProperty(Image, "name", { value: "Image" });

export async function sheetOf(png: Uint8Array): Promise<HTMLCanvasElement> {
  const skin = await loadImage(Buffer.from(png));
  const { c, g } = makeCanvas(skin.width, skin.height);
  g.drawImage(skin as unknown as HTMLImageElement, 0, 0);
  return c;
}

/** A canvas's pixels, RGBA, row by row. */
export const pixelsOf = (c: HTMLCanvasElement): Uint8Array => own(c).toBufferSync("raw");

/** A canvas as a PNG at twice its size, every pixel a square of four. */
export function pngTwice(c: HTMLCanvasElement): Uint8Array {
  const big = new Canvas(c.width * 2, c.height * 2);
  const g = big.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(own(c), 0, 0, big.width, big.height);
  return big.toBufferSync("png");
}
