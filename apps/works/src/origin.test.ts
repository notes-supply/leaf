/** The running yard's corner in the country (`origin.ts`), and places moved when another yard runs. */
import { afterEach, describe, expect, test } from "bun:test";

import { fromCountry, onMove, origin, runAt, toCountry } from "./origin.ts";

afterEach(() => runAt({ x: 0, y: 0 }));

describe("the origin", () => {
  test("a yard alone lies at zero: a place of the page is the same place in the country", () => {
    expect(origin()).toEqual({ x: 0, y: 0 });
    expect(toCountry(37, -12)).toEqual({ x: 37, y: -12 });
    expect(fromCountry(37, -12)).toEqual({ x: 37, y: -12 });
  });

  test("with a yard placed far out in the country, the two spaces turn into each other exactly", () => {
    // The country is 65,536 tiles of 16 pixels each way; a yard near its far corner.
    runAt({ x: 1_040_000, y: 998_416 });
    const at = toCountry(-56.25, 3_000.0625);
    expect(at).toEqual({ x: 1_039_943.75, y: 1_001_416.0625 });
    expect(fromCountry(at.x, at.y)).toEqual({ x: -56.25, y: 3_000.0625 });
  });

  test("when another yard runs, everything told is moved by the difference of the corners, so it stays where it was in the country", () => {
    runAt({ x: 16_000, y: 32_000 });
    const camera = { x: 100, y: 50 };
    const before = toCountry(camera.x, camera.y);
    const stop = onMove((dx, dy) => {
      camera.x += dx;
      camera.y += dy;
    });
    runAt({ x: 16_512, y: 31_808 });
    expect(camera).toEqual({ x: -412, y: 242 });
    expect(toCountry(camera.x, camera.y)).toEqual(before);
    // The same yard again moves nothing; once stopped, nothing is told.
    runAt({ x: 16_512, y: 31_808 });
    expect(camera).toEqual({ x: -412, y: 242 });
    stop();
    runAt({ x: 0, y: 0 });
    expect(camera).toEqual({ x: -412, y: 242 });
  });
});
