import { describe, expect, test } from "bun:test";

import { type Outline, PER, vertices } from "./marks.ts";

const box: Outline = { x: 10, y: 20, w: 6, h: 4, rgba: [1, 0.5, 0.25, 1], px: 2 };
const fill: Outline = { ...box, px: 0 };

/** A vertex's place on a frame `w` by `h` through a camera, as the shader puts it. */
const onFrame = (v: Float32Array, i: number, cam: { x: number; y: number; z: number }): [number, number] => {
  const [x = 0, y = 0, dx = 0, dy = 0] = v.subarray(i * PER, i * PER + 4);
  return [(x - cam.x) * cam.z + dx, (y - cam.y) * cam.z + dy];
};

describe("the map's outlines", () => {
  test("are sent once: their vertices are the same for any camera, so a move or a zoom sends nothing", () => {
    expect(vertices([box, fill])).toEqual(vertices([box, fill]));
    expect(vertices([box]).length).toBe(4 * 6 * PER);
    expect(vertices([fill]).length).toBe(6 * PER);
  });

  test("drawn through a camera, an edge is its width in the frame's pixels outside the box, at every zoom", () => {
    const v = vertices([box]);
    for (const cam of [
      { x: 0, y: 0, z: 1 },
      { x: 12, y: 21, z: 0.25 },
      { x: 5, y: 30, z: 16 },
    ]) {
      const xs = Array.from({ length: v.length / PER }, (_, i) => onFrame(v, i, cam)[0]);
      const ys = Array.from({ length: v.length / PER }, (_, i) => onFrame(v, i, cam)[1]);
      expect(Math.min(...xs)).toBeCloseTo((box.x - cam.x) * cam.z - box.px);
      expect(Math.max(...xs)).toBeCloseTo((box.x + box.w - cam.x) * cam.z + box.px);
      expect(Math.min(...ys)).toBeCloseTo((box.y - cam.y) * cam.z - box.px);
      expect(Math.max(...ys)).toBeCloseTo((box.y + box.h - cam.y) * cam.z + box.px);
    }
  });
});
