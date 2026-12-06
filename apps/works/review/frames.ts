/**
 * Frames as the page draws them, timed (`window.worksFrames`, on the tour page): for `ms`
 * milliseconds, each frame's interval and the page's own work in it (every part `scene.ts` laps, as
 * `?meter` sums them), standing still or with the view panned back and forth between two places of
 * the page (its pixels) at a speed, put there each frame as a drag would leave it.
 */
import { scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { look } from "../src/camera.ts";
import { spent } from "../src/spent.ts";

/** A frame: milliseconds since the last, and the page's work in it. */
export interface Timed {
  readonly dt: number;
  readonly work: number;
}

/** A pan: between two places of the page, at so many of its pixels a second. */
export interface Pan {
  readonly from: Pt;
  readonly to: Pt;
  readonly speed: number;
}

declare global {
  interface Window {
    worksFrames?: { time: (ms: number, pan?: Pan) => Promise<Timed[]> };
  }
}

const sumOf = (ms: Record<string, number>): number => Object.values(ms).reduce((a, b) => a + b, 0);

/** Puts `window.worksFrames` on the page. */
export function installFrames(): void {
  const sc = scope();
  window.worksFrames = {
    time: (ms, pan) =>
      new Promise((done) => {
        const was = spent.on;
        spent.on = true;
        const out: Timed[] = [];
        const at = { began: 0, last: 0, work: sumOf(spent.ms) };
        const long = pan ? Math.hypot(pan.to.x - pan.from.x, pan.to.y - pan.from.y) : 0;
        const frame = (t: number): void => {
          if (at.began === 0) [at.began, at.last] = [t, t];
          const work = sumOf(spent.ms);
          if (t > at.last) out.push({ dt: t - at.last, work: work - at.work });
          [at.last, at.work] = [t, work];
          if (pan && long > 0) {
            // Back and forth along the way, at the speed asked.
            const along = (((t - at.began) / 1000) * pan.speed) % (long * 2);
            const k = (along > long ? long * 2 - along : along) / long;
            look(pan.from.x + (pan.to.x - pan.from.x) * k, pan.from.y + (pan.to.y - pan.from.y) * k, true);
          }
          if (t - at.began < ms) sc.frame(frame);
          else {
            spent.on = was;
            done(out.slice(1));
          }
        };
        sc.frame(frame);
      }),
  };
}
