/**
 * Time in fixed steps, for everything that moves on the page by the new model (`walker.ts`,
 * `trap.ts`): a frame's time is cut into steps of a 120th of a second, as many as it holds, the rest
 * carried to the next frame; what is drawn lies between the last two steps by what is carried. So the
 * same keys held for the same time go the same distance at 30, 60 or 144 frames a second, and on a
 * frame that stalled.
 *
 * Keys come with the moment they changed (`Steering`): a change is held from the first step whose
 * middle comes after it, whatever frame it falls in.
 */

/** Seconds of a step: 120 a second. */
export const STEP = 1 / 120;
/** The most of one frame that is stepped, in seconds: a page put away and taken out again does not run on for its whole absence. */
const MOST = 0.25;

/** The clock of steps. */
export class Ticks {
  /** Seconds stepped so far. */
  now = 0;
  /** Seconds of the frames not stepped yet: less than a step. */
  owed = 0;

  /** A frame of `dt` seconds: calls `step` once for each whole step it holds, with the moment the step starts. Gives back how far into the next step the frame ends, from 0 to 1. */
  run(dt: number, step: (from: number) => void): number {
    this.owed = Math.min(MOST, this.owed + Math.max(0, dt));
    while (this.owed >= STEP - 1e-9) {
      this.owed = Math.max(0, this.owed - STEP);
      step(this.now);
      this.now += STEP;
    }
    return this.owed / STEP;
  }

  /** The moment a frame of `dt` seconds about to be stepped ends, on this clock. */
  endOf(dt: number): number {
    return this.now + this.owed + Math.max(0, dt);
  }
}

/** Which way the keys say, from a moment on the clock. */
interface Change {
  readonly at: number;
  readonly dx: number;
  readonly dy: number;
}

/** The keys as they change, each change held from its moment (`Ticks`). */
export class Steering {
  dx = 0;
  dy = 0;
  readonly #waiting: Change[] = [];

  /** The keys change to `dx`, `dy` at the moment `at` on the clock. */
  set(dx: number, dy: number, at: number): void {
    const last = this.#waiting.at(-1);
    if ((last?.dx ?? this.dx) === dx && (last?.dy ?? this.dy) === dy) return;
    this.#waiting.push({ at, dx, dy });
  }

  /** The keys as they stand for a step starting at `from`. */
  at(from: number): { dx: number; dy: number } {
    const mid = from + STEP / 2;
    for (let c = this.#waiting[0]; c !== undefined && c.at <= mid; c = this.#waiting[0]) {
      [this.dx, this.dy] = [c.dx, c.dy];
      this.#waiting.shift();
    }
    return this;
  }

  /** Whether the keys last told hold any way. */
  get held(): boolean {
    const last = this.#waiting.at(-1) ?? this;
    return last.dx !== 0 || last.dy !== 0;
  }

  /** Every key let go at once. */
  clear(): void {
    this.#waiting.length = 0;
    [this.dx, this.dy] = [0, 0];
  }
}
