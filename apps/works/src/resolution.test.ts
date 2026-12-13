import { expect, test } from "bun:test";

import { drawingTrial, drawScale, viewChoice } from "./resolution.ts";

test("classifies renderer names without treating Direct3D 11 alone as WARP", () => {
  for (const [name, renderer] of [
    ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)", "swiftshader"],
    ["llvmpipe (LLVM 20.1.8, 256 bits)", "llvmpipe"],
    ["ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)", "warp"],
    ["Microsoft WARP", "warp"],
    ["Software Rasterizer", "software"],
    ["softpipe", "software"],
    ["lavapipe", "software"],
    ["ANGLE (AMD, Radeon Direct3D11 vs_5_0 ps_5_0, D3D11)", "hardware"],
    ["", "2d"],
  ] as const) {
    const measured = renderer === "swiftshader" || renderer === "llvmpipe";
    const pick = drawingTrial(new URLSearchParams(), () => 0.9);
    expect(pick(name)).toEqual({ renderer, sprites: measured, sheets: measured });
  }
});

const force = (url: string) => drawingTrial(new URLSearchParams(url), () => expect.unreachable());

test("two independent choices survive a painter reopen and can each be forced", () => {
  for (const name of ["Microsoft Basic Render Driver", "softpipe"]) {
    for (const sprites of [false, true])
      for (const sheets of [false, true]) {
        const coins = [sprites, sheets];
        const pick = drawingTrial(new URLSearchParams(), () => (coins.shift() ? 0.1 : 0.9));
        const first = pick(name);
        expect(first).toMatchObject({ sprites, sheets });
        expect(pick(name)).toBe(first);
        expect(coins).toHaveLength(0);
      }
  }
  expect(force("sprites=classic&sheets=plain")("WARP")).toMatchObject({ sprites: false, sheets: true });
  expect(force("sprites=indexed&sheets=classic")("SwiftShader")).toMatchObject({ sprites: true, sheets: false });
  expect(force("sprites=indexed&sheets=plain")("NVIDIA")).toMatchObject({ sprites: false, sheets: false });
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
