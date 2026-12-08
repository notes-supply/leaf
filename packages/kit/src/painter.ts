/** An ordered pixel painter. A change of drawing surface keeps its sheets and layers addressable: each
 * sheet's owner is told it came back empty (the `emptied` it was made with), as after a recovered WebGL
 * context, and puts on it again what it keeps there. */
import type { Blend, Layer, Sheet } from "./paint-types.ts";
import { CanvasPainter } from "./painter-2d.ts";
import { GlPainter } from "./painter-gl.ts";
import type { Release, Scope } from "./scope.ts";

export type { Blend, Layer, Sheet } from "./paint-types.ts";
export { rgba } from "./painter-gl.ts";

type Brush = GlPainter | CanvasPainter;
export interface PainterOptions {
  readonly force2d?: boolean;
  readonly fallback?: (reason: string, renderer: string) => void;
}

function rendererOf(gl: WebGL2RenderingContext): string {
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
}

function graphicsCard(c: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return c.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false });
  } catch {
    // Some browsers block graphics context creation as a security setting.
    return null;
  }
}

function software(c: HTMLCanvasElement): CanvasPainter | null {
  const g = c.getContext("2d");
  return g ? new CanvasPainter(g) : null;
}

export class Painter {
  #brush: Brush;
  #toCanvas: (() => void) | undefined;
  readonly renderer: string;
  #canvas: HTMLCanvasElement;
  readonly #sheets = new Map<Sheet, Sheet>();
  /** What each sheet's owner does when the card empties it: put on it again what it keeps there. */
  readonly #emptied = new Map<Sheet, () => void>();
  readonly #layers = new Map<Layer, Layer>();
  readonly #restored: (() => void)[] = [];
  readonly #broken: (() => void)[] = [];

  private constructor(c: HTMLCanvasElement, brush: Brush, renderer: string) {
    this.renderer = renderer;
    this.#canvas = c;
    this.#brush = brush;
  }

  static open(c: HTMLCanvasElement, sc: Scope, options: PainterOptions = {}): Painter | null {
    const gl = options.force2d ? null : graphicsCard(c);
    const renderer = gl ? rendererOf(gl) : "";
    if (gl) {
      const cardScope = sc.child();
      const card = GlPainter.open(c, cardScope, gl);
      if (card) {
        const p = new Painter(c, card, renderer);
        p.#watch(card, cardScope, renderer, options);
        return p;
      }
      cardScope.close();
    }
    // A canvas that accepted WebGL cannot also give us a 2D context.
    const surface = gl ? c.ownerDocument.importNode(c, false) : c;
    const brush = software(surface);
    if (!brush) return null;
    if (surface !== c) c.replaceWith(surface);
    options.fallback?.(options.force2d ? "forced" : gl ? "program failed" : "no webgl2", renderer);
    return new Painter(surface, brush, renderer);
  }

  #watch(card: GlPainter, sc: Scope, renderer: string, options: PainterOptions): void {
    let cancel: Release | undefined;
    const switchToCanvas = (): void => {
      this.#toCanvas = undefined;
      sc.close();
      const surface = this.#canvas.ownerDocument.importNode(this.#canvas, false);
      const brush = software(surface);
      if (!brush) {
        for (const tell of this.#broken) tell();
        return;
      }
      this.#canvas.replaceWith(surface);
      this.#brush = brush;
      this.#canvas = surface;
      for (const sheet of this.#sheets.keys()) this.#sheets.set(sheet, brush.sheet(sheet.w, sheet.h));
      for (const layer of this.#layers.keys()) this.#layers.set(layer, brush.layer());
      options.fallback?.("context lost", renderer);
      this.#repaint();
    };
    this.#toCanvas = switchToCanvas;
    sc.on(this.#canvas, "webglcontextlost", () => {
      cancel ??= sc.after(3000, switchToCanvas);
    });
    card.broken(switchToCanvas);
    card.restored(() => {
      cancel?.();
      cancel = undefined;
      this.#repaint();
    });
  }

  #repaint(): void {
    // Every sheet came back empty: its owner is told first, each one, whoever made it.
    for (const emptied of this.#emptied.values()) emptied();
    for (const tell of this.#restored) tell();
  }
  /** Hears the card come back (to paint again what was kept on it); gives back what stops the hearing. */
  restored(told: () => void): () => void {
    this.#restored.push(told);
    return () => {
      const k = this.#restored.indexOf(told);
      if (k >= 0) this.#restored.splice(k, 1);
    };
  }
  /** How many hear the card come back: for a test that what listened has let go. */
  get hearing(): number {
    return this.#restored.length;
  }
  broken(told: () => void): void {
    this.#broken.push(told);
  }

  get webgl(): boolean {
    return this.#brush instanceof GlPainter;
  }
  canEnlarge(): boolean {
    return !(this.#brush instanceof GlPainter) || this.#brush.canEnlarge();
  }
  get scale(): number {
    return this.#brush.scale;
  }
  set scale(value: number) {
    this.#brush.scale = value > 1 && !this.canEnlarge() ? 1 : value;
  }
  origin(x: number, y: number): void {
    this.#brush.originX = x;
    this.#brush.originY = y;
  }

  /** A caller about to draw can recover a lost surface in this frame. */
  recover(): void {
    if (this.lost) this.#toCanvas?.();
  }

  get canvas(): HTMLCanvasElement {
    return this.#canvas;
  }
  get lost(): boolean {
    return this.#brush instanceof GlPainter && this.#brush.lost;
  }
  get most(): number {
    return this.#brush.most;
  }
  get atlas() {
    return this.#brush.atlas;
  }
  get memory() {
    return this.#brush.memory;
  }
  get sent() {
    return this.#brush.sent;
  }
  /** Whether the card was behind as this frame began (`GlPainter.behind`); null where it cannot be told: the 2D painter. */
  get behind(): boolean | null {
    return this.#brush instanceof GlPainter ? this.#brush.behind : null;
  }
  begin(clear: string | null): boolean {
    return this.#brush.begin(clear);
  }
  end(): void {
    this.#brush.end();
  }
  settle(): void {
    this.#brush.settle();
  }
  blend(how: Blend): void {
    this.#brush.blend(how);
  }
  disc(x = 0, y = 0, r = -1): void {
    this.#brush.disc(x, y, r);
  }
  pic(c: HTMLCanvasElement, x: number, y: number, a = 1): void {
    this.#brush.pic(c, x, y, a);
  }
  part(c: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    this.#brush.part(c, sx, sy, w, h, x, y, a);
  }
  stretch(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, a = 1): void {
    this.#brush.stretch(c, x, y, w, h, a);
  }
  rect(x: number, y: number, w: number, h: number, colour: string, a = 1): void {
    this.#brush.rect(x, y, w, h, colour, a);
  }

  /**
   * A sheet on the card, `w` by `h`. The card may take back what is on it (the context lost and given
   * back, or the page moved to the plain canvas): then `emptied` is called, and whoever made the sheet
   * puts on it again what it keeps there. No sheet is made without saying what to do then.
   */
  sheet(w: number, h: number, emptied: () => void): Sheet {
    const sheet: Sheet = { w, h, put: (c, x, y) => this.#sheets.get(sheet)?.put(c, x, y) };
    this.#sheets.set(sheet, this.#brush.sheet(w, h));
    this.#emptied.set(sheet, emptied);
    return sheet;
  }

  drop(sheet: Sheet): void {
    const src = this.#sheets.get(sheet);
    if (src) this.#brush.drop(src);
    this.#sheets.delete(sheet);
    this.#emptied.delete(sheet);
  }

  layer(): Layer {
    const layer: Layer = {
      begin: (w, h, clear) => this.#layers.get(layer)?.begin(w, h, clear),
      end: () => this.#layers.get(layer)?.end(),
      release: () => this.#layers.get(layer)?.release(),
    };
    this.#layers.set(layer, this.#brush.layer());
    return layer;
  }

  from(src: Sheet | Layer, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    const current = "put" in src ? this.#sheets.get(src) : this.#layers.get(src);
    if (current) this.#brush.from(current, sx, sy, w, h, x, y, a);
  }

  /** The part (`sx`, `sy`, `w`, `h`) of a sheet laid at another size (`dw`, `dh`), its corner at (`x`, `y`): each pixel the nearest of the part's. */
  stretchFrom(
    src: Sheet,
    sx: number,
    sy: number,
    w: number,
    h: number,
    x: number,
    y: number,
    dw: number,
    dh: number,
  ): void {
    const current = this.#sheets.get(src);
    if (current) this.#brush.stretchFrom(current, sx, sy, w, h, x, y, dw, dh);
  }
}
