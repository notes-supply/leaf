import type { Blend, Layer, Rgba, Sheet } from "./paint-types.ts";
import { type Ctx, makeCanvas } from "./util.ts";

const blends = { over: "source-over", add: "lighter", cut: "destination-out" } as const;
const empty = [0, 0, 0, 0] as const;
const bytes = (canvases: Iterable<HTMLCanvasElement>): number =>
  Array.from(canvases).reduce((sum, c) => sum + c.width * c.height * 4, 0);

function put(g: Ctx, image: TexImageSource, x: number, y: number): void {
  if ("data" in image) return g.putImageData(image, x, y);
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
  g.clearRect(x, y, w, h);
  g.drawImage(image, x, y);
}

export class CanvasPainter {
  scale = 1;
  originX = 0;
  originY = 0;
  readonly most = 4096;
  readonly atlas = { size: 0, pictures: 0, turns: 0 };
  readonly sent = { batches: 0, boxes: 0, uploaded: 0 };
  readonly #screen: Ctx;
  readonly #sheets = new Map<Sheet, HTMLCanvasElement>();
  readonly #layers = new Map<Layer, HTMLCanvasElement>();
  #g: Ctx;
  #root: Ctx;
  #art: Ctx | null = null;
  #blend: Blend = "over";
  #mask: readonly [number, number, number] | null = null;

  constructor(g: Ctx) {
    this.#root = this.#g = this.#screen = g;
  }

  get memory() {
    return { atlas: 0, boxes: 0, sheets: bytes(this.#sheets.values()), layers: bytes(this.#layers.values()) };
  }

  #unclip(): void {
    if (this.#mask) this.#g.restore();
  }

  #aim(g: Ctx, clear?: string | null): void {
    this.#g = g;
    g.resetTransform();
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
    if (g === this.#screen)
      g.setTransform(this.scale, 0, 0, this.scale, -this.originX * this.scale, -this.originY * this.scale);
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
    this.#root = this.#screen;
    if (this.scale > 1) {
      const art = (this.#art ??= makeCanvas(1, 1).g);
      const w = Math.ceil(this.#screen.canvas.width / this.scale);
      const h = Math.ceil(this.#screen.canvas.height / this.scale);
      if (art.canvas.width !== w) art.canvas.width = w;
      if (art.canvas.height !== h) art.canvas.height = h;
      this.#root = art;
    }
    this.#aim(this.#root, clear);
    return true;
  }

  end(): void {
    this.#present(false);
  }

  #present(moving: boolean): void {
    if (this.#g !== this.#root || this.#root === this.#screen) return;
    const g = this.#screen;
    g.imageSmoothingEnabled = false;
    g.globalCompositeOperation = "copy";
    g.globalAlpha = 1;
    g.setTransform(this.scale, 0, 0, this.scale, -this.originX * this.scale, -this.originY * this.scale);
    g.drawImage(this.#root.canvas, 0, 0);
    if (moving) {
      this.#unclip();
      this.#root = g;
      this.#aim(g);
    }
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

  #pixel(at: number): number {
    const s = this.#g === this.#screen ? this.scale : 1;
    return Math.round(at * s) / s;
  }

  pic(c: HTMLCanvasElement, x: number, y: number, a = 1): void {
    if (!Number.isInteger(x) || !Number.isInteger(y)) this.#present(true);
    this.#box(a).drawImage(c, this.#pixel(x), this.#pixel(y));
  }

  part(c: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    if (!Number.isInteger(x) || !Number.isInteger(y)) this.#present(true);
    this.#box(a).drawImage(c, sx, sy, w, h, this.#pixel(x), this.#pixel(y), w, h);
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
    const sheet: Sheet = {
      w,
      h,
      put: (image, x, y) => put(g, image, x, y),
      patch: (image, x, y, width, height) => g.putImageData(image, 0, 0, x, y, width, height),
    };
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

  stretchFrom(
    src: Sheet | Layer,
    sx: number,
    sy: number,
    w: number,
    h: number,
    x: number,
    y: number,
    dw: number,
    dh: number,
  ): void {
    const c = "put" in src ? this.#sheets.get(src) : this.#layers.get(src);
    if (!c?.width || !c.height) return;
    const g = this.#box(1);
    const reduce =
      !("put" in src) &&
      g === this.#screen &&
      this.scale === 1 &&
      !this.#mask &&
      sx === 0 &&
      sy === 0 &&
      w === c.width &&
      h === c.height &&
      dw < w &&
      dh < h;
    if (reduce) g.imageSmoothingEnabled = true;
    g.drawImage(c, sx, sy, w, h, this.#pixel(x), this.#pixel(y), dw, dh);
    if (reduce) g.imageSmoothingEnabled = false;
  }

  layer(): Layer {
    const { c, g } = makeCanvas(1, 1, true);
    const layer: Layer = {
      begin: (w, h, clear: Rgba | null = empty, scale = 1) => {
        this.#unclip();
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
        if (clear === null) this.#aim(g);
        else {
          const [r, green, b, a] = clear;
          this.#aim(g, a ? `rgba(${(r * 255) / a},${(green * 255) / a},${(b * 255) / a},${a})` : null);
        }
        if (scale !== 1) g.setTransform(scale, 0, 0, scale, 0, 0);
      },
      end: () => {
        this.#unclip();
        this.#aim(this.#root);
      },
      release: () => {
        if (c.width) c.width = c.height = 0;
      },
    };
    this.#layers.set(layer, c);
    return layer;
  }
}
