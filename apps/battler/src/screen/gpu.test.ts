import { afterEach, describe, expect, test } from "bun:test";

import { resetMirrors } from "@sequoia-leaf/kit/mirrors.ts";
import { blankCanvas, noCanvas, type Standin, standin } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { warmGlow, warmGlowCpu } from "./art/table.ts";
import { gpuPic, resetGpuMirrors, setGpuLost } from "./gpu.ts";

let world: Standin | null = null;
afterEach(() => {
  resetGpuMirrors();
  setGpuLost(false);
  resetMirrors();
  noCanvas();
  world?.done();
  world = null;
});

describe("raid GPU mirror switch", () => {
  test("creates zero GPU mirrors in gpuPic and warmGlow while the switch is off", () => {
    world = standin({}, { href: "https://leaf.example/play/battler/" });
    const seen = blankCanvas();
    const src = makeCanvas(24, 24).c;
    const cpuGlow = warmGlowCpu();
    seen.created = 0;
    seen.gpu = 0;

    expect(gpuPic(src)).toBe(src);
    expect(warmGlow()).toBe(cpuGlow);
    expect(seen.created).toBe(0);
    expect(seen.gpu).toBe(0);
  });

  test("mirrors warmGlow and gpuPic when ?mirrors=1 is enabled", () => {
    world = standin({}, { href: "https://leaf.example/play/battler/?mirrors=1" });
    const seen = blankCanvas();
    const cpuGlow = warmGlowCpu();
    seen.created = 0;
    seen.gpu = 0;

    const mirrored = warmGlow();
    expect(mirrored).not.toBe(cpuGlow);
    expect(seen.created).toBe(1);
    expect(seen.gpu).toBe(1);
    expect(warmGlow()).toBe(mirrored);
    expect(seen.created).toBe(1);
  });
});
