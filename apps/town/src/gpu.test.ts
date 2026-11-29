import { afterEach, describe, expect, test } from "bun:test";

import { resetMirrors } from "@sequoia-leaf/kit/mirrors.ts";
import { blankCanvas, noCanvas, type Standin, standin } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { drawClipped, dropGpuCache, gpuCanvas, setGpuLost } from "./gpu.ts";

let world: Standin | null = null;
afterEach(() => {
  dropGpuCache();
  setGpuLost(false);
  resetMirrors();
  noCanvas();
  world?.done();
  world = null;
});

describe("town GPU mirror switch", () => {
  test("creates zero mirrors in gpuCanvas and drawClipped while the switch is off", () => {
    world = standin({}, { href: "https://leaf.example/play/town/" });
    const stats = blankCanvas();
    const src = makeCanvas(32, 24).c;
    const target = makeCanvas(64, 64).g;
    stats.created = 0;
    stats.gpu = 0;

    expect(gpuCanvas(src)).toBe(src);
    drawClipped(target, src, 0, 0, 64, 64);
    expect(stats.created).toBe(0);
    expect(stats.gpu).toBe(0);
  });

  test("creates and caches a GPU mirror when ?mirrors=1 is enabled and falls back on context loss", () => {
    world = standin({}, { href: "https://leaf.example/play/town/?mirrors=1" });
    const stats = blankCanvas();
    const src = makeCanvas(32, 24).c;
    stats.created = 0;
    stats.gpu = 0;

    const mirror = gpuCanvas(src);
    expect(mirror).not.toBe(src);
    expect(stats.created).toBe(1);
    expect(stats.gpu).toBe(1);
    expect(gpuCanvas(src)).toBe(mirror);
    expect(stats.created).toBe(1);

    setGpuLost(true);
    expect(gpuCanvas(src)).toBe(src);
    expect(stats.created).toBe(1);
  });

  test("evicts and rebuilds a mirror when that mirror alone fires contextlost or contextrestored", () => {
    world = standin({}, { href: "https://leaf.example/play/town/?mirrors=1" });
    const stats = blankCanvas();
    const src = makeCanvas(32, 24).c;
    stats.created = 0;

    const m1 = gpuCanvas(src);
    expect(stats.created).toBe(1);

    // Mirror loses and restores its own context before the next lookup (isContextLost is false again, canvas is blank).
    m1.dispatchEvent(new Event("contextlost"));
    m1.dispatchEvent(new Event("contextrestored"));

    const m2 = gpuCanvas(src);
    expect(m2).not.toBe(m1);
    expect(stats.created).toBe(2);

    // A bare contextrestored on the active mirror also evicts it.
    m2.dispatchEvent(new Event("contextrestored"));
    const m3 = gpuCanvas(src);
    expect(m3).not.toBe(m2);
    expect(stats.created).toBe(3);

    // A delayed event on an already-evicted mirror must not evict the replacement.
    m1.dispatchEvent(new Event("contextrestored"));
    expect(gpuCanvas(src)).toBe(m3);
    expect(stats.created).toBe(3);
  });
});
