/**
 * A view kept to come back to (`keepView`, `camera.ts`): a loading dock's picker takes the view out to the towns and
 * puts it back exactly where it was, and the zoom kept as the yard's meanwhile is the one it came from.
 */
import { expect, test } from "bun:test";

import { opened, useFakeLeaf } from "../test/fake-leaf.ts";
import { S } from "./state.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
import { offSite } from "./view/location.ts";
const { keepView, pan, yardZoomSteps, zoom, zoomSteps } = await import("./camera.ts");

useFakeLeaf();

test("a view taken elsewhere comes back to its place and zoom, the yard's kept zoom never the other's", async () => {
  await opened();
  pan(40, -25);
  const was = { x: S.cam.x, y: S.cam.y, steps: zoomSteps(), kept: yardZoomSteps() };
  const back = keepView();
  zoom(-1, 10, 10);
  zoom(-1, 10, 10);
  pan(-300, 120);
  expect(zoomSteps()).toBe(was.steps - 2);
  expect(yardZoomSteps()).toBe(was.kept);
  back();
  expect({ x: S.cam.x, y: S.cam.y, steps: zoomSteps(), kept: yardZoomSteps() }).toEqual(was);
  // Given back once: a second call changes nothing.
  pan(10, 10);
  back();
  expect(S.cam.x).not.toBe(was.x);
});

test("yard tools follow the last tile out of view, and come back on the first tile in", async () => {
  await opened();
  const { framing } = await import("./view/camera.ts");
  const saved = { ...S.cam };
  const was = framing.map;
  try {
    framing.map = true;
    for (const [x, y] of [
      [-S.view.w, 0],
      [0, -S.view.h],
      [S.world.land.w * 16, 0],
      [0, S.world.land.h * 16],
    ] as const) {
      Object.assign(S.cam, { x, y });
      expect(offSite()).toBe(true);
      Object.assign(S.cam, { x: x - Math.sign(x), y: y - Math.sign(y) });
      expect(offSite()).toBe(false);
    }
  } finally {
    Object.assign(S.cam, saved);
    framing.map = was;
  }
});

test("pagehide keeps the fitted zoom without consulting the closing frame", async () => {
  await opened();
  const { resize, setCamera, setYardZoom } = await import("./camera.ts");
  const frame = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 };
  Object.assign(window, frame);
  setCamera({ width: 1, height: 1, style: { transform: "" } }, { x: 0, y: 0, w: 8192, h: 8192 }, true);
  setYardZoom(1);
  resize();
  expect(yardZoomSteps()).toBe(1);
  Object.assign(window, { innerWidth: 0, innerHeight: 0 });
  resize();
  Object.defineProperty(window, "innerWidth", {
    get() {
      throw new Error("the frame has gone");
    },
  });
  expect(yardZoomSteps()).toBe(1);
});
