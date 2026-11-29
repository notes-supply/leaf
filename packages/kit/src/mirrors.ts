/**
 * Device-local switch for GPU-backed 2D canvas mirrors, OFF by default.
 *
 * Off means every page draws straight from its plain CPU-backed canvases without creating any
 * GPU mirror. A tester can turn mirrors on per device with `?mirrors=1` (remembered in browser
 * storage through `keepText`) and turn them back off with `?mirrors=0` (which forgets the choice).
 */

import { keepText, keptText } from "./keep.ts";
import { outside } from "./net.ts";
import { type Scope, scope } from "./scope.ts";
import { type Ctx, makeCanvas } from "./util.ts";

/** Browser storage key remembering whether GPU picture mirrors are enabled on this device. */
export const MIRRORS_KEY = "leaf.mirrors.v1";

const state: { on: boolean | null } = { on: null };

function queryFlag(): "1" | "0" | null {
  try {
    const raw = new URL(outside.href()).searchParams.get("mirrors");
    if (raw === "1" || raw === "0") return raw;
  } catch {
    // No valid page URL (for example in an isolated unit test without `standin`).
  }
  return null;
}

/** Reads `?mirrors=1|0` and browser storage, updates the remembered choice, and caches the result. */
export function readMirrors(): boolean {
  const flag = queryFlag();
  if (flag === "1") {
    keepText(MIRRORS_KEY, "1");
    state.on = true;
    return true;
  }
  if (flag === "0") {
    keepText(MIRRORS_KEY, null);
    state.on = false;
    return false;
  }
  const on = keptText(MIRRORS_KEY) === "1";
  state.on = on;
  return on;
}

/** Whether GPU-backed picture mirrors are on for this device (off by default). */
export function mirrorsOn(): boolean {
  return state.on ?? readMirrors();
}

/** Clears the cached reading so the next check inspects the URL and storage again (for tests). */
export function resetMirrors(): void {
  state.on = null;
}

/** A lazy GPU-placed mirror cache backed by canonical plain CPU canvases, gated by `mirrorsOn()`. */
export interface MirrorCache {
  get(src: HTMLCanvasElement, plain?: boolean): HTMLCanvasElement;
  setLost(lost: boolean): void;
  evict(src: HTMLCanvasElement): void;
  clear(): void;
}

interface MirrorEntry {
  readonly c: HTMLCanvasElement;
  readonly g: Ctx;
  readonly life: Scope;
}

function usableMirror(had: MirrorEntry | undefined, src: HTMLCanvasElement): HTMLCanvasElement | null {
  if (!had || had.c.width !== src.width || had.c.height !== src.height) return null;
  return had.g.isContextLost?.() ? null : had.c;
}

function buildMirror(
  src: HTMLCanvasElement,
  box: { mirrors: WeakMap<HTMLCanvasElement, MirrorEntry> },
): HTMLCanvasElement {
  try {
    const { c, g } = makeCanvas(src.width, src.height, true);
    if (g.isContextLost?.()) return src;
    g.drawImage(src, 0, 0);
    if (g.isContextLost?.()) return src;
    const life = scope();
    const entry: MirrorEntry = { c, g, life };
    const drop = (): void => {
      life.close();
      if (box.mirrors.get(src) === entry) box.mirrors.delete(src);
    };
    life.on(c, "contextlost", drop);
    life.on(c, "contextrestored", drop);
    box.mirrors.set(src, entry);
    return c;
  } catch {
    return src;
  }
}

/** Creates a mirror cache that returns plain `src` when mirrors are off or lost, and evicts any mirror on its own context loss/restore. */
export function createMirrorCache(): MirrorCache {
  const box: { mirrors: WeakMap<HTMLCanvasElement, MirrorEntry>; lost: boolean } = {
    mirrors: new WeakMap(),
    lost: false,
  };
  return {
    get(src, plain = false) {
      if (plain || !mirrorsOn() || box.lost) return src;
      return usableMirror(box.mirrors.get(src), src) ?? buildMirror(src, box);
    },
    setLost(lost) {
      box.lost = lost;
      if (lost) box.mirrors = new WeakMap();
    },
    evict(src) {
      box.mirrors.get(src)?.life.close();
      box.mirrors.delete(src);
    },
    clear() {
      box.mirrors = new WeakMap();
    },
  };
}
