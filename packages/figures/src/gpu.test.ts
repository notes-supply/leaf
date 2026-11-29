import { afterEach, describe, expect, test } from "bun:test";

import { resetMirrors } from "@sequoia-leaf/kit/mirrors.ts";
import { blankCanvas, noCanvas, type Standin, standin } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";
import { catalogAt, everySetDrawn } from "@sequoia-leaf/raid/content/catalog.ts";
import { LAST_ERA } from "@sequoia-leaf/raid/content/releases.ts";

import { dropFigureMirrors, setFigureGpuLost, surface } from "./gpu.ts";
import { drawFigure, drawStanding, drawStars } from "./sprites.ts";

let world: Standin | null = null;
afterEach(() => {
  dropFigureMirrors();
  setFigureGpuLost(false);
  resetMirrors();
  noCanvas();
  world?.done();
  world = null;
});

describe("figure GPU mirror switch", () => {
  test("creates zero GPU mirrors while the switch is off", () => {
    world = standin({}, { href: "https://leaf.example/play/battler/" });
    const counts = blankCanvas();
    const src = makeCanvas(16, 16).c;
    const dst = makeCanvas(64, 64).g;
    counts.created = 0;
    counts.gpu = 0;

    expect(surface(src, false)).toBe(src);
    expect(counts.created).toBe(0);
    expect(counts.gpu).toBe(0);

    const kind = must(everySetDrawn()[0], "drawn figure");
    drawFigure(dst, kind, 20, 20, { left: false });
    drawStanding(dst, catalogAt(LAST_ERA), kind, 20, 20, "plain");
    drawStars(dst, 2, 10, 10);
    expect(counts.gpu).toBe(0);
  });

  test("creates and reuses a GPU mirror when ?mirrors=1 is set and falls back when lost", () => {
    world = standin({}, { href: "https://leaf.example/play/battler/?mirrors=1" });
    const counts = blankCanvas();
    const src = makeCanvas(16, 16).c;
    counts.created = 0;
    counts.gpu = 0;

    const m1 = surface(src, false);
    expect(m1).not.toBe(src);
    expect(counts.created).toBe(1);
    expect(counts.gpu).toBe(1);

    expect(surface(src, false)).toBe(m1);
    expect(counts.created).toBe(1);

    setFigureGpuLost(true);
    expect(surface(src, false)).toBe(src);
    expect(counts.created).toBe(1);
  });

  test("evicts and rebuilds a figure mirror when that mirror alone fires contextlost or contextrestored", () => {
    world = standin({}, { href: "https://leaf.example/play/battler/?mirrors=1" });
    const counts = blankCanvas();
    const src = makeCanvas(16, 16).c;
    counts.created = 0;

    const m1 = surface(src, false);
    expect(counts.created).toBe(1);

    m1.dispatchEvent(new Event("contextlost"));
    m1.dispatchEvent(new Event("contextrestored"));
    const m2 = surface(src, false);
    expect(m2).not.toBe(m1);
    expect(counts.created).toBe(2);

    m2.dispatchEvent(new Event("contextrestored"));
    const m3 = surface(src, false);
    expect(m3).not.toBe(m2);
    expect(counts.created).toBe(3);

    m1.dispatchEvent(new Event("contextrestored"));
    expect(surface(src, false)).toBe(m3);
    expect(counts.created).toBe(3);
  });
});
