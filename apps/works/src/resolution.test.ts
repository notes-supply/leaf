import { expect, test } from "bun:test";

import { drawScale, viewChoice } from "./resolution.ts";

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
