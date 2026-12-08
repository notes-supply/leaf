/**
 * Pixel pictures drawn by the graphics card (WebGL2), for a game that draws its world small and lets
 * the page enlarge it. Everything is a box of the picture filled from a box of a texture, in the
 * order it was asked for, so what is drawn later lies over what was drawn before, as on a canvas.
 *
 * - Small pictures (canvases the art code painted) are copied onto one atlas (`atlas.ts`) the first
 *   time each is drawn, and drawn from it afterwards: a picture must not be painted on again once it
 *   has been drawn. A flat colour is the atlas's one white pixel, tinted.
 * - A large picture kept by its owner (the ground, a plan) is a `Sheet`: a texture of its own that
 *   the owner copies canvases onto.
 * - A `Layer` is a picture drawn here and then laid on another, whole and as faint as asked: dusk
 *   with the lamps cut out of it, pieces not yet built.
 *
 * Boxes are gathered and sent to the card together; a batch ends only where the texture, the way of
 * blending, the round mask or the picture drawn on changes.
 *
 * The card may take everything back (`webglcontextlost`). Nothing is drawn until it returns
 * (`webglcontextrestored`); then the program, the atlas, the sheets and the layers are made again,
 * empty, and whoever asked (`restored`) is told to paint what they keep on a sheet again.
 *
 * A card may also hand over a context and then refuse the painter's program (a phone's driver that
 * will not compile or link it). The caller opens Canvas 2D then, and when a recovered card refuses
 * the program, the caller is told (`broken`) so it can switch the surface.
 */

import { Atlas } from "./atlas.ts";
import type { Blend, Layer, Rgba, Sheet } from "./paint-types.ts";
import { artFragment, artVertex, pictureFragment, pictureVertex } from "./picture-shader.ts";
import type { Scope } from "./scope.ts";

/** Boxes sent to the card in one go, at most; and the bytes of each: its box (4 floats), its box of the texture and its tint (4 shorts each). */
const BATCH = 8192;
const BYTES = 32;
/** The most fences kept unpassed: enough to say the card is behind, however far. */
const FENCES = 3;
/**
 * Frames running that copied nothing up to the card before its state is told: a copy (the floor's
 * chunks painted ahead, a picture new to the atlas) can hold the card or the browser's side of it up,
 * and that is the page's own work, which a lower resolution does not make less.
 */
const QUIET = 4;
/** The atlas's size at first, and the largest it grows to, each way. */
const ATLAS = { first: 1024, most: 4096 } as const;

const COLOURS = new Map<string, Rgba>();
/** A colour as the styles write it (`#rrggbb`, `rgb(r,g,b)`, `rgba(r,g,b,a)`), as numbers. */
export function rgba(css: string): Rgba {
  let c = COLOURS.get(css);
  if (c) return c;
  if (css.startsWith("#")) {
    const n = parseInt(css.slice(1), 16);
    c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  } else {
    const [r = 0, g = 0, b = 0, a = 1] = css
      .slice(css.indexOf("(") + 1, css.indexOf(")"))
      .split(",")
      .map(Number);
    c = [r / 255, g / 255, b / 255, a];
  }
  COLOURS.set(css, c);
  return c;
}

/** A texture and its size. */
interface Tex {
  t: WebGLTexture | null;
  w: number;
  h: number;
}

/** What the card holds for the painter: made when it opens, and again when the card comes back. */
interface Program {
  readonly program: WebGLProgram;
  readonly view: WebGLUniformLocation | null;
  readonly origin: WebGLUniformLocation | null;
  readonly enlarged: WebGLUniformLocation | null;
  readonly disc: WebGLUniformLocation | null;
}

interface Made extends Program {
  readonly buffer: WebGLBuffer;
  readonly atlas: Tex;
}

/** A shader compiled, or null where the card refuses it (or is lost). */
function shader(gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader | null {
  const s = gl.createShader(kind);
  if (!s) return null;
  gl.shaderSource(s, source);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}

/** A texture of a size, clear, read a pixel for a pixel. */
function texture(gl: WebGL2RenderingContext, w: number, h: number): WebGLTexture | null {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/**
 * The program, the boxes' buffer and how the card reads it, and the atlas's texture; or null where
 * the card will not compile or link the program, or is lost: nothing can be drawn with it.
 */
function link(gl: WebGL2RenderingContext, vert: string, frag: string): Program | null {
  const program = gl.createProgram();
  const vertex = shader(gl, gl.VERTEX_SHADER, vert);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, frag);
  if (!program || !vertex || !fragment) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  return {
    program,
    view: gl.getUniformLocation(program, "uView"),
    origin: gl.getUniformLocation(program, "uOrigin"),
    enlarged: gl.getUniformLocation(program, "uEnlarged"),
    disc: gl.getUniformLocation(program, "uDisc"),
  };
}

function make(gl: WebGL2RenderingContext, atlasSize: number): Made | null {
  const art = link(gl, artVertex, artFragment);
  const buffer = gl.createBuffer();
  if (!art || !buffer) return null;
  gl.useProgram(art.program);
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, BYTES, 0);
  gl.vertexAttribPointer(1, 4, gl.UNSIGNED_SHORT, false, BYTES, 16);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_SHORT, true, BYTES, 24);
  for (let k = 0; k < 3; k++) {
    gl.enableVertexAttribArray(k);
    gl.vertexAttribDivisor(k, 1);
  }
  gl.enable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const atlas = { t: texture(gl, atlasSize, atlasSize), w: atlasSize, h: atlasSize };
  return { ...art, buffer, atlas };
}

/** The bytes some textures take on the card: four a pixel. */
const bytesOf = (all: Iterable<Tex>): number => [...all].reduce((n, t) => n + t.w * t.h * 4, 0);

/** A tint that leaves a picture as it is, and nothing at all. */
const WHOLE: Rgba = [1, 1, 1, 1];
const CLEAR: Rgba = [0, 0, 0, 0];
/** What stands for the white pixel in the atlas's corner, so that no picture is placed on it. */
const WHITE = {};

/** A layer as the painter keeps it: its texture and what draws onto it. */
interface Target extends Tex {
  f: WebGLFramebuffer | null;
}

export class GlPainter {
  readonly #c: HTMLCanvasElement;
  readonly #gl: WebGL2RenderingContext;
  scale = 1;
  originX = 0;
  originY = 0;
  #made: Made;
  #using: Program;
  #fine: Program | null | undefined;
  readonly #atlas: Atlas<object>;
  /** Placed canvases with their pixel dimensions cached so hot `pic()` calls avoid DOM getters. */
  readonly #slots = new Map<
    HTMLCanvasElement,
    { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  >();
  /** The sheets and layers handed out, each with what the painter keeps of it. */
  readonly #sheets = new Map<Sheet, Tex>();
  readonly #layers = new Map<Layer, Target>();
  readonly #restored: (() => void)[] = [];
  readonly #broken: (() => void)[] = [];
  #lost = false;

  /** The boxes gathered and not yet sent: as floats and as shorts over the same bytes, and how many. */
  readonly #bytes = new ArrayBuffer(BATCH * BYTES);
  readonly #floats = new Float32Array(this.#bytes);
  readonly #shorts = new Uint16Array(this.#bytes);
  #count = 0;
  /** What the gathered boxes are drawn with: the texture, the blending, the round mask, and the picture drawn on. */
  #tex: Tex;
  #blend: Blend = "over";
  #disc: readonly [number, number, number] = [0, 0, -1];
  #onto: Target | null = null;
  /** How many batches and boxes the frame has sent, and pixels copied up to the card, for whoever measures it. */
  readonly sent = { batches: 0, boxes: 0, uploaded: 0 };
  /**
   * A fence set as each frame begins, after all the frames before it, oldest first, until the card has
   * passed it: kept only once someone asks whether the card is behind (`behind`).
   */
  readonly #fences: WebGLSync[] = [];
  #fenced = false;
  #counted = false;
  #behind: boolean | null = null;
  /** Frames running, to this one's beginning, that copied nothing up to the card. */
  #quiet = 0;

  /**
   * A painter on a canvas, or null where the browser has no WebGL2 or its card refuses the painter's
   * program. `sc` holds its listening.
   */
  static open(c: HTMLCanvasElement, sc: Scope, gl: WebGL2RenderingContext): GlPainter | null {
    const most = Math.min(ATLAS.most, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || ATLAS.first);
    const atlas = new Atlas<object>(ATLAS.first, most);
    const made = make(gl, atlas.size);
    return made ? new GlPainter(c, gl, sc, atlas, made) : null;
  }

  private constructor(c: HTMLCanvasElement, gl: WebGL2RenderingContext, sc: Scope, atlas: Atlas<object>, made: Made) {
    this.#c = c;
    this.#gl = gl;
    this.#atlas = atlas;
    this.#using = this.#made = made;
    this.#tex = this.#made.atlas;
    this.#white();
    sc.on(c, "webglcontextlost", (e) => {
      // Unless this is said, the browser never gives the card back.
      e.preventDefault();
      this.#lost = true;
      this.#count = 0;
      // The card's fences went with it.
      this.#fences.length = 0;
      this.#counted = false;
      this.#behind = null;
      this.#quiet = 0;
    });
    sc.on(c, "webglcontextrestored", () => this.#remake());
  }

  /**
   * Everything on the card made again, empty, once the card is back; and those who keep sheets told.
   * A card that comes back refusing the program is no card: the painter stays lost, and says so.
   */
  #remake(): void {
    const gl = this.#gl;
    this.#atlas.empty();
    this.#slots.clear();
    const made = make(gl, this.#atlas.size);
    if (!made) {
      // Lost again meanwhile, it will come back again; refused, it will not.
      if (!gl.isContextLost()) for (const told of this.#broken) told();
      return;
    }
    this.#lost = false;
    this.#fine = undefined;
    this.#using = this.#made = made;
    this.#tex = this.#made.atlas;
    this.#white();
    this.#onto = null;
    this.#count = 0;
    for (const s of this.#sheets.values()) s.t = texture(gl, s.w, s.h);
    for (const l of this.#layers.values()) if (l.w > 0) this.#size(l, l.w, l.h);
    for (const told of this.#restored) told();
  }

  /** Whether the card has taken everything back, and nothing can be drawn until it returns. */
  get lost(): boolean {
    return this.#lost;
  }

  /** Compile the enlarged sampler only on a device that will use it. Both programs share the box buffer and atlas. */
  canEnlarge(): boolean {
    if (this.#fine === undefined) this.#fine = link(this.#gl, pictureVertex, pictureFragment);
    return this.#fine !== null;
  }

  /** The longest side a sheet may have. */
  get most(): number {
    return Number(this.#gl.getParameter(this.#gl.MAX_TEXTURE_SIZE)) || ATLAS.first;
  }

  /** How large the atlas is each way, how many pictures are on it, and how many times it has started again. */
  get atlas(): { size: number; pictures: number; turns: number } {
    return { size: this.#atlas.size, pictures: this.#atlas.count, turns: this.#atlas.turn };
  }

  /** Calls `told` each time the card comes back: every sheet is empty then. */
  restored(told: () => void): void {
    this.#restored.push(told);
  }

  /** Calls `told` if the card comes back and refuses the painter's program: it stays lost, and nothing is drawn again. */
  broken(told: () => void): void {
    this.#broken.push(told);
  }

  // ---------- a frame ----------

  /** Begins a frame on the canvas at its size now, cleared to a colour (or to nothing). Gives false while the card is lost: draw nothing. */
  begin(clear: string | null): boolean {
    if (this.#lost) return false;
    const gl = this.#gl;
    if (this.#fenced) this.#fence();
    this.sent.batches = 0;
    this.sent.boxes = 0;
    this.sent.uploaded = 0;
    this.#aim(null);
    const [r, g, b, a] = clear === null ? [0, 0, 0, 0] : rgba(clear);
    gl.clearColor(r * a, g * a, b * a, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.#blend = "over";
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.#disc = [0, 0, -1];
    gl.uniform3f(this.#using.disc, 0, 0, -1);
    return true;
  }

  /** Ends the frame: everything gathered is sent. */
  end(): void {
    this.#flush();
  }

  /**
   * Whether the card was behind as this frame began: it had not yet drawn the frame before last (nor
   * shown it, where the browser's showing is the card's work too). A frame long for the page's own
   * work, a collection, or the browser's, leaves the card time to draw everything before it: never
   * behind. Null where it is not told: until two frames have begun since it was first asked, after the
   * card was lost, and unless the frames (`QUIET`) before this one copied nothing up to the card.
   */
  get behind(): boolean | null {
    this.#fenced = true;
    return this.#behind;
  }

  /** At a frame's beginning: the fences the card has passed let go of, whether it has passed last frame's, and this frame's set. */
  #fence(): void {
    const gl = this.#gl;
    const fences = this.#fences;
    while (fences.length > 0) {
      const f = fences[0];
      if (f === undefined || gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED) break;
      gl.deleteSync(f);
      fences.shift();
    }
    // Last frame's fence, set after the frame before last: not passed, the card has not drawn that.
    this.#quiet = this.sent.uploaded > 0 ? 0 : this.#quiet + 1;
    this.#behind = this.#counted && this.#quiet >= QUIET ? fences.length > 0 : null;
    this.#counted = true;
    // However far behind, three are enough to say so: the oldest let go of.
    while (fences.length >= FENCES) gl.deleteSync(fences.shift() ?? null);
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (f) fences.push(f);
  }

  /** Waits for the card to have drawn everything sent, for whoever times a frame. */
  settle(): void {
    this.#flush();
    this.#gl.readPixels(0, 0, 1, 1, this.#gl.RGBA, this.#gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Draws from here on onto a layer, or with null onto the canvas. */
  #aim(onto: Target | null): void {
    const gl = this.#gl;
    this.#flush();
    this.#onto = onto;
    const program = (this.scale > 1 && this.#fine) || this.#made;
    if (this.#using !== program) {
      this.#using = program;
      gl.useProgram(program.program);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, onto ? onto.f : null);
    const w = onto ? onto.w : this.#c.width;
    const h = onto ? onto.h : this.#c.height;
    gl.viewport(0, 0, w, h);
    // The canvas's first row is its top; a layer's first row is the first of its texture.
    if (program === this.#fine) {
      gl.uniform2f(program.origin, onto ? 0 : this.originX, onto ? 0 : this.originY);
      gl.uniform1i(program.enlarged, Number(!onto));
    }
    if (onto) gl.uniform4f(program.view, 2 / w, 2 / h, -1, -1);
    else gl.uniform4f(program.view, (2 * this.scale) / w, (-2 * this.scale) / h, -1, 1);
  }

  /** Sends the boxes gathered to the card, as one draw. */
  #flush(): void {
    const n = this.#count;
    if (n === 0) return;
    this.#count = 0;
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#tex.t);
    gl.bufferData(gl.ARRAY_BUFFER, this.#floats, gl.STREAM_DRAW, 0, (n * BYTES) / 4);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    this.sent.batches++;
    this.sent.boxes += n;
  }

  /** How what is drawn from here on joins what is under it. */
  blend(how: Blend): void {
    if (how === this.#blend) return;
    this.#flush();
    this.#blend = how;
    const gl = this.#gl;
    if (how === "over") gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    else if (how === "add") gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
  }

  /**
   * From here on only what lies within `r` pixels of (`x`, `y`) is drawn, its edge softened over a
   * pixel as a canvas softens a circle's; with no radius, everything is drawn again.
   */
  disc(x = 0, y = 0, r = -1): void {
    const d = this.#disc;
    if (d[0] === x && d[1] === y && d[2] === r) return;
    this.#flush();
    this.#disc = [x, y, r];
    this.#gl.uniform3f(this.#using.disc, x, y, r);
  }

  // ---------- boxes ----------

  /** Gathers one box: (`x`, `y`, `w`, `h`) of the picture from (`sx`, `sy`, `sw`, `sh`) of a texture, tinted (already multiplied by how solid). */
  #box(
    tex: Tex,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    x: number,
    y: number,
    w: number,
    h: number,
    tint: Rgba,
    a: number,
  ): void {
    if (this.#lost) return;
    if (tex !== this.#tex) {
      this.#flush();
      this.#tex = tex;
    } else if (this.#count === BATCH) this.#flush();
    const f = this.#count * 8;
    const s = this.#count * 16 + 8;
    const floats = this.#floats;
    const shorts = this.#shorts;
    floats[f] = x;
    floats[f + 1] = y;
    floats[f + 2] = w;
    floats[f + 3] = h;
    shorts[s] = sx;
    shorts[s + 1] = sy;
    shorts[s + 2] = sw;
    shorts[s + 3] = sh;
    const solid = tint[3] * a * 65535;
    shorts[s + 4] = tint[0] * solid + 0.5;
    shorts[s + 5] = tint[1] * solid + 0.5;
    shorts[s + 6] = tint[2] * solid + 0.5;
    shorts[s + 7] = solid + 0.5;
    this.#count++;
  }

  /** Where a picture lies on the atlas: copied onto it the first time it is drawn, the atlas started again (larger, if it can be) when it is full. */
  #placed(c: HTMLCanvasElement): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
    const had = this.#slots.get(c);
    if (had) return had;
    const w = c.width;
    const h = c.height;
    let place = this.#atlas.place(c, w, h);
    while (!place) {
      // What was gathered was placed on the atlas as it is: it is drawn before the atlas is emptied.
      this.#flush();
      this.#atlas.restart();
      this.#slots.clear();
      this.#white();
      place = this.#atlas.place(c, w, h);
    }
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#made.atlas.t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, place.x, place.y, gl.RGBA, gl.UNSIGNED_BYTE, c);
    this.sent.uploaded += w * h;
    const slot = { x: place.x, y: place.y, w, h };
    this.#slots.set(c, slot);
    return slot;
  }

  /** The atlas's texture at the atlas's size now, with its white pixel in the corner, which the atlas keeps clear of pictures. */
  #white(): void {
    const gl = this.#gl;
    const a = this.#made.atlas;
    if (a.w !== this.#atlas.size) {
      gl.deleteTexture(a.t);
      a.w = a.h = this.#atlas.size;
      a.t = texture(gl, a.w, a.h);
    }
    gl.bindTexture(gl.TEXTURE_2D, a.t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.#atlas.place(WHITE, 1, 1);
  }

  /** The part (`sx`, `sy`, `sw`, `sh`) of a picture on the atlas, filling (`x`, `y`, `w`, `h`). */
  #picture(
    c: HTMLCanvasElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    x: number,
    y: number,
    w: number,
    h: number,
    a: number,
  ): void {
    if (this.#lost) return;
    const at = this.#placed(c);
    this.#box(this.#made.atlas, at.x + sx, at.y + sy, sw, sh, x, y, w, h, WHOLE, a);
  }

  /** A picture, its corner at (`x`, `y`), `a` solid. */
  pic(c: HTMLCanvasElement, x: number, y: number, a = 1): void {
    if (this.#lost) return;
    const at = this.#placed(c);
    this.#box(this.#made.atlas, at.x, at.y, at.w, at.h, x, y, at.w, at.h, WHOLE, a);
  }

  /** The part (`sx`, `sy`, `w`, `h`) of a picture, that part's corner at (`x`, `y`). */
  part(c: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    this.#picture(c, sx, sy, w, h, x, y, w, h, a);
  }

  /** A picture made to fill (`x`, `y`, `w`, `h`), each pixel of the box taking the pixel of the picture under its middle. */
  stretch(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, a = 1): void {
    if (this.#lost) return;
    const at = this.#placed(c);
    this.#box(this.#made.atlas, at.x, at.y, at.w, at.h, x, y, w, h, WHOLE, a);
  }

  /** A box of one colour, `a` of the colour's own solidness. */
  rect(x: number, y: number, w: number, h: number, colour: string, a = 1): void {
    this.#box(this.#made.atlas, 0, 0, 1, 1, x, y, w, h, rgba(colour), a);
  }

  // ---------- sheets and layers ----------

  /** A large picture of the owner's own, `w` by `h`, clear. */
  sheet(w: number, h: number): Sheet {
    const gl = this.#gl;
    const tex: Tex = { t: texture(gl, w, h), w, h };
    const sheet: Sheet = {
      w,
      h,
      put: (c, x, y) => {
        // What was gathered from the sheet as it was is drawn before it changes.
        if (this.#tex === tex) this.#flush();
        gl.bindTexture(gl.TEXTURE_2D, tex.t);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, c);
        this.sent.uploaded += "displayWidth" in c ? c.displayWidth * c.displayHeight : c.width * c.height;
      },
    };
    this.#sheets.set(sheet, tex);
    return sheet;
  }

  /** Lets go of a sheet: its memory on the card is given back. */
  drop(sheet: Sheet): void {
    const tex = this.#sheets.get(sheet);
    if (!tex) return;
    if (this.#tex === tex) this.#flush();
    this.#gl.deleteTexture(tex.t);
    this.#sheets.delete(sheet);
  }

  /** The part (`sx`, `sy`, `w`, `h`) of a sheet or of a layer's picture, that part's corner at (`x`, `y`). */
  from(src: Sheet | Layer, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    const tex = "put" in src ? this.#sheets.get(src) : this.#layers.get(src);
    if (tex) this.#box(tex, sx, sy, w, h, x, y, w, h, WHOLE, a);
  }

  /** The part (`sx`, `sy`, `w`, `h`) of a sheet laid at another size (`dw`, `dh`), its corner at (`x`, `y`): the nearest of its pixels to each. */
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
    const tex = this.#sheets.get(src);
    if (tex) this.#box(tex, sx, sy, w, h, x, y, dw, dh, WHOLE, 1);
  }

  /** A layer's texture and what draws onto it, at a size. */
  #size(l: Target, w: number, h: number): void {
    const gl = this.#gl;
    gl.deleteTexture(l.t);
    gl.deleteFramebuffer(l.f);
    l.w = w;
    l.h = h;
    l.t = texture(gl, w, h);
    l.f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, l.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#onto ? this.#onto.f : null);
  }

  /** A picture to draw on and then lay on another (`from`). */
  layer(): Layer {
    const gl = this.#gl;
    const l: Target = { t: null, f: null, w: 0, h: 0 };
    const layer: Layer = {
      begin: (w, h, clear = CLEAR) => {
        if (this.#lost) return;
        if (this.#tex === l) this.#flush();
        if (l.w !== w || l.h !== h || l.t === null) this.#size(l, w, h);
        this.#aim(l);
        gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
        gl.clear(gl.COLOR_BUFFER_BIT);
      },
      end: () => {
        if (!this.#lost) this.#aim(null);
      },
      release: () => {
        if (l.w === 0) return;
        if (this.#tex === l) this.#flush();
        gl.deleteTexture(l.t);
        gl.deleteFramebuffer(l.f);
        Object.assign(l, { t: null, f: null, w: 0, h: 0 });
      },
    };
    this.#layers.set(layer, l);
    return layer;
  }

  /** The bytes the card holds for the painter: the atlas, the sheets, the layers and the boxes' buffer. */
  get memory(): { atlas: number; sheets: number; layers: number; boxes: number } {
    return {
      atlas: bytesOf([this.#made.atlas]),
      sheets: bytesOf(this.#sheets.values()),
      layers: bytesOf(this.#layers.values()),
      boxes: BATCH * BYTES,
    };
  }
}
