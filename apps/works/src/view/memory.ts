import type { PageMemory } from "@sequoia-leaf/core/page-errors.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { watchMemory } from "@sequoia-leaf/kit/report.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { canvases } from "@sequoia-leaf/kit/util.ts";

import { cardBytes } from "./storage.ts";

type Surface = Pick<HTMLCanvasElement, "width" | "height" | "isConnected">;

/** Include art and scratch canvases that never enter the document, without
 * keeping them alive. Count attached canvases in the document just once. */
export class CanvasCounts {
  readonly #seen = new Set<WeakRef<Surface>>();
  #overflow = typeof WeakRef === "undefined";

  made(canvas: Surface): void {
    if (this.#seen.size < 32768) this.#seen.add(new WeakRef(canvas));
    else this.#overflow = true;
  }

  read(attached: Iterable<Surface>) {
    let count = 0;
    let pixels = 0;
    let largest = 0;
    function include(c: Surface) {
      count++;
      pixels += c.width * c.height;
      largest = Math.max(largest, c.width * c.height);
    }
    for (const ref of this.#seen) {
      const c = ref.deref();
      if (!c) this.#seen.delete(ref);
      else if (!c.isConnected) include(c);
    }
    for (const c of attached) include(c);
    return {
      canvases: count,
      canvasPixels: pixels,
      largestCanvasPixels: largest,
      canvasOverflow: Number(this.#overflow),
    };
  }
}

/** Counts can overlap. In 2D the sheets are canvases, in WebGL they are textures. */
export function painterBytes(p: Painter) {
  const { sheets, atlas, layers } = p.memory;
  const card = cardBytes(p.canvas);
  return {
    sheets: p.sheetCount,
    sheetBytes: sheets,
    atlasBytes: atlas,
    layerBytes: layers,
    ...card,
    glTextureBytes: p.webgl ? card.glTextureBytes + atlas + sheets + layers : 0,
    glBufferBytes: p.webgl ? card.glBufferBytes + p.bufferBytes : 0,
  };
}

interface ReadablePerformance extends Performance {
  memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
  measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }>;
}

export function watchPictures(sc: Scope, read: () => PageMemory): void {
  const counts = new CanvasCounts();
  if (typeof WeakRef !== "undefined") {
    canvases.made = (c) => counts.made(c);
    sc.hold(() => {
      delete canvases.made;
    });
  }
  const perf: ReadablePerformance = performance;
  let latest: number | undefined;
  let pending = false;
  // Never wait on the browser while reporting an error. When only the async
  // API exists, sample ahead and keep just the latest total, never its breakdown.
  if (!perf.memory && globalThis.crossOriginIsolated && perf.measureUserAgentSpecificMemory) {
    sc.every(
      60_000,
      () => {
        if (pending || document.hidden || !perf.measureUserAgentSpecificMemory) return;
        pending = true;
        void (async () => {
          try {
            latest = (await perf.measureUserAgentSpecificMemory?.())?.bytes;
          } catch {
            latest = undefined;
          } finally {
            pending = false;
          }
        })();
      },
      "memory",
    );
  }
  sc.hold(
    watchMemory(() => {
      const heap = perf.memory;
      return {
        ...read(),
        ...counts.read(document.querySelectorAll("canvas")),
        ...(heap ? { jsUsed: heap.usedJSHeapSize, jsTotal: heap.totalJSHeapSize, jsLimit: heap.jsHeapSizeLimit } : {}),
        ...(latest === undefined ? {} : { agentBytes: latest }),
      };
    }),
  );
}
