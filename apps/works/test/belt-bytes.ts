/**
 * The bytes `beltTile` paints, without a browser: a stand-in canvas keeps the picture `paint` puts on
 * it, and `beltBytes` hashes every tile of some grades (each arm shape, way, a few march steps, plain
 * and painted), so a test can pin them to what an earlier commit drew.
 */
import type { Dir } from "@sequoia-leaf/factory";

/** What `belts.ts` gives that a hash of its tiles reads. */
export interface Belts {
  beltTile(a: number, main: Dir, step: number, tier: number, tint?: number): HTMLCanvasElement;
  woodOf(grade: number): number;
}

/** A canvas that keeps the last picture put on it. */
class Kept {
  width = 0;
  height = 0;
  bytes: Uint8ClampedArray = new Uint8ClampedArray(0);
  getContext(): unknown {
    const answers: Record<string, unknown> = {
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img: { data: Uint8ClampedArray }) => void (this.bytes = img.data),
    };
    return new Proxy(answers, {
      get: (known, name) => (typeof name === "string" && name in known ? known[name] : () => undefined),
      set: () => true,
    });
  }
}

/** Runs `f` with canvases that keep their pictures, then takes them away. */
export function withKeptCanvases<T>(f: () => T): T {
  Object.defineProperty(globalThis, "document", {
    value: { createElement: () => new Kept() },
    configurable: true,
  });
  try {
    return f();
  } finally {
    Reflect.deleteProperty(globalThis, "document");
  }
}

const DIRS: readonly Dir[] = [0, 1, 2, 3];
const STEPS_SEEN = [0, 1, 2, 3, 5, 8, 13] as const;
const TINTS = [0, 1, 4] as const;

/** A hash of every tile a line of a grade (or a drawing `tier`) paints, with no grade's studs. */
export function beltBytes(b: Belts, look: { grade: number } | { tier: number }): string {
  const h = new Bun.CryptoHasher("sha256");
  const tier = "grade" in look ? b.woodOf(look.grade) : look.tier;
  for (let a = 0; a < 256; a++)
    for (const main of DIRS)
      for (const step of STEPS_SEEN)
        for (const tint of TINTS) {
          const c: unknown = b.beltTile(a, main, step, tier, tint);
          if (!(c instanceof Kept)) throw new Error("paint with withKeptCanvases");
          h.update(c.bytes);
        }
  return h.digest("hex");
}
