import { expect, test } from "bun:test";

import { drawingFor, drawScale, viewChoice } from "./resolution.ts";

test("classifies renderer names without treating Direct3D 11 alone as WARP", () => {
  for (const [name, renderer, sprites, sheets] of [
    ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)", "swiftshader", true, true],
    ["llvmpipe (LLVM 20.1.8, 256 bits)", "llvmpipe", true, true],
    ["ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)", "warp", false, true],
    ["Microsoft WARP", "warp", false, true],
    ["Software Rasterizer", "software", false, false],
    ["softpipe", "software", false, false],
    ["lavapipe", "software", false, false],
    ["ANGLE (AMD, Radeon Direct3D11 vs_5_0 ps_5_0, D3D11)", "hardware", false, false],
    ["", "2d", false, false],
  ] as const) {
    const paths = drawingFor(name);
    expect(paths).toEqual({ renderer, sprites, sheets });
    expect(drawingFor(name)).toBe(paths);
  }
});

test("keeps the full ultrawide picture and halves each dimension at 4K", () => {
  const budget = 5_000_000;
  expect(drawScale(7, 493 * 188, budget, false)).toBe(7);
  expect(drawScale(11, 374 * 184, budget, false)).toBe(1);
  expect(drawScale(12, 321 * 181, budget, false)).toBe(6);
  expect(drawScale(6, 321 * 181, budget, false)).toBe(6);
  expect(drawScale(12, 321 * 181, budget, true)).toBe(1);
  expect(drawScale(0.5, 100_000, budget, false)).toBe(1);
});

test("the largest affordable divisor keeps every backing pixel even", () => {
  for (let z = 1; z <= 48; z++) {
    for (let limit = 1; limit <= z; limit++) {
      const s = drawScale(z, 100, 100 * limit ** 2, false);
      expect(z % s).toBe(0);
      expect(s).toBeLessThanOrEqual(limit);
      for (let larger = s + 1; larger <= limit; larger++) expect(z % larger).not.toBe(0);
    }
  }
});

test("a saved fine view still needs WebGL, and testers may enable it on a Mac or virtual GPU", () => {
  expect(viewChoice(false, "Linux", "", "fine").fine).toBe(false);
  for (const platform of ["MacIntel", "iPad", "iPhone"]) {
    expect(viewChoice(true, platform, "Apple", null).fine).toBe(false);
    expect(viewChoice(true, platform, "Apple", "fine").fine).toBe(true);
  }
  for (const renderer of ["ANGLE SwiftShader", "llvmpipe", "Microsoft Basic Render Driver"]) {
    expect(viewChoice(true, "Win32", renderer, null).fine).toBe(false);
  }
  expect(viewChoice(true, "Linux", "NVIDIA", "art").fine).toBe(false);
  expect(viewChoice(true, "Linux", "NVIDIA", null).fine).toBe(true);
});
