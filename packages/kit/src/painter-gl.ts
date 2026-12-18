import { Atlas } from "./atlas.ts";
import type { Blend, CustomFrame, Layer, Rgba, Sheet } from "./paint-types.ts";
import {
  artFragment,
  artVertex,
  pictureFragment,
  pictureVertex,
  reducedFragment,
  sheetFragment,
  washFragment,
} from "./picture-shader.ts";
import type { Scope } from "./scope.ts";

const BATCH = 8192;
const BYTES = 32;
const FENCES = 3;
const QUIET = 4;
const ATLAS = { first: 1024, most: 4096 } as const;

const COLOURS = new Map<string, Rgba>();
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

interface Tex {
  t: WebGLTexture | null;
  w: number;
  h: number;
}

interface Program {
  readonly program: WebGLProgram;
  readonly view: WebGLUniformLocation | null;
  readonly origin: WebGLUniformLocation | null;
  readonly enlarged: WebGLUniformLocation | null;
  readonly disc: WebGLUniformLocation | null;
}

interface Made extends Program {
  readonly vao: WebGLVertexArrayObject;
  readonly buffer: WebGLBuffer;
  readonly atlas: Tex;
  readonly indexed: boolean;
}

function shader(gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader | null {
  const s = gl.createShader(kind);
  if (!s) return null;
  gl.shaderSource(s, source);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}

function texture(gl: WebGL2RenderingContext, w: number, h: number, min: number = gl.NEAREST): WebGLTexture | null {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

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

/** The two triangles of each strip, in the same order, all the strips in one draw. */
function indexBoxes(gl: WebGL2RenderingContext): boolean {
  const buffer = gl.createBuffer();
  if (!buffer) return false;
  const indices = new Uint16Array((BATCH / 4) * 6);
  for (let v = 0, i = 0; v < BATCH; v += 4) {
    indices[i++] = v;
    indices[i++] = v + 1;
    indices[i++] = v + 2;
    indices[i++] = v + 2;
    indices[i++] = v + 1;
    indices[i++] = v + 3;
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return true;
}

function make(gl: WebGL2RenderingContext, atlasSize: number, index: boolean): Made | null {
  const art = link(gl, artVertex, artFragment);
  const buffer = gl.createBuffer();
  if (!art || !buffer) return null;
  gl.useProgram(art.program);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const indexed = index && indexBoxes(gl);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, BYTES, 0);
  gl.vertexAttribPointer(1, 4, gl.UNSIGNED_SHORT, false, BYTES, 16);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_SHORT, true, BYTES, 24);
  for (let k = 0; k < 3; k++) {
    gl.enableVertexAttribArray(k);
    if (!indexed) gl.vertexAttribDivisor(k, 1);
  }
  gl.enable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const atlas = { t: texture(gl, atlasSize, atlasSize), w: atlasSize, h: atlasSize };
  return { ...art, vao, buffer, atlas, indexed };
}

const bytesOf = (all: Iterable<Tex>): number => [...all].reduce((n, t) => n + t.w * t.h * 4, 0);

const WHOLE: Rgba = [1, 1, 1, 1];
const CLEAR: Rgba = [0, 0, 0, 0];
const WHITE = {};

interface Target extends Tex {
  f: WebGLFramebuffer | null;
  /** The layer's pixels to one drawn into it (`Layer.begin`). */
  k: number;
}

export class GlPainter {
  readonly #c: HTMLCanvasElement;
  readonly #gl: WebGL2RenderingContext;
  scale = 1;
  originX = 0;
  originY = 0;
  #made: Made;
  #streamBytes = 0;
  #using: Program;
  #fine: Program | null | undefined;
  #plain = false;
  #sheet: Program | null | undefined;
  #wash: Program | null | undefined;
  #reduced: Program | null | undefined;
  plainFallback: ((program: "sheet" | "wash") => void) | undefined;
  readonly #atlas: Atlas<object>;
  #slots = new WeakMap<
    HTMLCanvasElement,
    { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  >();
  readonly #sheets = new Map<Sheet, Tex>();
  readonly #layers = new Map<Layer, Target>();
  readonly #restored: (() => void)[] = [];
  readonly #broken: (() => void)[] = [];
  #lost = false;

  readonly #bytes = new ArrayBuffer(BATCH * BYTES);
  readonly #floats = new Float32Array(this.#bytes);
  readonly #shorts = new Uint16Array(this.#bytes);
  #count = 0;
  #tex: Tex;
  #blend: Blend = "over";
  #disc: readonly [number, number, number] = [0, 0, -1];
  #onto: Target | null = null;
  readonly sent = { batches: 0, boxes: 0, uploaded: 0 };
  readonly #fences: WebGLSync[] = [];
  #fenced = false;
  #counted = false;
  #behind: boolean | null = null;
  #quiet = 0;

  static open(c: HTMLCanvasElement, sc: Scope, gl: WebGL2RenderingContext, index = false): GlPainter | null {
    const most = Math.min(ATLAS.most, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || ATLAS.first);
    const atlas = new Atlas<object>(ATLAS.first, most);
    const made = make(gl, atlas.size, index);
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
      e.preventDefault();
      this.#lost = true;
      this.#count = 0;
      this.#fences.length = 0;
      this.#counted = false;
      this.#behind = null;
      this.#quiet = 0;
    });
    sc.on(c, "webglcontextrestored", () => this.#remake());
  }

  #remake(): void {
    const gl = this.#gl;
    this.#atlas.empty();
    this.#slots = new WeakMap();
    this.#streamBytes = 0;
    const made = make(gl, this.#atlas.size, this.#made.indexed);
    if (!made) {
      if (!gl.isContextLost()) for (const told of this.#broken) told();
      return;
    }
    this.#lost = false;
    this.#fine = undefined;
    this.#sheet = this.#wash = this.#reduced = undefined;
    this.#using = this.#made = made;
    this.#tex = this.#made.atlas;
    this.#white();
    this.#onto = null;
    this.#count = 0;
    for (const s of this.#sheets.values()) s.t = texture(gl, s.w, s.h);
    for (const l of this.#layers.values()) if (l.w > 0) this.#size(l, l.w, l.h);
    for (const told of this.#restored) told();
  }

  get lost(): boolean {
    return this.#lost;
  }

  canEnlarge(): boolean {
    if (this.#fine === undefined) this.#fine = link(this.#gl, pictureVertex, pictureFragment);
    return this.#fine !== null;
  }

  get most(): number {
    return Number(this.#gl.getParameter(this.#gl.MAX_TEXTURE_SIZE)) || ATLAS.first;
  }

  get atlas(): { size: number; pictures: number; turns: number } {
    return { size: this.#atlas.size, pictures: this.#atlas.count, turns: this.#atlas.turn };
  }

  restored(told: () => void): void {
    this.#restored.push(told);
  }

  broken(told: () => void): void {
    this.#broken.push(told);
  }

  begin(clear: string | null, plain = false): boolean {
    if (this.#lost) return false;
    this.#plain = plain && this.scale === 1;
    // A link check can wait for everything sent to the card before it. On the first
    // map frame, check both programs before sending the whole country to the card.
    if (this.#plain) {
      if (this.#sheet === undefined) this.#sheet = this.#plainProgram("sheet");
      if (this.#wash === undefined) this.#wash = this.#plainProgram("wash");
    }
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

  end(): void {
    this.#flush();
  }

  get behind(): boolean | null {
    this.#fenced = true;
    return this.#behind;
  }

  #fence(): void {
    const gl = this.#gl;
    const fences = this.#fences;
    while (fences.length > 0) {
      const f = fences[0];
      if (f === undefined || gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED) break;
      gl.deleteSync(f);
      fences.shift();
    }
    this.#quiet = this.sent.uploaded > 0 ? 0 : this.#quiet + 1;
    this.#behind = this.#counted && this.#quiet >= QUIET ? fences.length > 0 : null;
    this.#counted = true;
    while (fences.length >= FENCES) gl.deleteSync(fences.shift() ?? null);
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (f) fences.push(f);
  }

  settle(): void {
    this.#flush();
    this.#gl.readPixels(0, 0, 1, 1, this.#gl.RGBA, this.#gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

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
    if (program === this.#fine) {
      gl.uniform2f(program.origin, onto ? 0 : this.originX, onto ? 0 : this.originY);
      gl.uniform1i(program.enlarged, Number(!onto));
    }
    // Drawn smaller into a layer, its pixels' middles on the middles of what is drawn: a quarter of a pixel back at a half.
    const off = onto && onto.k < 1 ? 0.5 * (1 - onto.k) : 0;
    if (onto) gl.uniform4f(program.view, (2 * onto.k) / w, (2 * onto.k) / h, -1 - (2 * off) / w, -1 - (2 * off) / h);
    else gl.uniform4f(program.view, (2 * this.scale) / w, (-2 * this.scale) / h, -1, 1);
  }

  #flush(): void {
    const n = this.#count;
    if (n === 0) return;
    this.#count = 0;
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#tex.t);
    this.#streamBytes = n * BYTES;
    gl.bufferData(gl.ARRAY_BUFFER, this.#floats, gl.STREAM_DRAW, 0, this.#streamBytes / 4);
    if (this.#made.indexed) gl.drawElements(gl.TRIANGLES, (n / 4) * 6, gl.UNSIGNED_SHORT, 0);
    else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    this.sent.batches++;
    this.sent.boxes += this.#made.indexed ? n / 4 : n;
  }

  /** Draws with a program of the caller's own, in order with what is drawn round it; the painter's own state is put back after. */
  custom(draw: (gl: WebGL2RenderingContext, frame: CustomFrame) => void): void {
    if (this.#lost) return;
    const gl = this.#gl;
    this.#flush();
    const onto = this.#onto;
    const fine = this.#using === this.#fine && onto === null;
    draw(gl, {
      w: onto ? onto.w : this.#c.width,
      h: onto ? onto.h : this.#c.height,
      scale: onto ? onto.k : this.scale,
      originX: fine ? this.originX : 0,
      originY: fine ? this.originY : 0,
      up: onto !== null,
      disc: this.#disc,
    });
    gl.bindVertexArray(this.#made.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#made.buffer);
    gl.useProgram(this.#using.program);
    gl.activeTexture(gl.TEXTURE0);
    // What it drew may have blended its own way; the card is told this painter's again, never asked how it was.
    gl.enable(gl.BLEND);
    this.#blendOn();
  }

  blend(how: Blend): void {
    if (how === this.#blend) return;
    this.#flush();
    this.#blend = how;
    this.#blendOn();
  }

  #blendOn(): void {
    const gl = this.#gl;
    const how = this.#blend;
    if (how === "over") gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    else if (how === "add") gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
  }

  disc(x = 0, y = 0, r = -1): void {
    const d = this.#disc;
    if (d[0] === x && d[1] === y && d[2] === r) return;
    this.#flush();
    this.#disc = [x, y, r];
    this.#gl.uniform3f(this.#using.disc, x, y, r);
  }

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
    // SwiftShader pays per instance. Give each corner the same packed record instead,
    // using the same buffer and flushing it every BATCH / 4 boxes.
    if (this.#made.indexed) {
      floats.copyWithin(f + 8, f, f + 8);
      floats.copyWithin(f + 16, f, f + 16);
      this.#count += 4;
    } else this.#count++;
  }

  #placed(c: HTMLCanvasElement): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
    const had = this.#slots.get(c);
    if (had) return had;
    const w = c.width;
    const h = c.height;
    let place = this.#atlas.place(c, w, h);
    while (!place) {
      this.#flush();
      this.#atlas.restart();
      this.#slots = new WeakMap();
      this.#white();
      place = this.#atlas.place(c, w, h);
    }
    return this.#upload(c, place);
  }

  prepare(c: HTMLCanvasElement): void {
    if (this.#lost || this.#slots.has(c)) return;
    const at = this.#atlas.place(c, c.width, c.height);
    if (at) this.#upload(c, at);
  }

  #upload(c: HTMLCanvasElement, place: { readonly x: number; readonly y: number }) {
    const w = c.width,
      h = c.height;
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#made.atlas.t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, place.x, place.y, gl.RGBA, gl.UNSIGNED_BYTE, c);
    this.sent.uploaded += w * h;
    const slot = { x: place.x, y: place.y, w, h };
    this.#slots.set(c, slot);
    return slot;
  }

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

  pic(c: HTMLCanvasElement, x: number, y: number, a = 1): void {
    if (this.#lost) return;
    const at = this.#placed(c);
    this.#box(this.#made.atlas, at.x, at.y, at.w, at.h, x, y, at.w, at.h, WHOLE, a);
  }

  part(c: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    this.#picture(c, sx, sy, w, h, x, y, w, h, a);
  }

  stretch(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, a = 1): void {
    if (this.#lost) return;
    const at = this.#placed(c);
    this.#box(this.#made.atlas, at.x, at.y, at.w, at.h, x, y, w, h, WHOLE, a);
  }

  get #plainView(): boolean {
    return this.#plain && !this.#lost && !this.#onto && this.#disc[2] < 0;
  }

  #plainProgram(name: "sheet" | "wash"): Program | null {
    const program = link(this.#gl, artVertex, name === "sheet" ? sheetFragment : washFragment);
    if (!program) {
      this.plainFallback?.(name);
      this.plainFallback = undefined;
    }
    return program;
  }

  /** Draw the one box between its neighbours, with the usual vertices, colour rounding and blend. */
  #single(p: Program, tex: Tex, x: number, y: number, w: number, h: number, tint: Rgba, a: number): void {
    this.#flush();
    const gl = this.#gl;
    gl.useProgram(p.program);
    gl.uniform4f(p.view, 2 / this.#c.width, -2 / this.#c.height, -1, 1);
    this.#box(tex, 0, 0, p === this.#wash ? 1 : tex.w, p === this.#wash ? 1 : tex.h, x, y, w, h, tint, a);
    this.#flush();
    gl.useProgram(this.#using.program);
  }

  rect(x: number, y: number, w: number, h: number, colour: string, a = 1): void {
    if (this.#plainView && x === 0 && y === 0 && w === this.#c.width && h === this.#c.height) {
      if (a === 0) return;
      if (this.#wash) return this.#single(this.#wash, this.#made.atlas, x, y, w, h, rgba(colour), a);
    }
    this.#box(this.#made.atlas, 0, 0, 1, 1, x, y, w, h, rgba(colour), a);
  }

  sheet(w: number, h: number): Sheet {
    const gl = this.#gl;
    const tex: Tex = { t: texture(gl, w, h), w, h };
    const sheet: Sheet = {
      w,
      h,
      put: (c, x, y) => {
        if (this.#tex === tex) this.#flush();
        gl.bindTexture(gl.TEXTURE_2D, tex.t);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, c);
        this.sent.uploaded += "displayWidth" in c ? c.displayWidth * c.displayHeight : c.width * c.height;
      },
      patch: (c, x, y, width, height) => {
        if (this.#tex === tex) this.#flush();
        gl.bindTexture(gl.TEXTURE_2D, tex.t);
        // These pixels already have their final RGBA bytes. Read the rectangle in place with the image's stride.
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, c.width);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          x,
          y,
          width,
          height,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          c.data,
          (y * c.width + x) * 4,
        );
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        this.sent.uploaded += width * height;
      },
    };
    this.#sheets.set(sheet, tex);
    return sheet;
  }

  drop(sheet: Sheet): void {
    const tex = this.#sheets.get(sheet);
    if (!tex) return;
    if (this.#tex === tex) this.#flush();
    this.#gl.deleteTexture(tex.t);
    this.#sheets.delete(sheet);
  }

  from(src: Sheet | Layer, sx: number, sy: number, w: number, h: number, x: number, y: number, a = 1): void {
    const tex = "put" in src ? this.#sheets.get(src) : this.#layers.get(src);
    if (this.#plainView && tex && sx === 0 && sy === 0 && w === tex.w && h === tex.h && a === 1) {
      if (this.#sheet) return this.#single(this.#sheet, tex, x, y, w, h, WHOLE, 1);
    }
    if (tex) this.#box(tex, sx, sy, w, h, x, y, w, h, WHOLE, a);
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
    const tex = "put" in src ? this.#sheets.get(src) : this.#layers.get(src);
    if (tex) this.#box(tex, sx, sy, w, h, x, y, dw, dh, WHOLE, 1);
  }

  shrink(layer: Layer, x: number, y: number, w: number, h: number): void {
    const tex = this.#layers.get(layer);
    if (!tex || this.#lost) return;
    if (!this.#onto && this.scale === 1 && this.#disc[2] < 0 && w < tex.w && h < tex.h) {
      if (this.#reduced === undefined) this.#reduced = link(this.#gl, artVertex, reducedFragment);
      if (this.#reduced) return this.#single(this.#reduced, tex, x, y, w, h, WHOLE, 1);
    }
    this.#box(tex, 0, 0, tex.w, tex.h, x, y, w, h, WHOLE, 1);
  }

  #size(l: Target, w: number, h: number): void {
    const gl = this.#gl;
    gl.deleteTexture(l.t);
    gl.deleteFramebuffer(l.f);
    l.w = w;
    l.h = h;
    // Only the reduced layer program filters. All sprite and one-to-one reads use texelFetch.
    l.t = texture(gl, w, h, gl.LINEAR);
    l.f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, l.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#onto ? this.#onto.f : null);
  }

  layer(): Layer {
    const gl = this.#gl;
    const l: Target = { t: null, f: null, w: 0, h: 0, k: 1 };
    const layer: Layer = {
      begin: (w, h, clear = CLEAR, scale = 1) => {
        if (this.#lost) return;
        if (this.#tex === l) this.#flush();
        if (l.w !== w || l.h !== h || l.t === null) this.#size(l, w, h);
        l.k = scale;
        this.#aim(l);
        if (clear === null) return;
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

  texture(layer: Layer): WebGLTexture | null {
    return this.#layers.get(layer)?.t ?? null;
  }

  get bufferBytes(): number {
    return this.#streamBytes + (this.#made.indexed ? (BATCH / 4) * 6 * Uint16Array.BYTES_PER_ELEMENT : 0);
  }

  get memory(): { atlas: number; sheets: number; layers: number; boxes: number } {
    return {
      atlas: bytesOf([this.#made.atlas]),
      sheets: bytesOf(this.#sheets.values()),
      layers: bytesOf(this.#layers.values()),
      boxes: this.#bytes.byteLength + (this.#made.indexed ? (BATCH / 4) * 6 * Uint16Array.BYTES_PER_ELEMENT : 0),
    };
  }
}
