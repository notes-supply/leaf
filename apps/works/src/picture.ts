/** The canvas that displays the yard and the layers its painter owns. */
import { type Layer, Painter, type PainterOptions } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { watchPicture } from "./picture-watch.ts";
import { chooseView } from "./view-choice.ts";

/**
 * The picture. The page shows this canvas itself, and no bigger than the ground and the light that
 * falls past it; the graphics card draws on it, once the page has opened it (`openPicture`).
 */
export const picture = { canvas: document.createElement("canvas") };
picture.canvas.id = "view";
/** What draws the picture: the painter, and the dusk and the pieces in hand as a layer each. */
interface Stage {
  readonly p: Painter;
  readonly dusk: Layer;
  readonly held: Layer;
  readonly check: (clear: string | null) => void;
}
export const stage: { on: Stage | null } = { on: null };
/** Opens the surface and keeps the camera pointed at the canvas that owns the picture. */
export function openPicture(
  sc: Scope,
  options: PainterOptions,
  mount: (canvas: HTMLCanvasElement) => void,
  broken: () => void,
  wipe: () => void,
): boolean {
  const p = Painter.open(picture.canvas, sc, options);
  if (!p) return false;
  const surface = (): void => {
    picture.canvas = p.canvas;
    chooseView(p);
    mount(p.canvas);
  };
  p.restored(() => {
    surface();
    wipe();
  });
  p.broken(broken);
  stage.on = { p, dusk: p.layer(), held: p.layer(), check: watchPicture(p, sc) };
  surface();
  return true;
}

/** What the card holds for the picture, in bytes, and how its atlas stands, for a review page. */
export const cardHolds = (): Pick<Painter, "memory" | "atlas" | "sent"> | null => stage.on?.p ?? null;

/** Waits for the card to have drawn the frame, for whoever times one. */
export const settle = (): void => stage.on?.p.settle();

/** Sizes the picture `w` by `h` of the yard's pixels at `scale`, its canvas kept as large as `most` (the canvas's pixels): no zoom step resizes it (`Painter.fit`). */
export function resizeSurface(w: number, h: number, scale: number, most: { w: number; h: number }): void {
  if (!stage.on) {
    [picture.canvas.width, picture.canvas.height] = [w * scale, h * scale];
    return;
  }
  stage.on.p.scale = scale;
  stage.on.p.fit(w * scale, h * scale, most);
}

/** The picture's size in the canvas's pixels, and the canvas's rows above it (the picture is its bottom-left corner). */
export function pictureSize(): { w: number; h: number; above: number } {
  const p = stage.on?.p;
  const [w, h] = p ? [p.width, p.height] : [picture.canvas.width, picture.canvas.height];
  return { w, h, above: picture.canvas.height - h };
}

/** Where the picture's top-left corner is on the page, in CSS pixels: the canvas's box, less its rows above the picture. */
export function pictureAt(): { x: number; y: number } {
  const box = picture.canvas.getBoundingClientRect();
  return { x: box.x, y: box.y + (pictureSize().above * box.height) / (picture.canvas.height || 1) };
}
