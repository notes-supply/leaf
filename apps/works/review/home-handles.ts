/**
 * The chooser of a home with handles on `window.home`, for the tours and the frame timing: `open()`
 * puts it up, `seen()` sums it up, `press(n)` presses site n, `where(n)` says where site n is on the
 * map, `first(mark)` names the first site with a mark ("free", "taken", "cannot"), `took()` the home
 * just taken as the page that opened after says it, `look(x, y, level)`
 * moves the map to a tile at a step of its zoom, and `pan(frames, dx)` pans the map a few pixels each frame
 * for so many frames and gives each frame's paint in milliseconds, timed from inside the frame loop.
 */
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { offering } from "../src/home/offer.ts";
import { perTile } from "../src/map/zoom.ts";

/** Pans the map `dx` CSS pixels a frame for `frames` frames, painting each; the milliseconds each paint and each frame took. */
function pan(frames: number, dx: number): Promise<{ paint: number[]; frame: number[] }> {
  const c = offering.chooser;
  if (c === null) return Promise.resolve({ paint: [], frame: [] });
  const out = { paint: [] as number[], frame: [] as number[] };
  let last = performance.now();
  let n = 0;
  return new Promise((done) => {
    const tick = (): void => {
      const now = performance.now();
      if (n > 0) out.frame.push(now - last);
      last = now;
      const v = c.seen.view;
      // Back and forth, so a long run stays on the town.
      const way = Math.floor(n / 60) % 2 === 0 ? 1 : -1;
      c.look(v.x + (way * dx * (window.devicePixelRatio || 1)) / perTile(v), v.y, v.level);
      out.paint.push(c.paintTimed());
      n++;
      if (n <= frames) scope().frame(tick);
      else done(out);
    };
    scope().frame(tick);
  });
}

export function installHomeHandles(): void {
  Object.assign(window, {
    home: {
      open: () => offering.chooser?.show(),
      close: () => offering.chooser?.close(),
      seen: () => offering.chooser?.seen ?? null,
      ready: () => offering.chooser?.ready ?? false,
      press: (n: number | null) => offering.chooser?.press(n),
      where: (n: number) => offering.chooser?.whereIs(n) ?? null,
      first: (mark: string) => offering.chooser?.firstWith(mark) ?? null,
      took: () => offering.took,
      look: (x: number, y: number, level: number) => offering.chooser?.look(x, y, level),
      pan,
    },
  });
}
