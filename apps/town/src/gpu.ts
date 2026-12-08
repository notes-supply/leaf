import { createMirrorCache } from "@sequoia-leaf/kit/mirrors.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

const mirrors = createMirrorCache();

export const setGpuLost = (lost: boolean): void => mirrors.setLost(lost);

export const gpuCanvas = (src: HTMLCanvasElement): HTMLCanvasElement => mirrors.get(src);

export const refreshGpu = (src: HTMLCanvasElement): void => mirrors.evict(src);

export const dropGpuCache = (): void => mirrors.clear();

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

export const yieldTask = (life: Scope): Promise<void> =>
  new Promise((resolve) => {
    life.after(0, resolve);
  });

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

export function putRgb(d: Uint8ClampedArray, off: number, pal: Uint8Array, idx: number): void {
  const p = idx * 3;
  d[off] = pal[p] ?? 0;
  d[off + 1] = pal[p + 1] ?? 0;
  d[off + 2] = pal[p + 2] ?? 0;
  d[off + 3] = 255;
}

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

export function memoMap<K, V>(make: (key: K) => V): (key: K) => V {
  const cache = new Map<K, V>();
  return (key) => {
    let val = cache.get(key);
    if (val === undefined) cache.set(key, (val = make(key)));
    return val;
  };
}

export function memoKey<A, B, V>(keyOf: (a: A, b: B) => string, make: (a: A, b: B) => V): (a: A, b: B) => V {
  const cache = new Map<string, V>();
  return (a, b) => {
    const k = keyOf(a, b);
    let val = cache.get(k);
    if (val === undefined) cache.set(k, (val = make(a, b)));
    return val;
  };
}

export function memo2<A, B, R>(compute: (a: A, b: B) => R): (a: A, b: B) => R {
  let slot: { a: A; b: B; val: R } | null = null;
  return (a, b) => {
    if (slot && slot.a === a && slot.b === b) return slot.val;
    const val = compute(a, b);
    slot = { a, b, val };
    return val;
  };
}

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
