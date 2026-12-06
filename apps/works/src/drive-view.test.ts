/**
 * The view as you get up into the trap and down again (`camera.ts`, `figure/drive-zoom.ts`): it steps
 * out to the step for the trap's ground and back, a step at a time, and every frame is worked out at
 * the one scale it is drawn at, so you stay where you are on the screen through each step.
 */
import { afterAll, describe, expect, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";

import type { Ground } from "./figure/reins.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it. The window, of a desktop's size, comes
// after the modules have loaded: the camera reads it as it works.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { holdView, resize, setCamera, setZoom, track } = await import("./camera.ts");
const { goesOut, leave } = await import("./figure/you.ts");
const { Walker } = await import("./figure/walker.ts");
const { S, toPage } = await import("./state.ts");
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
  configurable: true,
});

afterAll(() => {
  leave();
  Reflect.deleteProperty(globalThis, "window");
});

const AT: Place = { x: 4000, y: 3000 };
const FEET = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };

/** You out of your gate, standing still at `AT`, up in the trap on `ground` or not. */
function you(): { ground: Ground | null } {
  const me = { ground: null as Ground | null };
  goesOut({
    figure: new Walker(AT.x, AT.y, FEET),
    place: AT,
    drawn: AT,
    get ground() {
      return me.ground;
    },
    moving: false,
    steer: () => {},
    step: () => {},
    tap: () => false,
    halt: () => {},
    put: () => {},
    view: () => AT,
    draw: () => {},
  });
  return me;
}

describe("the view as you get up and down", () => {
  test("steps out to the trap's ground's step and back, and at each step you stand still on the screen from its very first frame", () => {
    const me = you();
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    // From the screen's own step, the view holding you, whatever another test left.
    S.visiting = null;
    setZoom(0);
    setCamera(canvas, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 });
    resize();
    holdView(true);
    for (let k = 0; k < 60; k++) track(1 / 60);
    const natural = S.view.z;
    /** Where you are on the screen at each frame, by the step it was drawn at. */
    const seen: { z: number; x: number; y: number }[] = [];
    const frames = (n: number): void => {
      for (let k = 0; k < n; k++) {
        track(1 / 60);
        seen.push({ z: S.view.z, ...toPage(AT.x, AT.y) });
      }
    };
    me.ground = "road";
    frames(120);
    expect(S.view.z).toBeLessThan(natural);
    me.ground = null;
    frames(120);
    expect(S.view.z).toBe(natural);
    // Each run of frames at one step: every frame where its last is, the first among them.
    const moved = seen.filter((f, k) => {
      let last = k;
      while (seen[last + 1]?.z === f.z) last++;
      const end = seen[last] ?? f;
      return Math.abs(f.x - end.x) > 1e-6 || Math.abs(f.y - end.y) > 1e-6;
    });
    expect(new Set(seen.map((f) => f.z)).size).toBeGreaterThan(2);
    expect(moved).toEqual([]);
  });
});
