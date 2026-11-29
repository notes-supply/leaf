/**
 * Rendering and frame-budget helpers for the table: GPU-placed canvas mirrors (reusing the figure
 * package's GPU surface cache) and event-loop yielding for sliced boot/fight work.
 */
import { dropFigureMirrors, surface } from "@sequoia-leaf/figures/gpu.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

/** Returns a GPU-placed mirror of a static CPU-baked canvas, created lazily on first draw. */
export const gpuPic = (src: HTMLCanvasElement): HTMLCanvasElement => surface(src, false);

/** Drops all cached GPU mirrors after a 2D canvas context loss so they re-upload on restore. */
export const resetGpuMirrors = (): void => dropFigureMirrors();

/** Yields one macrotask via the page scope so browser paints and input run between heavy slices. */
export function nextTick(life: Scope): Promise<void> {
  return new Promise((resolve) => {
    life.after(0, resolve);
  });
}
