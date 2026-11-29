/**
 * Device-local switch for GPU-backed 2D canvas mirrors, OFF by default.
 *
 * Off means every page draws straight from its plain CPU-backed canvases without creating any
 * GPU mirror. A tester can turn mirrors on per device with `?mirrors=1` (remembered in browser
 * storage through `keepText`) and turn them back off with `?mirrors=0` (which forgets the choice).
 */

import { keepText, keptText } from "./keep.ts";
import { outside } from "./net.ts";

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
