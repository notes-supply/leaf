/**
 * Storage requested by the Works passes, outside the kit painter. One slot per
 * backing store, overwritten on resize. No driver queries, object handles or
 * history of uploads. Framebuffers reuse these textures. A unit quad is
 * 32 bytes (four pairs of float32 coordinates).
 */
class Storage {
  readonly textures = {
    map: 0,
    haze: 0,
    wide: 0,
    tiles: 0,
    index: 0,
    scratch: 0,
    land: 0,
    lane: 0,
    woods: 0,
    stands: 0,
    carts: 0,
    trap: 0,
    figures: 0,
  };
  readonly buffers = {
    quads: 0,
    list: 0,
    roads: 0,
    stands: 0,
    floor: 0,
    carts: 0,
    trap: 0,
    riders: 0,
    marks: 0,
  };
  readonly marks: number[] = [];
  readonly hedges: number[] = [];
  readonly bushes: number[] = [];
  depth = 0;
}

const stores = new WeakMap<object, Storage>();

export function storage(gl: { readonly canvas: object }): Storage {
  let s = stores.get(gl.canvas);
  if (!s) stores.set(gl.canvas, (s = new Storage()));
  return s;
}

export function forgetStorage(canvas: object): void {
  stores.delete(canvas);
}

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

export function cardBytes(canvas: object) {
  const s = stores.get(canvas);
  return {
    tileBytes: s?.textures.tiles ?? 0,
    glTextureBytes: s ? sum(Object.values(s.textures)) : 0,
    glBufferBytes: s ? sum(Object.values(s.buffers)) + sum(s.marks) + sum(s.hedges) + sum(s.bushes) : 0,
    glDepthBytes: s?.depth ?? 0,
  };
}

/** RGBA8 down to the last 1 × 1 level. */
export function mipBytes(w: number, h: number): number {
  let bytes = 0;
  for (;;) {
    bytes += w * h * 4;
    if (w <= 1 && h <= 1) return bytes;
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
  }
}
