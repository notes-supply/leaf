/**
 * GPU-backed canvas mirrors, clipped blits, and fast pixel painters for the town and camps.
 *
 * Static painted art (`makeCanvas(..., false)`) keeps its canonical pixels in CPU memory so mobile
 * GPU context loss never erases them. Blitting a `willReadFrequently` canvas directly onto a GPU
 * frame buffer uploads its pixels on every frame; mirroring it lazily into a GPU-placed canvas
 * (`makeCanvas(..., true)`) lets every frame blit GPU-to-GPU while still rebuilding cleanly from
 * the CPU backing store if the context is lost.
 */

import { mirrorsOn } from "@sequoia-leaf/kit/mirrors.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

const state: { mirrors: WeakMap<HTMLCanvasElement, { c: HTMLCanvasElement; g: Ctx }>; lost: boolean } = {
  mirrors: new WeakMap(),
  lost: false,
};

/** Marks whether the GPU 2D context is currently lost; while lost, callers draw directly from plain CPU canvases. */
export function setGpuLost(lost: boolean): void {
  state.lost = lost;
  if (lost) state.mirrors = new WeakMap();
}

/** Returns a GPU-placed copy of a static painted canvas when mirrors are enabled, else plain `src` directly. */
export function gpuCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  if (!mirrorsOn() || state.lost) return src;
  const had = state.mirrors.get(src);
  if (had && had.c.width === src.width && had.c.height === src.height && !had.g.isContextLost?.()) return had.c;
  try {
    const { c, g } = makeCanvas(src.width, src.height, true);
    if (g.isContextLost?.()) return src;
    g.drawImage(src, 0, 0);
    if (g.isContextLost?.()) return src;
    state.mirrors.set(src, { c, g });
    return c;
  } catch {
    return src;
  }
}

/** Drops one canvas's GPU mirror (when its CPU pixels were redrawn in place). */
export function refreshGpu(src: HTMLCanvasElement): void {
  state.mirrors.delete(src);
}

/** Drops every GPU mirror so the next frame rebuilds them from the CPU canvases (after context loss). */
export function dropGpuCache(): void {
  state.mirrors = new WeakMap();
}

/** Draws only the part of a large canvas that falls inside `[0..vw, 0..vh]`. */
export function drawClipped(g: Ctx, src: HTMLCanvasElement, dx: number, dy: number, vw: number, vh: number): void {
  const sw = src.width;
  const sh = src.height;
  const x0 = dx < 0 ? -dx : 0;
  const y0 = dy < 0 ? -dy : 0;
  const x1 = dx + sw > vw ? vw - dx : sw;
  const y1 = dy + sh > vh ? vh - dy : sh;
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw <= 0 || ch <= 0) return;
  g.drawImage(gpuCanvas(src), x0, y0, cw, ch, dx + x0, dy + y0, cw, ch);
}

/** Yields to a fresh browser task through a scope so first-load work never blocks one frame. */
export const yieldTask = (life: Scope): Promise<void> =>
  new Promise((resolve) => {
    life.after(0, resolve);
  });

/** Pre-parsed RGB triplets for a palette list, indexed by palette position. */
export function rgbList(cols: readonly string[]): Uint8Array {
  const out = new Uint8Array(cols.length * 3);
  for (let i = 0; i < cols.length; i++) {
    const [r, g, b] = rgb(cols[i] ?? "#000000");
    out[i * 3] = r;
    out[i * 3 + 1] = g;
    out[i * 3 + 2] = b;
  }
  return out;
}

/** Writes RGB from a packed `rgbList` entry into `ImageData.data` at byte offset `off`. */
export function putRgb(d: Uint8ClampedArray, off: number, pal: Uint8Array, idx: number): void {
  const p = idx * 3;
  d[off] = pal[p] ?? 0;
  d[off + 1] = pal[p + 1] ?? 0;
  d[off + 2] = pal[p + 2] ?? 0;
  d[off + 3] = 255;
}

/** Lazily constructs keys on first property read and caches them on a backing object. */
export function lazyRecord<T>(resolve: (key: string) => T | undefined): Record<string, T> {
  const target: Record<string, T> = {};
  return new Proxy(target, {
    get(obj, prop) {
      if (typeof prop !== "string") return Reflect.get(obj, prop);
      if (!(prop in obj)) {
        const val = resolve(prop);
        if (val !== undefined) obj[prop] = val;
      }
      return obj[prop];
    },
  });
}

/** Memoizes single-key lookups in a `Map`. */
export function memoMap<K, V>(make: (key: K) => V): (key: K) => V {
  const cache = new Map<K, V>();
  return (key) => {
    let val = cache.get(key);
    if (val === undefined) cache.set(key, (val = make(key)));
    return val;
  };
}

/** Memoizes two-argument lookups by a string key. */
export function memoKey<A, B, V>(keyOf: (a: A, b: B) => string, make: (a: A, b: B) => V): (a: A, b: B) => V {
  const cache = new Map<string, V>();
  return (a, b) => {
    const k = keyOf(a, b);
    let val = cache.get(k);
    if (val === undefined) cache.set(k, (val = make(a, b)));
    return val;
  };
}

/** Caches one computed value by two reference/number keys. */
export function memo2<A, B, R>(compute: (a: A, b: B) => R): (a: A, b: B) => R {
  let slot: { a: A; b: B; val: R } | null = null;
  return (a, b) => {
    if (slot && slot.a === a && slot.b === b) return slot.val;
    const val = compute(a, b);
    slot = { a, b, val };
    return val;
  };
}

/** Caches a snapshot for `ttlMs` while `(a, b, c)` remain equal. */
export function memoTtl3<A, B, C, R>(
  ttlMs: number,
  compute: (a: A, b: B, c: C) => R,
): (now: number, a: A, b: B, c: C) => R {
  let snap: { at: number; a: A; b: B; c: C; val: R } | null = null;
  return (now, a, b, c) => {
    if (snap && snap.a === a && snap.b === b && snap.c === c && now >= snap.at && now - snap.at < ttlMs)
      return snap.val;
    const val = compute(a, b, c);
    snap = { at: now, a, b, c, val };
    return val;
  };
}
