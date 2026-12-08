import { keepText, keptText } from "./keep.ts";
import { outside } from "./net.ts";
import { type Scope, scope } from "./scope.ts";
import { type Ctx, makeCanvas } from "./util.ts";

export const MIRRORS_KEY = "leaf.mirrors.v1";

const state: { on: boolean | null } = { on: null };

function queryFlag(): "1" | "0" | null {
  try {
    const raw = new URL(outside.href()).searchParams.get("mirrors");
    if (raw === "1" || raw === "0") return raw;
  } catch {}
  return null;
}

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

export function mirrorsOn(): boolean {
  return state.on ?? readMirrors();
}

export function resetMirrors(): void {
  state.on = null;
}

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
