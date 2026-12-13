/** The canvas that displays the yard and the layers its painter owns. */
import { type Layer, Painter, type PainterOptions } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { watchPicture } from "./picture-watch.ts";
import { chooseView } from "./view-choice.ts";
import { forgetStorage } from "./view/storage.ts";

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
    forgetStorage(picture.canvas);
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

export function resizeSurface(w: number, h: number, scale: number): void {
  if (stage.on) stage.on.p.scale = scale;
  w *= scale;
  h *= scale;
  if (picture.canvas.width !== w) picture.canvas.width = w;
  if (picture.canvas.height !== h) picture.canvas.height = h;
}
