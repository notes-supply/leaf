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
