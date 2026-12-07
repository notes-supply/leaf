/**
 * The page's frames as a review page records them (`works.record`, `real-firefox.ts`), and the clock a
 * script steps (`works.frame`): what a recording measures its length on.
 */
import { spent } from "../src/spent.ts";

/**
 * The page's clock while a script steps its frames (`frame`): the stepped time, and within a frame the
 * real time passing, so what paints for so many milliseconds of a frame still stops.
 */
const stepped = { on: false, ms: 0, real: 0 };
const realNow = performance.now.bind(performance);

/** The page's clock goes by the frames a script steps from now on. */
export function stepClock(dt: number): void {
  if (!stepped.on) {
    Object.assign(stepped, { on: true, ms: realNow() });
    Object.defineProperty(performance, "now", {
      value: () => stepped.ms + Math.max(0, realNow() - stepped.real),
      configurable: true,
    });
  }
  stepped.ms += dt * 1000;
  stepped.real = realNow();
}

/** What a frame was drawn with: the picture's size and its pixels to an art pixel, the view's scale and rung, and the floor's chunks still to paint. */
export interface Drawn {
  readonly picture: readonly [number, number];
  readonly z: number;
  /** The picture's pixels to an art pixel (`resolution.ts`): `z` at the screen's resolution, fewer under the pixel cap (4K close in), resting, or lowered. */
  readonly scale: number;
  readonly rung: string | null;
  readonly waiting: number | null;
  /** Whether the page was resting (`pace.ts`): no focus, or nobody at it for two minutes; 20 frames a second. */
  readonly resting: boolean;
  /** Whether the picture's resolution was lowered (`resolution.ts`). */
  readonly lowered: boolean;
  /** Whether the card was behind as the frame began: it had not drawn the frame before last (`GlPainter.behind`); null where it cannot be told. */
  readonly behind: boolean | null;
  /** The pixels the frame copied up to the card (pictures new to its atlas, the floor's chunks painted ahead). */
  readonly uploaded: number;
}

/**
 * One frame of the page's own: when it began (ms), its length (to the next frame's beginning: the wait
 * its work caused), its work by part, and as it was drawn the picture's size, the view's scale and rung,
 * and the floor's chunks still to paint.
 */
export interface FrameRow extends Drawn {
  readonly t: number;
  readonly dt: number;
  readonly parts: Record<string, number>;
}

/** Whether a recording is going: two at once would share the page's frame log (`spent.frames`). */
const going = { now: false };

/** A recording: its frames, and the clock their times and its length are on. */
export interface Recording {
  /**
   * The page's own clock; the one a script steps (`works.frame`), which runs at the real one's pace
   * between its steps; or the page's until a script stepped it during the recording.
   */
  readonly clock: "page" | "stepped" | "page, then stepped";
  readonly rows: FrameRow[];
}

/**
 * The page's frames for `ms` milliseconds of the page's clock (`performance.now`, whichever it is), as
 * the page logs them itself (`spent.frames`, `scene.ts`): each frame's own work beside the wait that
 * work caused, whatever order the browser runs a frame's callbacks in. What was drawn (`drawnNow`) is
 * read once a screen's frame and given to the page's last frame begun by then. One at a time: a second
 * while one goes is refused.
 */
export function recordFrames(ms: number, drawnNow: () => Drawn): Promise<Recording> {
  if (going.now) return Promise.reject(new Error("A recording is going: one at a time"));
  going.now = true;
  const began = stepped.on ? "stepped" : "page";
  const [was, wasFrames] = [spent.on, spent.frames];
  const frames: { at: number; parts: Record<string, number> }[] = [];
  Object.assign(spent, { on: true, frames });
  const drawn: (Drawn & { at: number })[] = [];
  // On the page's clock throughout, never the screen's stamp on a frame: after a script stepped the
  // page's clock the two differ by the steps.
  const end = performance.now() + ms;
  return new Promise((done) => {
    const sample = (): void => {
      const now = performance.now();
      drawn.push({ at: now, ...drawnNow() });
      if (now < end) {
        requestAnimationFrame(sample);
        return;
      }
      Object.assign(spent, { on: was, frames: wasFrames });
      going.now = false;
      let seen = 0;
      const rows = frames.slice(0, -1).map((f, k): FrameRow => {
        const next = frames[k + 1]?.at ?? f.at;
        while ((drawn[seen + 1]?.at ?? Infinity) <= next) seen++;
        const d = drawn[seen];
        const parts = Object.fromEntries(Object.entries(f.parts).map(([part, v]) => [part, Math.round(v * 100) / 100]));
        return {
          t: f.at,
          dt: next - f.at,
          parts,
          picture: d?.picture ?? [0, 0],
          z: d?.z ?? 0,
          scale: d?.scale ?? 0,
          rung: d?.rung ?? null,
          waiting: d?.waiting ?? null,
          resting: d?.resting ?? false,
          lowered: d?.lowered ?? false,
          behind: d?.behind ?? null,
          uploaded: d?.uploaded ?? 0,
        };
      });
      done({ clock: began === "page" && stepped.on ? "page, then stepped" : began, rows });
    };
    requestAnimationFrame(sample);
  });
}
