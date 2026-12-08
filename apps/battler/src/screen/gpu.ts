import { dropFigureMirrors, setFigureGpuLost, surface } from "@sequoia-leaf/figures/gpu.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

export const gpuPic = (src: HTMLCanvasElement): HTMLCanvasElement => surface(src, false);

export const resetGpuMirrors = (): void => dropFigureMirrors();

export const setGpuLost = (lost: boolean): void => setFigureGpuLost(lost);

export function nextTick(life: Scope): Promise<void> {
  return new Promise((resolve) => {
    life.after(0, resolve);
  });
}
