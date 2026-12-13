export interface SentBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  readonly tint: readonly [number, number, number, number];
}

export interface SentBatch {
  readonly from: number;
  readonly onto: number | null;
  readonly blend: string;
  readonly disc: readonly number[];
  readonly boxes: readonly SentBox[];
}

export interface Copied {
  readonly onto: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly pic: unknown;
}

interface Texture {
  readonly id: number;
  w: number;
  h: number;
}

const BYTES = 32;

export class FakeCard {
  has = true;
  refuses: "compile" | "link" | null = null;
  most = 4096;
  readonly batches: SentBatch[] = [];
  readonly triangles: { indices: Uint16Array; vertices: SentBox[] }[] = [];
  readonly copied: Copied[] = [];
  readonly drawn2d: { readonly on: unknown; readonly call: string; readonly args: readonly unknown[] }[] = [];
  readonly textures = new Map<number, Texture>();
  programs = 0;
  canvases = 0;
  readonly fences = new Set<number>();
  #fenced = 0;
  #passed = 0;
  #lost = false;
  #made = 0;
  #bound: Texture | null = null;
  #onto: { id: number; tex: Texture | null } | null = null;
  #blend = "";
  #disc: number[] = [];
  readonly #canvases = new Set<EventTarget>();
  readonly #asked = new Set<EventTarget>();

  catchUp(): void {
    this.#passed = this.#fenced;
  }

  clear(): void {
    this.batches.length = 0;
    this.triangles.length = 0;
    this.copied.length = 0;
    this.drawn2d.length = 0;
  }

  lose(): void {
    this.#lost = true;
    this.textures.clear();
    this.#asked.clear();
    for (const c of this.#canvases) {
      const lost = new Event("webglcontextlost", { cancelable: true });
      c.dispatchEvent(lost);
      if (lost.defaultPrevented) this.#asked.add(c);
    }
  }

  restore(): void {
    this.#lost = false;
    for (const c of this.#asked) c.dispatchEvent(new Event("webglcontextrestored"));
  }

  boxesFrom(texture: number): SentBox[] {
    return this.batches.filter((b) => b.from === texture && b.onto === null).flatMap((b) => b.boxes);
  }

  context(canvas: EventTarget): unknown {
    if (!this.has) return null;
    this.#canvases.add(canvas);
    const texture = (): Texture | null => {
      if (this.#lost) return null;
      const t = { id: ++this.#made, w: 0, h: 0 };
      this.textures.set(t.id, t);
      return t;
    };
    const known: Record<string, unknown> = {
      isContextLost: () => this.#lost,
      getParameter: (name: string) => (name === "MAX_TEXTURE_SIZE" ? this.most : 0),
      getShaderParameter: () => this.refuses !== "compile",
      getProgramParameter: () => this.refuses !== "link",
      createShader: () => ({}),
      createProgram: () => ({}),
      createBuffer: () => ({}),
      createVertexArray: () => ({}),
      getUniformLocation: (_program: unknown, name: string) => name,
      linkProgram: () => void this.programs++,
      createTexture: texture,
      deleteTexture: (t: Texture | null) => void (t && this.textures.delete(t.id)),
      bindTexture: (_target: unknown, t: Texture | null) => void (this.#bound = t),
      texStorage2D: (_t: unknown, _levels: unknown, _format: unknown, w: number, h: number) => {
        if (this.#bound) Object.assign(this.#bound, { w, h });
      },
      texSubImage2D: (_t: unknown, _l: unknown, x: number, y: number, ...rest: unknown[]) => {
        const pic = rest.at(-1);
        const sized = typeof pic === "object" && pic !== null && "width" in pic && "height" in pic;
        const [w, h] = sized ? [Number(pic.width), Number(pic.height)] : [Number(rest[0]), Number(rest[1])];
        if (this.#bound && !this.#lost) this.copied.push({ onto: this.#bound.id, x, y, w, h, pic });
      },
      createFramebuffer: () => (this.#lost ? null : { id: ++this.#made, tex: null }),
      bindFramebuffer: (_target: unknown, f: { id: number; tex: Texture | null } | null) => void (this.#onto = f),
      framebufferTexture2D: (_a: unknown, _b: unknown, _c: unknown, t: Texture | null) => {
        if (this.#onto) this.#onto.tex = t;
      },
      blendFunc: (src: string, dst: string) => void (this.#blend = `${src} ${dst}`),
      uniform3f: (name: string, x: number, y: number, r: number) => {
        if (name === "uDisc") this.#disc = [x, y, r];
      },
      bufferData: (
        _target: unknown,
        data: Float32Array | Uint16Array,
        _usage: unknown,
        _from: number,
        floats: number,
      ) => {
        if (data instanceof Uint16Array) this.#indices = data.slice();
        else this.#sent = new Uint8Array(data.buffer, data.byteOffset, floats * 4).slice().buffer;
      },
      drawElements: (_mode: unknown, n: number) => {
        if (!this.#lost)
          this.triangles.push({
            indices: this.#indices.slice(0, n),
            vertices: read(this.#sent, this.#sent.byteLength / BYTES),
          });
      },
      fenceSync: () => {
        if (this.#lost) return null;
        this.fences.add(++this.#fenced);
        return { n: this.#fenced };
      },
      getSyncParameter: (f: { n: number }, name: string) =>
        name === "SYNC_STATUS" && f.n <= this.#passed ? "SIGNALED" : "UNSIGNALED",
      deleteSync: (f: { n: number } | null) => void (f && this.fences.delete(f.n)),
      drawArraysInstanced: (_mode: unknown, _first: number, _corners: number, boxes: number) => {
        if (this.#lost) return;
        this.batches.push({
          from: this.#bound?.id ?? 0,
          onto: this.#onto?.tex?.id ?? null,
          blend: this.#blend,
          disc: this.#disc,
          boxes: read(this.#sent, boxes),
        });
      },
    };
    return new Proxy(known, {
      get: (had, name) =>
        typeof name !== "string" || name in had
          ? had[String(name)]
          : /^[A-Z0-9_]+$/.test(name)
            ? name
            : () => undefined,
    });
  }
  #sent: ArrayBuffer = new ArrayBuffer(0);
  #indices = new Uint16Array(0);
}

function read(bytes: ArrayBuffer, boxes: number): SentBox[] {
  const floats = new Float32Array(bytes);
  const shorts = new Uint16Array(bytes);
  return Array.from({ length: boxes }, (_, n) => {
    const f = (n * BYTES) / 4;
    const s = (n * BYTES) / 2 + 8;
    const part = (k: number): number => (shorts[s + k] ?? 0) / 65535;
    return {
      x: floats[f] ?? 0,
      y: floats[f + 1] ?? 0,
      w: floats[f + 2] ?? 0,
      h: floats[f + 3] ?? 0,
      sx: shorts[s] ?? 0,
      sy: shorts[s + 1] ?? 0,
      sw: shorts[s + 2] ?? 0,
      sh: shorts[s + 3] ?? 0,
      tint: [part(4), part(5), part(6), part(7)],
    };
  });
}

const clear = (
  width: number,
  height: number,
): ImageDataSettings & { width: number; height: number; data: Uint8ClampedArray } => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
});

export function standInCanvases(card: FakeCard): () => void {
  class Canvas extends EventTarget {
    width = 300;
    height = 150;
    readonly ownerDocument = { importNode: (): Canvas => new Canvas() };
    replaceWith(): void {}
    getContext(kind: string): unknown {
      if (kind === "webgl2") return card.context(this);
      const answers: Record<string, unknown> = {
        canvas: this,
        getImageData: (_x: number, _y: number, w: number, h: number) => clear(w, h),
        createImageData: clear,
        drawImage: (...args: unknown[]) => void card.drawn2d.push({ on: this, call: "drawImage", args }),
        putImageData: (...args: unknown[]) => void card.drawn2d.push({ on: this, call: "putImageData", args }),
        measureText: () => ({ width: 0 }),
        createLinearGradient: () => ({ addColorStop: () => undefined }),
        createRadialGradient: () => ({ addColorStop: () => undefined }),
      };
      return new Proxy(answers, {
        get: (known, name) => (typeof name === "string" && name in known ? known[name] : () => undefined),
        set: () => true,
      });
    }
  }
  const createElement = (): Canvas => {
    card.canvases++;
    return new Canvas();
  };
  Object.defineProperty(globalThis, "document", { value: { createElement }, configurable: true });
  return () => void Reflect.deleteProperty(globalThis, "document");
}
