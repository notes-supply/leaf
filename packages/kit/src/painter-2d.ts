/** Canvas 2D implements the same ordered boxes, sheets and layers as the WebGL painter. */
import type { Blend, Layer, Rgba, Sheet } from "./paint-types.ts";
import { type Ctx, makeCanvas } from "./util.ts";

const blends = { over: "source-over", add: "lighter", cut: "destination-out" } as const;
const empty = [0, 0, 0, 0] as const;
const bytes = (canvases: Iterable<HTMLCanvasElement>): number =>
  Array.from(canvases).reduce((sum, c) => sum + c.width * c.height * 4, 0);

function put(g: Ctx, image: TexImageSource, x: number, y: number): void {
  if (image instanceof ImageData) return g.putImageData(image, x, y);
  const w =
    "videoWidth" in image
      ? image.videoWidth
      : "naturalWidth" in image
        ? image.naturalWidth
        : "displayWidth" in image
          ? image.displayWidth
          : image.width;
  const h =
    "videoHeight" in image
      ? image.videoHeight
      : "naturalHeight" in image
        ? image.naturalHeight
        : "displayHeight" in image
          ? image.displayHeight
          : image.height;
  // A sheet upload replaces transparent pixels too, but leaves the rest of the sheet alone.
  g.clearRect(x, y, w, h);
  g.drawImage(image, x, y);
}

export class CanvasPainter {
  readonly most = 4096;
  readonly atlas = { size: 0, pictures: 0, turns: 0 };
  readonly sent = { batches: 0, boxes: 0 };
  readonly #screen: Ctx;
  readonly #sheets = new Map<Sheet, HTMLCanvasElement>();
  readonly #layers = new Map<Layer, HTMLCanvasElement>();
  #g: Ctx;
  #blend: Blend = "over";
  #mask: readonly [number, number, number] | null = null;

  constructor(g: Ctx) {
    this.#g = this.#screen = g;
  }

  get memory() {
    return { atlas: 0, boxes: 0, sheets: bytes(this.#sheets.values()), layers: bytes(this.#layers.values()) };
  }

  #unclip(): void {
    if (this.#mask) this.#g.restore();
  }

  #aim(g: Ctx, clear?: string | null): void {
    this.#g = g;
    g.imageSmoothingEnabled = false;
    if (clear !== undefined) {
      g.globalAlpha = 1;
      g.clearRect(0, 0, g.canvas.width, g.canvas.height);
      if (clear !== null) {
        g.globalCompositeOperation = "source-over";
        g.fillStyle = clear;
        g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      }
    }
    if (this.#mask) {
      g.save();
      g.beginPath();
      g.arc(...this.#mask, 0, Math.PI * 2);
      g.clip();
    }
    g.globalCompositeOperation = blends[this.#blend];
  }

  begin(clear: string | null): boolean {
    this.#unclip();
    this.#mask = null;
    this.#blend = "over";
    this.sent.batches = this.sent.boxes = 0;
    this.#aim(this.#screen, clear);
    return true;
  }

  end(): void {
    // Canvas draws each box as it is submitted.
  }

  settle(): void {
    this.#screen.getImageData(0, 0, 1, 1);
  }

  blend(how: Blend): void {
    this.#blend = how;
    this.#g.globalCompositeOperation = blends[how];
  }

  disc(x = 0, y = 0, r = -1): void {
    if (r < 0 && !this.#mask) return;
    this.#unclip();
    this.#mask = r < 0 ? null : [x, y, r];
    this.#aim(this.#g);
  }

  #box(a: number): Ctx {
    this.sent.boxes++;
    this.#g.globalAlpha = a;
    return this.#g;
  }

  pic(c: HTMLCanvasElement, x: number, y: number, a = 1): void {
    this.#box(a).drawImage(c, Math.round(x), Math.round(y));
  }

  part(c: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    this.#box(a).drawImage(c, sx, sy, w, h, Math.round(x), Math.round(y), w, h);
  }

  stretch(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, a = 1): void {
    this.#box(a).drawImage(c, x, y, w, h);
  }

  rect(x: number, y: number, w: number, h: number, colour: string, a = 1): void {
    const g = this.#box(a);
    g.fillStyle = colour;
    const left = Math.round(x),
      top = Math.round(y);
    g.fillRect(left, top, Math.round(x + w) - left, Math.round(y + h) - top);
  }

  sheet(w: number, h: number): Sheet {
    const { c, g } = makeCanvas(w, h);
    const sheet: Sheet = { w, h, put: (image, x, y) => put(g, image, x, y) };
    this.#sheets.set(sheet, c);
    return sheet;
  }

  drop(sheet: Sheet): void {
    this.#sheets.delete(sheet);
  }

  from(src: Sheet | Layer, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    const c = "put" in src ? this.#sheets.get(src) : this.#layers.get(src);
    if (c?.width && c.height) this.part(c, sx, sy, w, h, x, y, a);
  }

  layer(): Layer {
    const { c, g } = makeCanvas(1, 1, true);
    const layer: Layer = {
      begin: (w, h, [r, green, b, a]: Rgba = empty) => {
        this.#unclip();
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
        // Layer colours from the painter are already premultiplied. CSS accepts straight RGB.
        this.#aim(g, a ? `rgba(${(r * 255) / a},${(green * 255) / a},${(b * 255) / a},${a})` : null);
      },
      end: () => {
        this.#unclip();
        this.#aim(this.#screen);
      },
      release: () => {
        if (c.width) c.width = c.height = 0;
      },
    };
    this.#layers.set(layer, c);
    return layer;
  }
}
